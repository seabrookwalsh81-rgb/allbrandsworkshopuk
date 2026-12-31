// Fetch and process vehicle selector images.
//
// - Brand logos: filippofilip95/car-logos-dataset logos/optimized/*.png -> 400x250 transparent PNG
// - Model / year images: Wikimedia Commons Creative Commons photos, one photo per
//   Brand + Model + generation/facelift. Every year in the same generation points at the
//   same cached PNG, so consecutive years share one file and no extra API call is made.
// - Background removal: @imgly/background-removal-node. Right-facing cars are mirrored so
//   every cutout faces left. Output is a 400x250 transparent PNG.
// - Optional upload to the Supabase Storage bucket `vehicle-images` (UPLOAD_TO_STORAGE=1 or
//   --upload-only). The bucket is created as a public bucket when it does not exist.
//
// Usage:
//   node scripts/fetch-vehicle-images.mjs [--logos-only] [--skip-logos]
//        [--seed] [--models "Audi:A1,Audi:A3"] [--makes "Audi,BMW"] [--limit 20]
//        [--workers 2] [--force] [--retry-missing] [--upload-only]
//
// Env:
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (needed for upload)
//   IMAGE_WORKERS (default 2), COMMONS_GAP_MS (default 1500), REMBG_MODEL (small|medium|large)
//   IMAGE_CACHE_DIR (default /tmp/abb-vehicle-images-cache)

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import sharp from "sharp";
import { removeBackground } from "@imgly/background-removal-node";

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "data");
const IMG_DIR = path.join(DATA_DIR, "images");
const MANIFEST_PATH = path.join(DATA_DIR, "vehicle-images.json");
const CACHE_DIR = process.env.IMAGE_CACHE_DIR || "/tmp/abb-vehicle-images-cache";
const UA = "AllBrandsWorkshopUK/1.0 (vehicle image cache; https://allbrandsworkshopuk.elegant-drip.workers.dev)";
const OUT_W = 400, OUT_H = 250;
const CURRENT_YEAR = new Date().getFullYear();
const BUCKET = "vehicle-images";

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const opt = (name, def = "") => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const UPLOAD_ONLY = flag("--upload-only");
const UPLOAD = UPLOAD_ONLY || flag("--upload") || process.env.UPLOAD_TO_STORAGE === "1";
const FORCE = flag("--force") || process.env.IMAGE_FORCE === "1";
const RETRY_MISSING = flag("--retry-missing");
const WORKERS = Math.max(1, parseInt(opt("--workers", process.env.IMAGE_WORKERS || "2"), 10) || 2);
const LIMIT = parseInt(opt("--limit", process.env.IMAGE_LIMIT || "0"), 10) || 0;
const COMMONS_GAP = Math.max(300, parseInt(process.env.COMMONS_GAP_MS || "1500", 10) || 1500);
const REMBG_MODEL = process.env.REMBG_MODEL || "small";
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || "";

// Priority models seeded by default (UK favourites with good Wikimedia Commons coverage).
const SEED_MODELS = [
  "Audi:A1", "Audi:A3", "BMW:3 Series", "Ford:Focus", "Ford:Fiesta",
  "Volkswagen:Golf", "Volkswagen:Polo", "Toyota:Yaris", "Tesla:Model 3",
  "Skoda:Octavia", "Peugeot:208", "Nissan:Qashqai", "Opel:Corsa",
  "Mercedes-Benz:A-Class",
];

// --- small helpers ---------------------------------------------------------
function alnum(s) {
  return String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}
function slug(s) {
  return String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function genSlug(genName, from) {
  return `${slug(genName) || "gen"}-${from ?? "na"}`;
}
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
function roman(n) { return ROMAN[n] || String(n); }

// BMW's car-api model names look like "Series 3" / "Series 3 Touring". Show them as
// "3 Series" / "3 Series Touring" so they match the vehicles.js names and Wikipedia.
function prettyModelName(make, name) {
  const raw = String(name ?? "");
  if (/^bmw$/i.test(String(make ?? ""))) {
    const m = raw.match(/^series\s*(\d+)\s*(.*)$/i);
    if (m) {
      const suffix = m[2].toLowerCase().replace(/[^a-z]+/g, "");
      const map = {
        "": "", touring: " Touring", gt: " Gran Turismo", grancoupe: " Gran Coupé",
        coupe: " Coupé", cabrio: " Cabriolet", compact: " Compact",
        activetourer: " Active Tourer", grantourer: " Gran Tourer",
      };
      return `${m[1]} Series${map[suffix] ?? (m[2] ? " " + m[2].trim() : "")}`;
    }
  }
  return raw;
}
function modelKey(make, model) { return `${alnum(make)}|${alnum(model)}`; }
function genKey(make, model, genName) { return `${alnum(make)}|${alnum(model)}|${genName}`; }

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }
function sha1(s) { return crypto.createHash("sha1").update(s).digest("hex"); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function loadManifest() {
  if (fs.existsSync(MANIFEST_PATH)) {
    try {
      const m = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
      m.brands ||= {}; m.models ||= {}; m.generations || {}; m.missing ||= m.missing || {};
      return m;
    } catch { /* start fresh */ }
  }
  return { generated: new Date().toISOString(), size: { width: OUT_W, height: OUT_H }, brands: {}, models: {}, generations: {}, missing: {} };
}
function saveManifest(m) {
  m.generated = new Date().toISOString();
  m.size = { width: OUT_W, height: OUT_H };
  const tmp = MANIFEST_PATH + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(m, null, 1));
  fs.renameSync(tmp, MANIFEST_PATH);
}
function readJson(p) { return JSON.parse(fs.readFileSync(p, "utf8")); }

