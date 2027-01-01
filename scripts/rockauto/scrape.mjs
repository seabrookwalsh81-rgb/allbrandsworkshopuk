#!/usr/bin/env node
// Scheduled RockAuto scraper for OEM -> aftermarket cross-references.
//
// Each run:
// 1. Picks a small batch of OEM part numbers from the site data that have no
//    cross-reference yet and were not searched before.
// 2. Looks each number up in RockAuto Part Number Search with a normal headless
//    Chromium browser session (direct HTTP requests get a security-code page).
// 3. Reads a few RockAuto product info pages per search and saves the visible
//    "OEM / Interchange Numbers" and "Alternate Inventory Numbers".
// 4. Appends to data/rockauto/search-results.json and moreinfo-results.json.
//
// Then scripts/build-rockauto-crossrefs.mjs merges the new links into
// data/oem-crossrefs.json. The GitHub Actions workflow commits the changes and
// Cloudflare redeploys the static site.
//
// Env:
//   ROCK_SEARCH_LIMIT     new OEM numbers per run (default 6)
//   ROCK_INFO_PER_SEARCH  product info pages per search (default 3)
//   ROCK_DELAY_MS         pause between page loads in ms (default 1000)
//   ROCK_DRY_RUN=1        print the next candidates and exit without a browser
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = path.join(ROOT, "data");
const RA = path.join(DATA, "rockauto");
const TODAY = new Date().toISOString().slice(0, 10);
const norm = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const intEnv = (name, def) => {
  const n = parseInt(process.env[name] || "", 10);
  return Number.isFinite(n) && n > 0 ? n : def;
};
const SEARCH_LIMIT = intEnv("ROCK_SEARCH_LIMIT", 6);
const INFO_PER_SEARCH = intEnv("ROCK_INFO_PER_SEARCH", 3);
const DELAY_MS = intEnv("ROCK_DELAY_MS", 1000);
const DRY_RUN = /^(1|true|yes)$/i.test(String(process.env.ROCK_DRY_RUN || ""));
const STATUS_FILE = path.join(RA, "status.json");
const SEARCH_URL = "https://www.rockauto.com/en/partsearch/?partnum=";

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}

const parts = readJson(path.join(DATA, "oem-parts.json"), []);
const cross = readJson(path.join(DATA, "oem-crossrefs.json"), []);
const searchData = readJson(path.join(RA, "search-results.json"), {
  checked: TODAY,
  source: "RockAuto part number search",
  sourceUrl: "https://www.rockauto.com/en/partsearch/",
  searches: [],
});
const infoData = readJson(path.join(RA, "moreinfo-results.json"), {
  checked: TODAY,
  source: "RockAuto product information",
  sourceUrl: "https://www.rockauto.com/",
  items: [],
});
const queue = readJson(path.join(RA, "moreinfo-queue.json"), []);
if (!Array.isArray(searchData.searches)) searchData.searches = [];
if (!Array.isArray(infoData.items)) infoData.items = [];
if (!Array.isArray(queue)) queue.length = 0;
const prevStatus = readJson(STATUS_FILE, null);

const crossKeys = new Set(cross.map(c => norm(c.oemNumber)).filter(Boolean));
const searchedKeys = new Set();
for (const s of searchData.searches) {
  if (!s.captcha) searchedKeys.add(norm(s.search || s.pn));
}
const infoUrls = new Set(infoData.items.map(i => i.info).filter(Boolean));
let nextSearchId = Math.max(0, ...searchData.searches.map(s => Number(s.id) || 0)) + 1;

function buildCandidateIndex(rows, skipKeys = new Set()) {
  const index = new Map();
  for (const r of rows) {
    for (const raw of String(r.partNumber || "").split("/")) {
      const pn = raw.trim();
      const k = norm(pn);
      if (k.length < 5) continue;
      if (skipKeys.has(k) || searchedKeys.has(k) || crossKeys.has(k)) continue;
      let c = index.get(k);
      if (!c) {
        c = {
          pn,
          search: k,
          make: String(r.make || "").trim(),
          name: String(r.name || r.category || "Part").trim(),
          models: new Set(),
          rows: 0,
        };
        index.set(k, c);
      }
      c.rows++;
      if (r.model) c.models.add(String(r.model).trim());
      if (!c.make && r.make) c.make = String(r.make).trim();
    }
  }
  return index;
}
function sortCandidates(index) {
  return [...index.values()]
    .sort((a, b) => (b.rows - a.rows) || a.pn.localeCompare(b.pn))
    .map(c => ({ ...c, models: [...c.models].slice(0, 6) }));
}

