#!/usr/bin/env node
// Clean the cardata.wiki spec files (data/specs/):
//  - merge files that use an alternative make name into the canonical make file
//  - decode HTML entities and repair known broken characters
//  - drop impossible values (bad top speed, weight, size, economy, etc.)
//  - rebuild data/specs/index.json counts
// Source: cardata.wiki (CC BY 4.0).
import fs from "fs";
import path from "path";

const DIR = "data/specs";
const CHECKED = "2027-01-01";

// cardata.wiki uses these alternative make names for makes that already exist.
// target slug -> display make name used when no target file exists yet.
const ALIASES = {
  "ds-automobiles": { target: "ds", make: "DS" },
  "ram-trucks": { target: "ram", make: "Ram" },
  "tata-motors": { target: "tata", make: "Tata" },
  "mg-motors-uk": { target: "mg", make: "MG" },
  "kgm-uk-motors-ltd": { target: "kgm", make: "KGM" },
  "aston-martin-lagonda": { target: "aston-martin", make: "Aston Martin" },
  "smart-uk-automotive-ltd": { target: "smart", make: "Smart" },
  "chrysler-jeep": { target: "jeep", make: "Jeep" },
  "chery-uk-ltd": { target: "chery", make: "Chery" },
  "morgan-motor-company": { target: "morgan", make: "Morgan" },
  "dr-motor": { target: "dr", make: "DR" },
  "ineos-automotive-ltd": { target: "ineos", make: "Ineos" },
  "lucid-motors": { target: "lucid", make: "Lucid" },
  "bentley-motors": { target: "bentley", make: "Bentley" },
  "gta-motor": { target: "gta", make: "GTA" },
  "delorean": { target: "dmc", make: "DMC" },
};

const ENTITIES = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
function decodeEntities(value) {
  return String(value)
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code) => {
      if (code[0] === "#") {
        const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(n) ? String.fromCodePoint(n) : m;
      }
      const key = code.toLowerCase();
      return key in ENTITIES ? ENTITIES[key] : m;
    })
    .replace(/Coup\ufffd/g, "Coupé")
    .replace(/M\ufffdgane/g, "Mégane")
    .replace(/\s?\ufffd\s?/g, " - ")
    .replace(/\s+/g, " ")
    .trim();
}

const NUM_FIELDS = new Set(["yf", "yt", "doors", "seats", "cc", "cyl", "hp", "kw", "nm", "gears", "z100", "ts", "mpg", "l100", "tank", "co2", "len", "wid", "ht", "wb", "wt", "boot", "battery", "range", "charge"]);

const normName = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

function cleanRow(r, make) {
  const row = {};
  for (const [k, v] of Object.entries(r)) {
    if (v === null || v === undefined) continue;
    if (typeof v === "string") {
      const s = decodeEntities(v);
      if (s) row[k] = s;
    } else if (typeof v === "number" && Number.isFinite(v)) {
      row[k] = v;
    }
  }
  for (const k of Object.keys(row)) {
    if (typeof row[k] === "string" && NUM_FIELDS.has(k)) {
      const n = Number(row[k]);
      if (Number.isFinite(n)) row[k] = n;
    }
  }
  // Drop scraped page-title rows such as "2019 Photos, engines".
  if (/photos,\s*engines/i.test(row.model || "")) return null;
  // Strip a leading year that belongs to the source page title, not the model name.
  if (row.model) {
    row.model = row.model.replace(/^22025\s+/, "").replace(/^(?:19|20)\d{2}(?=[A-Za-z])/, "");
    const ym = row.model.match(/^((?:19|20)\d{2})\s+(.+)$/);
    if (ym && make && normName(ym[2]).startsWith(normName(make))) row.model = ym[2].trim();
  }
  if (!row.model) return null;
  const del = k => { delete row[k]; };

  // Performance and economy.
  if (row.hp != null && (row.hp < 20 || row.hp > 2500)) del("hp");
  if (row.nm != null && (row.nm < 30 || row.nm > 2500)) del("nm");
  if (row.z100 != null && (row.z100 < 1.5 || row.z100 > 60)) del("z100");
  if (row.ts != null && (row.ts < 60 || row.ts > 460)) del("ts");
  if (row.mpg != null && (row.mpg < 5 || row.mpg > 200)) del("mpg");
  if (row.l100 != null && (row.l100 < 0.2 || row.l100 > 40)) del("l100");
  if (row.co2 != null && row.co2 > 600) del("co2");
  if (row.range != null && (row.range < 5 || row.range > 1200)) del("range");
  if (row.battery != null && (row.battery < 0.5 || row.battery > 200)) del("battery");
  if (row.charge != null && (row.charge < 0.5 || row.charge > 500)) del("charge");

  // Engine size.
  if (row.cc != null) {
    if (row.cc > 13000 && row.cc / 10 >= 800 && row.cc / 10 <= 13000) row.cc = Math.round(row.cc / 10 * 10) / 10;
    else if (row.cc < 80) del("cc");
  }

  // Weight: some rows are in hundreds of kg (144 -> 1440 kg) or 10 kg units.
  if (row.wt != null) {
    if (row.wt >= 100 && row.wt < 300 && row.wt * 10 <= 4000) row.wt = row.wt * 10;
    else if (row.wt < 100 || row.wt > 4000) del("wt");
  }

  // Size.
  if (row.len != null && (row.len < 1500 || row.len > 7000)) del("len");
  if (row.wid != null && (row.wid < 1300 || row.wid > 2300)) del("wid");
  if (row.ht != null && (row.ht < 800 || row.ht > 2500)) del("ht");
  if (row.wb != null && (row.wb < 1500 || row.wb > 4500)) del("wb");
  if (row.boot != null && (row.boot < 50 || row.boot > 3000)) del("boot");
  if (row.tank != null && (row.tank < 15 || row.tank > 200)) del("tank");
  if (row.seats != null && (row.seats < 1 || row.seats > 9)) del("seats");
  if (row.doors != null && (row.doors < 1 || row.doors > 6)) del("doors");
  return row;
}