// --- Commons API (rate limited + disk cached) ------------------------------
let apiNextSlot = 0;
let apiGap = COMMONS_GAP;

async function cachedFetchJson(url, cacheKey, { spacing = 0 } = {}) {
  ensureDir(path.join(CACHE_DIR, "api"));
  const cacheFile = path.join(CACHE_DIR, "api", sha1(cacheKey || url) + ".json");
  if (fs.existsSync(cacheFile)) {
    try { return JSON.parse(fs.readFileSync(cacheFile, "utf8")); } catch { /* refetch */ }
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const now = Date.now();
    const wait = Math.max(0, apiNextSlot - now);
    apiNextSlot = Math.max(now, apiNextSlot) + spacing + apiGap;
    if (wait) await sleep(wait);
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, "Accept": "application/json" } });
      if (res.status === 429 || res.status === 503) {
        const retry = parseInt(res.headers.get("retry-after") || "0", 10);
        const backoff = retry > 0 ? retry * 1000 : Math.min(60000, 6000 * (attempt + 1));
        apiGap = Math.min(15000, Math.round(apiGap * 1.5));
        console.warn(`  Commons rate limit (${res.status}); waiting ${Math.round(backoff / 1000)}s, gap now ${apiGap}ms`);
        await sleep(backoff);
        continue;
      }
      if (!res.ok) { console.warn(`  Commons HTTP ${res.status}`); return null; }
      const data = await res.json();
      fs.writeFileSync(cacheFile, JSON.stringify(data));
      return data;
    } catch (err) {
      console.warn("  Commons request failed:", err?.message || err);
      await sleep(2500 * (attempt + 1));
    }
  }
  return null;
}
function commonsUrl(params) {
  const u = new URL("https://commons.wikimedia.org/w/api.php");
  u.searchParams.set("action", "query");
  u.searchParams.set("format", "json");
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}
const IMAGE_PROPS = {
  prop: "imageinfo", iiprop: "url|extmetadata|mime|size", iiurlwidth: "1000",
};
async function searchCategories(query) {
  const data = await cachedFetchJson(commonsUrl({
    list: "search", srnamespace: "14", srsearch: query, srlimit: "10",
  }));
  return (data?.query?.search || []).map(x => x.title);
}
async function categoryFiles(catTitle) {
  const data = await cachedFetchJson(commonsUrl({
    generator: "categorymembers", gcmtitle: catTitle, gcmtype: "file", gcmlimit: "60", ...IMAGE_PROPS,
  }));
  return Object.values(data?.query?.pages || {});
}
async function searchFiles(query) {
  const data = await cachedFetchJson(commonsUrl({
    generator: "search", gsrnamespace: "6", gsrsearch: `${query} filetype:bitmap`, gsrlimit: "20", ...IMAGE_PROPS,
  }));
  return Object.values(data?.query?.pages || {});
}