// Base OEM parts first. Extra parts join the queue only when the base list runs low.
const baseIndex = buildCandidateIndex(parts);
let candidates = sortCandidates(baseIndex).slice(0, SEARCH_LIMIT);
if (candidates.length < SEARCH_LIMIT) {
  const extraDir = path.join(DATA, "oem-parts-extra");
  if (fs.existsSync(extraDir)) {
    const extraIndex = new Map();
    const baseKeys = new Set(baseIndex.keys());
    for (const f of fs.readdirSync(extraDir).filter(f => f.endsWith(".json"))) {
      const j = readJson(path.join(extraDir, f), {});
      const idx = buildCandidateIndex(j.rows || [], baseKeys);
      for (const [k, v] of idx) {
        if (extraIndex.has(k)) continue;
        v.models = new Set(v.models);
        extraIndex.set(k, v);
      }
    }
    candidates.push(...sortCandidates(extraIndex).slice(0, SEARCH_LIMIT - candidates.length));
  }
}

if (DRY_RUN) {
  console.log(JSON.stringify({
    dryRun: true,
    date: TODAY,
    candidates: SEARCH_LIMIT,
    selected: candidates.map(c => `${c.pn} (${c.make} ${c.name}, ${c.rows} rows)`),
    remainingBaseOems: baseIndex.size,
    existingSearches: searchData.searches.length,
    existingInfoPages: infoData.items.length,
  }, null, 2));
  process.exit(0);
}

if (!candidates.length) {
  console.log("No new OEM candidates left to search. Nothing to do.");
  process.exit(0);
}

function save() {
  searchData.checked = TODAY;
  infoData.checked = TODAY;
  writeJson(path.join(RA, "search-results.json"), searchData);
  writeJson(path.join(RA, "moreinfo-results.json"), infoData);
  writeJson(path.join(RA, "moreinfo-queue.json"), queue);
}

const CHALLENGE_RE = /security code|\bcaptcha\b|verify you are human|are you a robot|attention required|access denied|just a moment|checking your browser|enable javascript and cookies|unusual traffic|press\s*&\s*hold/i;