function rowKey(r) { return JSON.stringify(r); }

const indexFile = path.join(DIR, "index.json");
const oldIndex = JSON.parse(fs.readFileSync(indexFile, "utf8"));
const oldMakes = oldIndex.makes || {};
const files = new Map(); // slug -> { make, rows }

function loadFile(slug, makeFallback) {
  const file = path.join(DIR, slug + ".json");
  if (!fs.existsSync(file)) return null;
  const d = JSON.parse(fs.readFileSync(file, "utf8"));
  const make = (oldMakes[slug] && oldMakes[slug].make) || d.make || makeFallback || slug;
  const rows = (d.rows || []).map(r => cleanRow(r, make)).filter(Boolean);
  // Dedupe rows inside one file.
  const seen = new Set();
  const unique = rows.filter(r => { const k = rowKey(r); if (seen.has(k)) return false; seen.add(k); return true; });
  return { make, rows: unique };
}

// Load all current files first.
for (const f of fs.readdirSync(DIR)) {
  if (!f.endsWith(".json") || f === "index.json") continue;
  const slug = f.replace(/\.json$/, "");
  const loaded = loadFile(slug, oldMakes[slug]?.make);
  if (loaded) files.set(slug, loaded);
}

// Merge alias files into their canonical make.
const merged = [];
for (const [slug, { target, make }] of Object.entries(ALIASES)) {
  const src = files.get(slug);
  if (!src) continue;
  let dst = files.get(target);
  if (!dst) {
    const targetMake = (oldMakes[target] && oldMakes[target].make) || make || src.make;
    dst = { make: targetMake, rows: [] };
    files.set(target, dst);
  }
  const seen = new Set(dst.rows.map(rowKey));
  let added = 0;
  for (const r of src.rows) {
    const k = rowKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    dst.rows.push(r);
    added++;
  }
  files.delete(slug);
  merged.push({ from: slug, to: target, added, total: dst.rows.length });
}

// Remove alias files and untouched old files from disk, then write cleaned files and index.
for (const f of fs.readdirSync(DIR)) {
  if (f.endsWith(".json") && f !== "index.json") fs.unlinkSync(path.join(DIR, f));
}
const makes = {};
let total = 0;
for (const slug of [...files.keys()].sort()) {
  const { make, rows } = files.get(slug);
  rows.sort((a, b) => String(a.model || "").localeCompare(String(b.model || "")) || (a.yf || 0) - (b.yf || 0) || String(a.variant || "").localeCompare(String(b.variant || "")));
  const file = slug + ".json";
  fs.writeFileSync(path.join(DIR, file), JSON.stringify({ make, file, count: rows.length, rows }));
  makes[slug] = { make, file, count: rows.length };
  total += rows.length;
}
const meta = {
  ...oldIndex.meta,
  source: oldIndex.meta?.source || "cardata.wiki community vehicle specifications database",
  sourceUrl: oldIndex.meta?.sourceUrl || "https://cardata.wiki/",
  licence: "Creative Commons CC BY 4.0",
  licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
  checked: CHECKED,
  count: total,
  makes: Object.keys(makes).length,
  note: "Free CSV exports per make from cardata.wiki, cleaned: alternative make names merged and impossible values removed. Figures are manufacturer or community-entered values; check the engine code and model year before use.",
};
fs.writeFileSync(indexFile, JSON.stringify({ meta, makes }));
console.log(JSON.stringify({ merged, makes: Object.keys(makes).length, rows: total }, null, 1));