function stripHtml(v) {
  return String(v ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&#0*39;/g, "'")
    .replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}
function metaCredit(info) {
  const em = info?.extmetadata || {};
  const artist = stripHtml(em.Artist?.value || em.Credit?.value || "").slice(0, 90);
  const license = stripHtml(em.LicenseShortName?.value || "").slice(0, 40);
  return {
    credit: [artist, license].filter(Boolean).join(" · ") || "Wikimedia Commons",
    license,
    creditUrl: info?.descriptionurl || "",
    title: info?.title || "",
  };
}

const BAD_WORDS = /\b(interior|innenraum|innenansicht|cockpit|dashboard|armaturenbrett|engine|motorraum|motorbild|seat|sitz|sitze|kofferraum|trunk|boot|badge|logo|emblem|wheel|felge|felgen|tyre|tire|detail|crash|wreck|accident|collision|damaged|damage|broken|salvage|junk|scrapyard|repair|auction|without|cutaway|police|taxi|rally|rallying|motorsport|racing|competition|concept|drawing|diagram|blueprint|chassis|museum|engine bay|undercarriage)\b/i;
const REAR_WORDS = /\b(rear|heck|heckansicht|heckseite|back|backside|rückansicht|rueckansicht)\b/i;
const SIDE_WORDS = /\b(side|seite|seitenansicht|profil|profile|silhouette|lateral)\b/i;
const FRONT_WORDS = /\b(front|frontansicht|frontseite|frontview|face)\b/i;

const ROMAN_TO_NUM = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
const GEN_HINT_OVERRIDES = {
  // Wikimedia Commons uses letter generations for the Peugeot 208.
  "peugeot|208|mk1": ["A"], "peugeot|208|mk2": ["B"],
};
// Exact Wikimedia Commons file titles for generations that the automatic search cannot match.
// Keys use the manifest generation key: <make alnum>|<model alnum>|<raw generation name>.
const GEN_FILE_OVERRIDES = {
  "ford|fiesta|Mk II": "File:1985 Ford Fiesta MK2 1.0 Holiday Classic-Gala 2025 DSC 0801.jpg",
  "ford|fiesta|Mk VIII": "File:2017 Ford Fiesta Titanium Turbo 1.0 Front.jpg",
  "toyota|yaris|XP210": "File:2020 Toyota Yaris Design HEV CVT 1.5 Front.jpg",
};
async function fileByTitle(title) {
  const t = /^File:/i.test(title) ? title : `File:${title}`;
  const data = await cachedFetchJson(commonsUrl({ titles: t, ...IMAGE_PROPS }));
  const page = Object.values(data?.query?.pages || {}).find(p => p?.imageinfo?.[0]);
  if (!page) return null;
  const info = page.imageinfo[0];
  const credit = metaCredit(info);
  const url = info.thumburl || info.url;
  if (!url) return null;
  return {
    title: page.title, url, descriptionurl: credit.creditUrl, credit: credit.credit,
    license: credit.license, mime: info.mime, score: 99, via: "override",
  };
}
function hintInfo(genName, from, makeQ, modelQ) {
  const raw = String(genName || "");
  const inside = (raw.match(/\(([^)]+)\)/) || [])[1]?.trim() || "";
  const base = raw.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  const generic = /^(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh)?\s*(gen|generation)$/i;
  const hints = [];
  const push = h => {
    h = String(h || "").replace(/\s+/g, " ").trim();
    if (!h || generic.test(h)) return;
    if (!hints.some(x => alnum(x) === alnum(h))) hints.push(h);
  };
  const override = GEN_HINT_OVERRIDES[`${alnum(makeQ)}|${alnum(modelQ)}|${alnum(genName)}`];
  if (override) override.forEach(push);
  if (base && !generic.test(base) && alnum(base).length >= 1 && !/^facelift$/i.test(base)) {
    push(base);
    // "Mk VI" / "MK1" also appear as Mk6, MK6 and MKVI on Commons.
    const mk = base.match(/^(?:mk|mark)\s*([0-9]+|i{1,3}|iv|v|vi{0,3}|ix|x)\b(.*)$/i);
    if (mk) {
      const tag = mk[1];
      const n = /^\d+$/.test(tag) ? Number(tag) : ROMAN_TO_NUM[tag.toLowerCase()];
      if (n && n >= 1 && n <= 10) {
        push(`Mk${n}${mk[2] || ""}`);
        push(`MK${n}${mk[2] || ""}`);
        push(`MK${roman(n)}${mk[2] || ""}`);
        if (n >= 2) push(`${roman(n)}${mk[2] || ""}`);
      }
    }
  }
  if (inside && !generic.test(inside) && /^[A-Za-z0-9][A-Za-z0-9 /_-]{0,18}$/.test(inside) && !/^facelift$/i.test(inside)) {
    push(inside);
  }
  const facelift = /facelift/i.test(raw);
  if (facelift) {
    if (base) push(`${base} Facelift`);
    push("Facelift");
  }
  return { hints, base, facelift, year: from };
}

function titleScore(title, { preferFacelift = false } = {}) {
  let score = 0;
  if (SIDE_WORDS.test(title)) score += 6;
  if (FRONT_WORDS.test(title)) score += 3;
  if (/\b(siam|salon|motor show|motorshow|auto show|autoshow|iaa|geneva|frankfurt|paris|detroit|expo|exhibition|showroom)\b/i.test(title)) score -= 3;
  if (/\b3\s*\/\s*4\b|\bthree quarter\b|schräg|schraeg/i.test(title)) score += 2;
  if (REAR_WORDS.test(title)) score -= 8;
  if (/\b(verkehrsrot|feuerwehr|feuer|fire|tuning|modified|widebody|limo|stretch)\b/i.test(title)) score -= 4;
  if (preferFacelift) {
    if (/facelift/i.test(title)) score += 6; else score -= 3;
  }
  return score;
}

function pickBestFile(files, opts) {
  const { preferFacelift = false, requireFacelift = false, modelQ = "", excludeTitles = null, yearRange = null } = opts || {};
  const list = [];
  const modelHas = w => new RegExp(`(^|[^a-z])${w}([^a-z]|$)`, "i").test(String(modelQ));
  for (const page of files) {
    const info = page?.imageinfo?.[0];
    if (!info) continue;
    const mime = String(info.mime || "");
    if (!/^image\/(jpeg|png|webp)$/i.test(mime)) continue;
    if ((info.thumbwidth || info.width || 0) < 400) continue;
    const title = String(page.title || "");
    if (BAD_WORDS.test(title)) continue;
    if (excludeTitles && excludeTitles.has(page.title)) continue;
    // Car-derived names like "Yaris Cross", "GR Yaris" or "Corolla Cross" are different models.
    if (!modelHas("cross") && /\bcross\b/i.test(title)) continue;
    if (!modelHas("gr") && /\bGR\b/.test(title)) continue;
    if (requireFacelift) {
      const okFacelift = /facelift|highland/i.test(title);
      const inRange = yearRange && (title.match(/\b(19|20)\d{2}\b/g) || []).some(y => Number(y) >= yearRange.from && Number(y) <= yearRange.to);
      if (!okFacelift && !inRange) continue;
    }
    list.push({ page, info, title, score: titleScore(title, { preferFacelift }) });
  }
  if (!list.length) return null;
  list.sort((a, b) => b.score - a.score || (b.info.thumbwidth || b.info.width || 0) - (a.info.thumbwidth || a.info.width || 0));
  const best = list[0];
  const credit = metaCredit(best.info);
  const url = best.info.thumburl || best.info.url;
  if (!url) return null;
  return {
    title: best.page.title,
    url,
    descriptionurl: credit.creditUrl,
    credit: credit.credit,
    license: credit.license,
    mime: best.info.mime,
    score: best.score,
  };
}