async function openPage(page, url) {
  let resp = null;
  let error = "";
  try {
    resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
  } catch (e) {
    error = e.message || String(e);
  }
  await page.waitForTimeout(1800);
  const meta = await page.evaluate(() => ({
    url: location.href,
    title: document.title,
    text: document.body ? document.body.innerText : "",
  })).catch(() => ({ url: page.url(), title: "", text: "" }));
  const blocked = /\/captcha|captcha\.php|security.?code/i.test(`${meta.url} ${meta.title}`) || CHALLENGE_RE.test(meta.text.slice(0, 5000));
  const rockautoPage = /rockauto/i.test(meta.title) || /ALL THE PARTS YOUR CAR WILL EVER NEED/i.test(meta.text) || /more information for/i.test(meta.title) || /OEM\s*\/\s*Interchange Numbers:/i.test(meta.text) || /Warranty Information/i.test(meta.text);
  return { status: resp ? resp.status() : 0, url: meta.url, title: meta.title, text: meta.text, blocked, rockautoPage, error };
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
let searchesDone = 0;
let infoDone = 0;
let blockedAt = "";
let changed = false;
const diag = {};

try {
  const context = await browser.newContext({
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    viewport: { width: 1366, height: 900 },
    locale: "en-US",
  });
  const page = await context.newPage();

  // Visit the home page first, like a normal visitor.
  console.log("Opening RockAuto home page...");
  const home = await openPage(page, "https://www.rockauto.com/");
  console.log("Home page:", home.url, "|", home.title, home.blocked ? "(challenge/blocked)" : "");
  diag.home = { url: home.url, title: home.title, blocked: home.blocked, rockautoPage: home.rockautoPage, error: home.error || null, head: home.text.slice(0, 400) };
  if (home.blocked || !home.rockautoPage) {
    blockedAt = home.url || "home page not recognised";
    console.log("RockAuto home page did not load normally. Title:", home.title, "Error:", home.error || "none");
  } else {
    await sleep(DELAY_MS);
    let searchNo = 0;

    for (const c of candidates) {
      if (blockedAt) break;
      searchNo++;
      const url = SEARCH_URL + encodeURIComponent(c.search);
      console.log(`[search ${searchNo}/${candidates.length}] ${c.pn}`);
      const res = await openPage(page, url);
      if (res.blocked || !res.rockautoPage) {
        blockedAt = res.url;
        diag.failedSearch = { pn: c.pn, url: res.url, title: res.title, blocked: res.blocked, rockautoPage: res.rockautoPage, error: res.error || null, head: res.text.slice(0, 400) };
        console.log("Search page did not load normally. Title:", res.title, "Error:", res.error || "none");
        break;
      }
      const rows = await page.evaluate(() => {
        return [...document.querySelectorAll(".listing-text-row-moreinfo-truck")].map(r => {
          const brand = r.querySelector(".listing-final-manufacturer")?.innerText?.trim() || "";
          const part = r.querySelector(".listing-final-partnumber")?.innerText?.trim() || "";
          const link = r.querySelector("a.ra-btn-moreinfo");
          const info = link ? link.href : "";
          let note = "";
          const holder = r.closest("tr, table, .listing-container, .listing-row");
          if (holder) {
            const m = holder.innerText.match(/Category:\s*([^\n]+)/);
            if (m) note = "Category: " + m[1].trim();
          }
          const text = (r.innerText || "").replace(/\s+/g, " ").trim();
          return { brand, part, note, info, text: text.slice(0, 300) };
        }).filter(x => x.brand && x.part && x.info);
      }).catch(() => null);

      if (!rows) {
        // Page did not render a usable listing. Do not mark the number as searched.
        console.log(`Search parse failed for ${c.pn}; stopping this run.`);
        break;
      }
      console.log(`  ${rows.length} listing row(s)`);

      const entry = {
        id: nextSearchId++,
        pn: c.pn,
        search: c.search,
        make: c.make,
        name: c.name,
        models: c.models,
        url,
        checked: TODAY,
        captcha: false,
        count: rows.length,
        rows,
      };
      searchData.searches.push(entry);
      searchedKeys.add(c.search);
      searchesDone++;
      changed = true;

      const infoRows = [];
      const seenInfo = new Set();
      for (const row of rows) {
        if (!row.info || infoUrls.has(row.info) || seenInfo.has(row.info)) continue;
        seenInfo.add(row.info);
        infoRows.push(row);
        if (infoRows.length >= INFO_PER_SEARCH) break;
      }
      for (const row of infoRows) {
        queue.push({
          key: `${row.brand}|${row.part}`,
          searchId: entry.id,
          searchedPn: c.search,
          brand: row.brand,
          part: row.part,
          category: row.note.replace(/^Category:\s*/, "") || c.name,
          note: row.note || `Category: ${c.name}`,
          info: row.info,
          searchUrl: url,
        });
      }
      save();
      await sleep(DELAY_MS);

      let infoNo = 0;
      for (const row of infoRows) {
        if (blockedAt) break;
        infoNo++;
        console.log(`  [info ${infoNo}/${infoRows.length}] ${row.brand} ${row.part}`);
        const infoRes = await openPage(page, row.info);
        if (infoRes.blocked || !infoRes.rockautoPage) {
          blockedAt = infoRes.url;
          diag.failedInfo = { info: row.info, url: infoRes.url, title: infoRes.title, blocked: infoRes.blocked, rockautoPage: infoRes.rockautoPage, error: infoRes.error || null, head: infoRes.text.slice(0, 400) };
          console.log("Info page did not load normally. Title:", infoRes.title, "Error:", infoRes.error || "none");
          break;
        }
        const parsed = await page.evaluate(() => {
          const text = document.body ? document.body.innerText : "";
          const grab = label => {
            const i = text.toLowerCase().indexOf(label.toLowerCase());
            if (i < 0) return [];
            const line = text.slice(i + label.length).split(/\r?\n/)[0].replace(/^[\s:{]+/, "").replace(/[}\s]+$/, "");
            const out = [];
            for (const raw of line.split(",")) {
              const v = raw.replace(/^[{\s]+|[}\s]+$/g, "");
              if (!v || /^\.{2,}$/.test(v) || /show all/i.test(v)) continue;
              if (!out.includes(v)) out.push(v);
            }
            return out;
          };
          return {
            title: document.title,
            alternateNumbers: grab("Alternate Inventory Numbers"),
            oemNumbers: grab("OEM / Interchange Numbers"),
            blocked: /security code|\bcaptcha\b|verify you are human|are you a robot|attention required|access denied/i.test(text.slice(0, 5000)),
          };
        }).catch(() => null);

        if (!parsed) continue;
        if (parsed.blocked) {
          blockedAt = infoRes.url;
          break;
        }
        infoData.items.push({
          key: `${row.brand}|${row.part}`,
          searchId: entry.id,
          searchedPn: c.search,
          brand: row.brand,
          part: row.part,
          category: row.note.replace(/^Category:\s*/, "") || c.name,
          info: row.info,
          checked: TODAY,
          captcha: false,
          title: parsed.title,
          alternateNumbers: parsed.alternateNumbers,
          oemNumbers: parsed.oemNumbers,
        });
        infoUrls.add(row.info);
        infoDone++;
        changed = true;
        console.log(`    OEM numbers shown: ${parsed.oemNumbers.length}, alternate: ${parsed.alternateNumbers.length}`);
        save();
        await sleep(DELAY_MS);
      }
    }
  }
} finally {
  await browser.close().catch(() => {});
}

if (changed) save();
const status = {
  checked: TODAY,
  lastRunAt: new Date().toISOString(),
  lastStatus: changed ? (blockedAt ? "partial" : "ok") : (blockedAt ? "blocked" : "no-change"),
  searchesDone,
  infoDone,
  totalSearches: searchData.searches.length,
  totalInfoPages: infoData.items.length,
  blocked: Boolean(blockedAt),
  blockedAt: blockedAt || null,
  diagnostic: diag,
};
const prevComparable = prevStatus ? { ...prevStatus, lastRunAt: null } : null;
const nextComparable = { ...status, lastRunAt: null };
if (changed || JSON.stringify(prevComparable) !== JSON.stringify(nextComparable)) {
  writeJson(STATUS_FILE, status);
}
console.log(JSON.stringify(status, null, 2));
if (blockedAt) {
  console.log("RockAuto showed a security-code or CAPTCHA page. The run stopped and saved only the pages read before the block.");
}