const CATEGORY_BAD = /\b(st|rs|opc|vxr|gti|gtd|cupra|amg|abt|alpina|m|quattro|sline|s line|motorsport|rally|rallying|racing|competition|police|taxi|fire|crash|wreck|accident|concept|interior|engine|seat|sitz|wheel|felge|tyre|tire|badge|logo|emblem|detail|cockpit|dashboard|van|ambulance|hearse|limousine|stretch|pickup|tuning)\b/i;

async function resolveCommonsPhoto({ make, model, genName, from, to, makeQ, modelQ, usedTitles = null }) {
  const { hints, facelift, base } = hintInfo(genName, from, makeQ, modelQ);
  const makeKey = alnum(makeQ), modelKeyA = alnum(modelQ);
  const overrideFile = GEN_FILE_OVERRIDES[`${makeKey}|${modelKeyA}|${genName}`];
  if (overrideFile && !(usedTitles && usedTitles.has(overrideFile))) {
    const pick = await fileByTitle(overrideFile);
    if (pick) return pick;
  }
  const yearRange = { from: Number(from) || 0, to: Number(to) || (Number(from) || 0) + 4 };
  const modelTokens = String(modelQ).split(/\s+/).map(alnum).filter(Boolean);
  // Recognised base category names first (cheap, no category-search call).
  const direct = [];
  const addDirect = t => { if (t && !direct.includes(t)) direct.push(t); };
  for (const h of hints) {
    addDirect(`Category:${makeQ} ${modelQ} ${h}`);
    addDirect(`Category:${makeQ} ${modelQ} (${h})`);
  }
  if (/^[A-Z]{1,2}$/.test(base)) addDirect(`Category:${makeQ} ${modelQ} ${base}`);
  // Only probe up to 3 direct guesses to save API calls; the category search covers the rest.
  const probes = (facelift ? direct.filter(t => /facelift/i.test(t)) : []).concat(direct.filter(t => !/facelift/i.test(t)));
  const pickOpts = { preferFacelift: facelift, requireFacelift: facelift, modelQ, excludeTitles: usedTitles, yearRange };
  for (const cat of probes.slice(0, 6)) {
    const files = await categoryFiles(cat);
    if (files.length) {
      const best = pickBestFile(files, { ...pickOpts, requireFacelift: facelift && /facelift/i.test(cat) });
      if (best) return { ...best, via: cat };
    }
  }

  // Category search: find the exact generation category, then choose a good exterior photo.
  const seenCats = new Set();
  const catCandidates = [];
  const qHints = hints.length ? hints : [String(from)];
  const collectCats = async (hintList, requireFaceliftCat) => {
    for (const h of hintList) {
      const q = `${makeQ} ${modelQ} ${h}`.trim();
      for (const cat of await searchCategories(q)) {
        if (seenCats.has(cat)) continue;
        seenCats.add(cat);
        const a = alnum(cat);
        if (!a.includes(makeKey)) continue;
        const modelHit = a.includes(modelKeyA) || modelTokens.every(t => a.includes(t)) ||
          (/\d/.test(modelQ) && modelTokens.some(t => /\d/.test(t) && a.includes(t)));
        if (!modelHit) continue;
        if (CATEGORY_BAD.test(cat.replace(new RegExp(makeQ, "ig"), "").replace(new RegExp(modelQ.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), ""))) continue;
        const hintHit = h === String(from) ? a.includes(String(from)) : a.includes(alnum(h));
        if (!hintHit) continue;
        if (requireFaceliftCat && !a.includes("facelift")) continue;
        let score = 10 + (a.startsWith(alnum(`${makeQ} ${modelQ}`)) ? 5 : 0) + (facelift && a.includes("facelift") ? 5 : 0);
        score -= Math.max(0, cat.length - (`Category:${makeQ} ${modelQ}`.length)) * 0.15;
        catCandidates.push({ cat, score });
      }
      if (catCandidates.length) break;
    }
  };
  await collectCats(qHints.slice(0, facelift ? 2 : 4), facelift);
  if (!catCandidates.length && facelift) {
    // A facelift usually lives in the base generation category. Pick a different photo
    // from the pre-facelift one, preferring files tagged facelift or a facelift year.
    await collectCats(qHints.filter(h => !/facelift/i.test(h)).slice(0, 4), false);
  }
  catCandidates.sort((a, b) => b.score - a.score);
  for (const { cat } of catCandidates.slice(0, 3)) {
    const files = await categoryFiles(cat);
    if (!files.length) continue;
    const isFaceliftCat = /facelift/i.test(cat);
    const best = pickBestFile(files, facelift
      ? { ...pickOpts, preferFacelift: true, requireFacelift: isFaceliftCat ? true : false }
      : pickOpts);
    if (best) return { ...best, via: cat };
  }

  // Fallback: general file search with the generation hint, then the launch year.
  const fileQueries = [];
  if (hints[0]) fileQueries.push(`${makeQ} ${modelQ} ${hints[0]}`);
  if (facelift) fileQueries.push(`${makeQ} ${modelQ} facelift`);
  fileQueries.push(`${makeQ} ${modelQ} ${from}`);
  for (const q of fileQueries.slice(0, 3)) {
    const files = await searchFiles(q);
    const filtered = files.filter(p => {
      const a = alnum(p.title);
      if (!a.includes(makeKey)) return false;
      if (!(a.includes(modelKeyA) || modelTokens.every(t => a.includes(t)) || (/\d/.test(modelQ) && modelTokens.some(t => /\d/.test(t) && a.includes(t))))) return false;
      if (usedTitles && usedTitles.has(p.title)) return false;
      if (facelift) {
        const okFacelift = /facelift|highland/i.test(p.title);
        const inRange = (p.title.match(/\b(19|20)\d{2}\b/g) || []).some(y => Number(y) >= yearRange.from && Number(y) <= yearRange.to);
        if (!okFacelift && !inRange) return false;
      }
      return true;
    });
    // Prefer files that mention the generation hint, when we have one that is not just the year.
    const hinted = hints.length ? filtered.filter(p => {
      const a = alnum(p.title);
      return hints.some(h => a.includes(alnum(h)));
    }) : filtered;
    const best = pickBestFile(hinted.length ? hinted : filtered, { ...pickOpts, requireFacelift: facelift, excludeTitles: usedTitles });
    if (best) return { ...best, via: `search:${q}` };
  }
  return null;
}

// --- image processing ------------------------------------------------------
async function fetchBuffer(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, "Referer": "https://commons.wikimedia.org/" } });
      if (res.status === 429 || res.status >= 500) { await sleep(2500 * (i + 1)); lastErr = new Error("HTTP " + res.status); continue; }
      if (!res.ok) throw new Error("HTTP " + res.status);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      await sleep(1500 * (i + 1));
    }
  }
  throw lastErr || new Error("download failed");
}

// Detect the side-view orientation from the silhouette: the bonnet end is lower than the
// rear/roof end on most cars. Returns true when the car appears to face right.
async function looksRightFacing(trimmedPng) {
  try {
    const w = 96;
    const { data, info } = await sharp(trimmedPng).resize({ width: w, fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const W = info.width, H = info.height;
    const top = new Array(W).fill(H);
    const bottom = new Array(W).fill(-1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const a = data[(y * W + x) * 4 + 3];
      if (a > 48) { if (y < top[x]) top[x] = y; if (y > bottom[x]) bottom[x] = y; }
    }
    const cols = [];
    for (let x = 0; x < W; x++) if (bottom[x] >= 0) cols.push({ x, h: bottom[x] - top[x] + 1 });
    if (cols.length < 8) return false;
    const minX = cols[0].x, maxX = cols[cols.length - 1].x;
    const span = maxX - minX + 1;
    const heights = new Array(span).fill(0);
    for (const c of cols) heights[c.x - minX] = c.h;
    const avg = (a, b) => { let s = 0, n = 0; for (let i = Math.floor(span * a); i < Math.ceil(span * b); i++) { s += heights[i] || 0; n++; } return n ? s / n : 0; };
    const left = avg(0.08, 0.30), right = avg(0.70, 0.92);
    const maxH = Math.max(...heights);
    if (maxH <= 0) return false;
    // Right end clearly lower => front is on the right => mirror it.
    return (left - right) > maxH * 0.05;
  } catch {
    return false;
  }
}

async function cutoutToCard(buffer) {
  const src = await sharp(buffer).rotate().resize({ width: 760, height: 760, fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" }).jpeg({ quality: 86 }).toBuffer();
  const blob = await removeBackground(new Blob([src], { type: "image/jpeg" }), {
    model: REMBG_MODEL, output: { format: "image/png", quality: 1 }, debug: false,
  });
  const cut = Buffer.from(await blob.arrayBuffer());
  let trimmed;
  try {
    trimmed = await sharp(cut).ensureAlpha().trim({ threshold: 14 }).png().toBuffer();
  } catch {
    trimmed = cut;
  }
  const flip = await looksRightFacing(trimmed);
  let body = sharp(trimmed);
  if (flip) body = body.flop();
  const innerW = OUT_W - 32, innerH = OUT_H - 32;
  const resized = await body.resize({ width: innerW, height: innerH, fit: "inside", withoutEnlargement: false })
    .png().toBuffer();
  const out = await sharp({ create: { width: OUT_W, height: OUT_H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: resized, gravity: "center" }]).png({ compressionLevel: 9 }).toBuffer();
  return { png: out, flipped: flip };
}

async function logoToCard(buffer) {
  let trimmed;
  try { trimmed = await sharp(buffer).ensureAlpha().trim({ threshold: 4 }).png().toBuffer(); }
  catch { trimmed = await sharp(buffer).ensureAlpha().png().toBuffer(); }
  const innerW = 330, innerH = 170;
  const resized = await sharp(trimmed).resize({ width: innerW, height: innerH, fit: "inside", withoutEnlargement: false }).png().toBuffer();
  return sharp({ create: { width: OUT_W, height: OUT_H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: resized, gravity: "center" }]).png({ compressionLevel: 9 }).toBuffer();
}

// --- brand logos -----------------------------------------------------------
async function fetchLogos(manifest) {
  ensureDir(path.join(IMG_DIR, "brands"));
  ensureDir(CACHE_DIR);
  const idxCache = path.join(CACHE_DIR, "car-logos-index.json");
  let logoIndex = null;
  if (fs.existsSync(idxCache) && Date.now() - fs.statSync(idxCache).mtimeMs < 7 * 864e5) {
    try { logoIndex = JSON.parse(fs.readFileSync(idxCache, "utf8")); } catch { logoIndex = null; }
  }
  if (!logoIndex) {
    try {
      const res = await fetch("https://api.github.com/repos/filippofilip95/car-logos-dataset/contents/logos/optimized?per_page=500", {
        headers: { "User-Agent": UA, "Accept": "application/vnd.github+json" },
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const list = await res.json();
      logoIndex = {};
      for (const f of list) {
        if (!/\.png$/i.test(f.name)) continue;
        logoIndex[alnum(f.name.replace(/\.png$/i, ""))] = { name: f.name, url: f.download_url };
      }
      fs.writeFileSync(idxCache, JSON.stringify(logoIndex));
    } catch (err) {
      console.warn("Could not load car-logos-dataset index:", err?.message || err);
      logoIndex = {};
    }
  }

  const veh = loadVehicleData();
  const gen = readJson(path.join(DATA_DIR, "generations.json"));
  const makeAlias = { dsautomobiles: "ds", mercedesamg: "mercedesamg" };
  const makeKeyOf = name => makeAlias[alnum(name)] || alnum(name);
  const makes = new Map(); // alnum -> display
  for (const k of Object.keys(veh)) if (!makes.has(makeKeyOf(k))) makes.set(makeKeyOf(k), k);
  for (const b of Object.values(gen.brands || {})) if (b?.name && !makes.has(makeKeyOf(b.name))) makes.set(makeKeyOf(b.name), b.name);
  // Known alias spellings in the logo dataset.
  const alias = { seat: "seat", skoda: "skoda", citroen: "citroen", ds: "ds", dsautomobiles: "ds", mercedesbenz: "mercedes-benz", alfaromeo: "alfa-romeo" };

  let done = 0, added = 0;
  for (const [key, makeName] of [...makes.entries()].sort((a, b) => a[1].localeCompare(b[1]))) {
    const fileSlug = slug(makeName);
    const rel = `brands/${fileSlug}.png`;
    const dest = path.join(IMG_DIR, rel);
    const existing = manifest.brands[makeName];
    if (existing && fs.existsSync(dest) && !FORCE) { done++; continue; }
    const entry = logoIndex[key] || logoIndex[alnum(alias[key] || "")];
    try {
      let png, source = "filippofilip95/car-logos-dataset", logoFile = entry?.name || "";
      if (entry?.url) {
        const buf = await fetchBuffer(entry.url);
        try { png = await logoToCard(buf); }
        catch (err) { console.warn(`Logo ${makeName}: cannot process (${err?.message || err})`); png = null; }
      }
      if (!png) {
        // Neutral badge fallback when the logo dataset has no file for this make (no font needed).
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${OUT_W}" height="${OUT_H}" viewBox="0 0 400 250"><circle cx="200" cy="125" r="54" fill="none" stroke="#94a3b8" stroke-width="9"/><circle cx="200" cy="125" r="17" fill="#94a3b8"/><path d="M200 71v22M200 157v22M146 125h22M232 125h22M162 87l16 16M222 147l16 16M238 87l-16 16M178 147l-16 16" stroke="#94a3b8" stroke-width="9" stroke-linecap="round"/></svg>`;
        png = await sharp(Buffer.from(svg)).png().toBuffer();
        source = "generic-badge";
      }
      fs.writeFileSync(dest, png);
      manifest.brands[makeName] = { image: rel, source, logoFile };
      added++;
    } catch (err) {
      console.warn(`Logo ${makeName} failed: ${err?.message || err}`);
    }
    done++;
    if (added % 10 === 0) saveManifest(manifest);
  }
  saveManifest(manifest);
  console.log(`Logos: ${done} makes checked, ${added} new files.`);
}

function loadVehicleData() {
  try {
    const code = fs.readFileSync(path.join(ROOT, "vehicles.js"), "utf8");
    const sandbox = { window: {} };
    vm.runInNewContext(code, sandbox, { timeout: 8000 });
    return sandbox.window.VEHICLE_DATA || {};
  } catch { return {}; }
}

// --- build generation tasks ------------------------------------------------
function parseTargets() {
  const modelsEnv = opt("--models", process.env.IMAGE_MODELS || "");
  const makesEnv = opt("--makes", process.env.IMAGE_MAKES || "");
  const useSeed = flag("--seed") || (!modelsEnv && !makesEnv && !flag("--all"));
  const models = new Set(), makes = new Set();
  const rawModels = modelsEnv || (useSeed ? SEED_MODELS.join(",") : "");
  for (const item of rawModels.split(",").map(s => s.trim()).filter(Boolean)) {
    const idx = item.indexOf(":");
    if (idx > 0) models.add(`${alnum(item.slice(0, idx))}|${alnum(item.slice(idx + 1))}`);
  }
  for (const m of makesEnv.split(",").map(s => s.trim()).filter(Boolean)) makes.add(alnum(m));
  return { models, makes, all: flag("--all") || (!useSeed && !modelsEnv && !makesEnv && makes.size === 0 && models.size === 0) };
}

function prettyModelForTask(brandName, model) {
  return prettyModelName(brandName, model.name || model.key || "");
}

async function fetchCarPhotos(manifest) {
  const gen = readJson(path.join(DATA_DIR, "generations.json"));
  const veh = loadVehicleData();
  const targets = parseTargets();
  const tasks = [];
  for (const [bk, brand] of Object.entries(gen.brands || {})) {
    const makeName = brand.name || bk;
    for (const [mk, model] of Object.entries(brand.models || {})) {
      const pretty = prettyModelName(makeName, model.name || mk);
      const mKey = modelKey(makeName, pretty);
      const wanted = targets.all || targets.makes.has(alnum(makeName)) || targets.models.has(mKey);
      if (!wanted) continue;
      for (const g of model.gens || []) {
        const [genName, from, to] = g;
        const gKey = genKey(makeName, pretty, genName);
        const rel = `cars/${slug(makeName)}/${slug(pretty)}/${genSlug(genName, from)}.png`;
        if (!FORCE) {
          const have = manifest.generations[gKey];
          const haveImage = have?.image && fs.existsSync(path.join(IMG_DIR, have.image));
          if (RETRY_MISSING) {
            // Retry generations with no photo yet, and always refresh generations pinned in
            // GEN_FILE_OVERRIDES (so a changed override file takes effect on the next run).
            if (haveImage && !GEN_FILE_OVERRIDES[gKey]) continue;
            if (!haveImage && !manifest.missing?.[gKey]) continue;
          } else {
            if (haveImage) continue;
            if (manifest.missing?.[gKey] && manifest.missing[gKey].reason === "not_found") continue;
          }
        }
        tasks.push({ make: makeName, makeQ: makeName, model: pretty, modelQ: pretty, modelRawName: model.name || pretty, genName, from, to, gKey, mKey, rel });
      }
    }
  }
  console.log(`Targets: ${targets.all ? "all models" : `${targets.models.size} model(s) / ${targets.makes.size} make(s)`}; ${tasks.length} generation photo(s) to process${LIMIT ? ` (limit ${LIMIT})` : ""}.`);
  if (!tasks.length) { ensureModelsFromGens(manifest, gen); return; }

  let processed = 0, failed = 0;
  let stopped = false;
  const workers = Array.from({ length: WORKERS }, (_, wi) => (async () => {
    while (!stopped) {
      const task = tasks.shift();
      if (!task) break;
      if (LIMIT && processed + failed >= LIMIT) { stopped = true; break; }
      const dest = path.join(IMG_DIR, task.rel);
      try {
        console.log(`[w${wi}] ${task.make} ${task.model} · ${task.genName} (${task.from})`);
        // Never reuse a photo that another generation of the same model already uses.
        const usedTitles = new Set();
        for (const [k, v] of Object.entries(manifest.generations || {})) {
          if (k.startsWith(`${alnum(task.make)}|${alnum(task.model)}|`) && v?.sourceTitle) usedTitles.add(v.sourceTitle);
        }
        const meta = await resolveCommonsPhoto({ ...task, usedTitles });
        if (!meta) {
          manifest.missing[task.gKey] = { reason: "not_found", make: task.make, model: task.model, gen: task.genName, from: task.from, at: new Date().toISOString() };
          failed++;
          console.log(`  no photo found for ${task.make} ${task.model} ${task.genName}; fallback silhouette will show.`);
          saveManifest(manifest);
          continue;
        }
        const raw = await fetchBuffer(meta.url);
        const { png, flipped } = await cutoutToCard(raw);
        ensureDir(path.dirname(dest));
        fs.writeFileSync(dest, png);
        manifest.generations[task.gKey] = {
          image: task.rel, from: task.from, to: task.to, credit: meta.credit, license: meta.license,
          creditUrl: meta.descriptionurl, sourceTitle: meta.title, via: meta.via, flipped, model: task.model, make: task.make, gen: task.genName,
        };
        delete manifest.missing[task.gKey];
        const prevModel = manifest.models[task.mKey];
        if (!prevModel || !prevModel.image || (task.from ?? 0) >= (prevModel.latestFrom ?? -1)) {
          manifest.models[task.mKey] = {
            image: task.rel, make: task.make, model: task.model, latestFrom: task.from ?? 0,
            credit: meta.credit, creditUrl: meta.descriptionurl, sourceTitle: meta.title,
          };
        }
        processed++;
        console.log(`  saved ${task.rel} (${Math.round(png.length / 1024)} KB${flipped ? ", mirrored to face left" : ""}) via ${meta.via}`);
        saveManifest(manifest);
      } catch (err) {
        failed++;
        console.warn(`  failed ${task.make} ${task.model} ${task.genName}: ${err?.message || err}`);
      }
    }
  })());
  await Promise.all(workers);
  saveManifest(manifest);
  console.log(`Car photos: ${processed} new image(s), ${failed} not found/failed.`);
  ensureModelsFromGens(manifest, gen);
}

// Make sure a model card has an image whenever any of its generations has one (newest gen).
function ensureModelsFromGens(manifest, gen) {
  let changed = false;
  for (const brand of Object.values(gen.brands || {})) {
    const makeName = brand.name || "";
    for (const model of Object.values(brand.models || {})) {
      const pretty = prettyModelName(makeName, model.name || "");
      const mKey = modelKey(makeName, pretty);
      let best = null;
      for (const g of model.gens || []) {
        const entry = manifest.generations[genKey(makeName, pretty, g[0])];
        if (entry?.image && fs.existsSync(path.join(IMG_DIR, entry.image))) {
          if (!best || (g[1] ?? 0) >= (best.from ?? -1)) best = { ...entry, from: g[1] ?? 0 };
        }
      }
      if (!best) continue;
      const cur = manifest.models[mKey];
      if (cur?.image === best.image) continue;
      manifest.models[mKey] = {
        image: best.image, make: makeName, model: pretty, latestFrom: best.from ?? 0,
        credit: best.credit, creditUrl: best.creditUrl, sourceTitle: best.sourceTitle,
      };
      changed = true;
    }
  }
  if (changed) saveManifest(manifest);
}

// --- upload to Supabase Storage --------------------------------------------
async function uploadToStorage(manifest) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error("Upload needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
    process.exitCode = 1;
    return;
  }
  const headersBase = { Authorization: `Bearer ${SUPABASE_KEY}`, apikey: SUPABASE_KEY };
  // Ensure the public bucket exists. Supabase returns 400 ("Bucket not found") as well as 404
  // for a missing bucket, so create it on any non-OK check response.
  const head = await fetch(`${SUPABASE_URL}/storage/v1/bucket/${BUCKET}`, { headers: headersBase });
  if (!head.ok) {
    const create = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
      method: "POST",
      headers: { ...headersBase, "Content-Type": "application/json" },
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true, file_size_limit: 5242880, allowed_mime_types: ["image/png", "image/svg+xml", "image/jpeg", "image/webp"] }),
    });
    const createText = await create.text().catch(() => "");
    if (!create.ok && create.status !== 409 && !/already exists|duplicate/i.test(createText)) {
      console.error(`Could not create bucket ${BUCKET} (check returned HTTP ${head.status}):`, create.status, createText.slice(0, 300));
      process.exitCode = 1;
      return;
    }
    console.log(`Created public bucket ${BUCKET}.`);
  }
  const files = [];
  const walk = (dir, rel = "") => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(path.join(dir, ent.name), r);
      else files.push(r);
    }
  };
  if (fs.existsSync(IMG_DIR)) walk(IMG_DIR);
  console.log(`Uploading ${files.length} image file(s) to bucket ${BUCKET}…`);
  let ok = 0, bad = 0, cursor = 0, failStreak = 0;
  const worker = async () => {
    while (cursor < files.length && failStreak < 8) {
      const rel = files[cursor++];
      const before = ok;
      const encoded = rel.split("/").map(encodeURIComponent).join("/");
      const body = fs.readFileSync(path.join(IMG_DIR, rel));
      const ctype = rel.endsWith(".svg") ? "image/svg+xml" : rel.endsWith(".jpg") || rel.endsWith(".jpeg") ? "image/jpeg" : rel.endsWith(".webp") ? "image/webp" : "image/png";
      let done = false;
      for (let attempt = 0; attempt < 4 && !done; attempt++) {
        try {
          const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encoded}`, {
            method: "POST",
            headers: { ...headersBase, "Content-Type": ctype, "x-upsert": "true", "Cache-Control": "public, max-age=86400" },
            body,
          });
          if (res.ok) { done = true; ok++; }
          else { if (attempt === 3) { bad++; console.warn(`Upload failed ${rel}: HTTP ${res.status} ${(await res.text().catch(() => "")).slice(0, 120)}`); } await sleep(800 * (attempt + 1)); }
        } catch (err) { if (attempt === 3) { bad++; console.warn(`Upload failed ${rel}: ${err?.message || err}`); } await sleep(900 * (attempt + 1)); }
      }
      if (ok > before) failStreak = 0; else { failStreak++; if (failStreak >= 8) console.error("Stopping upload after 8 failures in a row."); }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  console.log(`Upload finished: ${ok} ok, ${bad} failed.`);
  if (ok > 0) {
    manifest.storage = { bucket: BUCKET, publicBase: `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}` };
    saveManifest(manifest);
  }
  if (bad > 0) process.exitCode = 1;
}

// --- main ------------------------------------------------------------------
async function main() {
  ensureDir(IMG_DIR);
  const manifest = loadManifest();
  if (UPLOAD_ONLY) {
    await uploadToStorage(manifest);
    return;
  }
  if (!flag("--skip-logos")) await fetchLogos(manifest);
  if (flag("--logos-only")) { saveManifest(manifest); return; }
  await fetchCarPhotos(manifest);
  if (UPLOAD) await uploadToStorage(manifest);
  else saveManifest(manifest);
}

main().catch(err => { console.error(err); process.exitCode = 1; });
