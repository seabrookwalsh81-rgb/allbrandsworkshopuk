#!/usr/bin/env node
// Bulk fetch from AutoPartsAPI (auto-parts-catalog.apiprofile.com):
//  - more OEM numbers for VW Golf VII 2.0 TDI and BMW 3 Series G20 320d -> data/oem-parts.json
//  - engine specs (shared engine data)                                  -> data/api-engines.json
//  - aftermarket parts with photo URLs + captions                       -> data/api-part-photos.json
// Needs APIPROFILE_KEY. 1 request per second. Stops on 403/429.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const KEY = (process.env.APIPROFILE_KEY || "").replace(/\s+/g, "");
if (!KEY) { console.error("APIPROFILE_KEY missing"); process.exit(1); }
const BASE = "https://auto-parts-catalog.apiprofile.com";
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TODAY = new Date().toISOString().slice(0, 10);
let calls = 0, blocked = false;

async function get(p) {
  if (blocked) return null;
  const res = await fetch(BASE + p, { headers: { "x-apiprofile-key": KEY, Accept: "application/json" } });
  calls++;
  const text = await res.text();
  if (!res.ok) {
    console.error("API", res.status, "call", calls, p.slice(0, 90), text.slice(0, 120));
    if (res.status === 403 || res.status === 429) blocked = true;
    return null;
  }
  try { return JSON.parse(text); } catch { return null; }
}

const VEHICLES = [
  {
    make: "Volkswagen", model: "Golf", engine: "2.0 TDI (Golf VII, 2012-2021)", year: "2012-2021", vehicleId: 56147,
    pages: { brake: [2, 3, 4, 5, 6], filter: [2, 3, 4, 5], oil: [2, 3, 4, 5], timing: [2, 3, 4, 5, 6, 7, 8, 9, 10], engine: [1], cooling: [1] },
  },
  {
    make: "BMW", model: "3 Series", engine: "320d (3 Series G20, 2018+)", year: "2018+", vehicleId: 133249,
    pages: { brake: [2, 3, 4, 5, 6], filter: [2, 3], oil: [2, 3, 4, 5, 6], timing: [2, 3, 4, 5], engine: [1], cooling: [1] },
  },
];

function categoryFor(name) {
  const s = String(name || "").toLowerCase();
  if (/brake|caliper|disc|pad|abs/.test(s)) return "Brakes";
  if (/filter/.test(s)) return "Filters";
  if (/oil|sump|lubric/.test(s)) return "Lubricants & Fluids";
  if (/timing|chain|belt|tensioner|camshaft|pulley/.test(s)) return "Engine & Timing";
  if (/cool|radiator|thermostat|water pump/.test(s)) return "Cooling & HVAC";
  if (/suspension|shock|strut|arm|joint|bush|spring|steer/.test(s)) return "Suspension & Steering";
  if (/spark|ignition|coil|glow/.test(s)) return "Ignition";
  return "Engine";
}

// ---- 1. OEM numbers --------------------------------------------------------
const partsFile = path.join(DATA, "oem-parts.json");
const parts = JSON.parse(fs.readFileSync(partsFile, "utf8"));
const seen = new Set(parts.map(r => [r.make, r.model, String(r.partNumber || "").trim().toUpperCase(), String(r.name || "")].join("|")));
let added = 0, newTotal = 0;

for (const v of VEHICLES) {
  for (const [term, pages] of Object.entries(v.pages)) {
    for (const page of pages) {
      if (blocked) break;
      const j = await get(`/api/articles-oem/selecting-oem-parts-vehicle-modification-description-product-group/type-id/1/vehicle-id/${v.vehicleId}/lang-id/4/search-param/${encodeURIComponent(term)}?page=${page}`);
      if (j) {
        let n = 0;
        for (const o of (j.oemNumbers || [])) {
          const pn = String(o.articleOemNo || "").trim();
          const name = String(o.articleProductName || "").trim();
          if (!pn || !name) continue;
          const key = [v.make, v.model, pn.toUpperCase(), name].join("|");
          if (seen.has(key)) continue;
          seen.add(key);
          parts.push({
            make: v.make, model: v.model, engine: v.engine, year: v.year,
            category: categoryFor(name), name, partNumber: pn,
            note: "OEM number from AutoPartsAPI (TecDoc 2025). Check engine code, position and VIN before you buy.",
            source: "AutoPartsAPI (TecDoc 2025)", sourceUrl: "https://auto-parts-catalog.apiprofile.com/", checked: TODAY,
          });
          added++; n++;
        }
        newTotal = j.countOemNumbers ?? newTotal;
        console.log(`${v.make} ${term} p${page}: ${(j.oemNumbers || []).length} rows, ${n} new (total ${newTotal}, calls ${calls})`);
      }
      await sleep(1200);
    }
    if (blocked) break;
  }
  if (blocked) break;
}
fs.writeFileSync(partsFile, JSON.stringify(parts));
console.log("oem-parts.json rows", parts.length, "added", added, "calls", calls);

// ---- 2. Engine specs -------------------------------------------------------
const enginesFile = path.join(DATA, "api-engines.json");
const engines = fs.existsSync(enginesFile) ? JSON.parse(fs.readFileSync(enginesFile, "utf8")) : [];
const engineSeen = new Set(engines.map(e => String(e.engId)));
for (const [engId, make, model, engineLabel] of [[27196, "Volkswagen", "Golf", "2.0 TDI CRLB (Golf VII)"], [30401, "BMW", "3 Series", "320d B47 D20 B (G20)"]]) {
  if (blocked) break;
  await sleep(1200);
  const j = await get(`/api/engines/engine-details/engine-id/${engId}/lang-id/4`);
  if (j && !engineSeen.has(String(j.engId))) {
    engineSeen.add(String(j.engId));
    engines.push({ make, model, engineLabel, ...j, source: "AutoPartsAPI (TecDoc 2025)", sourceUrl: "https://auto-parts-catalog.apiprofile.com/", checked: TODAY });
    console.log("engine", j.engId, j.engineCodes, j.engineManagement, `${j.engPowerPsStart} PS`, `${j.engTorqueNmStart} Nm`);
  }
}
fs.writeFileSync(enginesFile, JSON.stringify(engines));

// ---- 3. Aftermarket parts with photos --------------------------------------
const photosFile = path.join(DATA, "api-part-photos.json");
const photos = fs.existsSync(photosFile) ? JSON.parse(fs.readFileSync(photosFile, "utf8")) : [];
const photoSeen = new Set(photos.map(p => p.articleId));
const PHOTO_JOBS = [
  { make: "Volkswagen", model: "Golf", vehicleId: 56147, categoryId: 100006, category: "Brakes", pages: [1, 2] },
  { make: "Volkswagen", model: "Golf", vehicleId: 56147, categoryId: 100005, category: "Filters", pages: [1] },
  { make: "BMW", model: "3 Series", vehicleId: 133249, categoryId: 100006, category: "Brakes", pages: [1] },
  { make: "BMW", model: "3 Series", vehicleId: 133249, categoryId: 100005, category: "Filters", pages: [1] },
];
for (const pj of PHOTO_JOBS) {
  for (const page of pj.pages) {
    if (blocked) break;
    await sleep(1200);
    const j = await get(`/api/articles/list/type-id/1/vehicle-id/${pj.vehicleId}/category-id/${pj.categoryId}/lang-id/4?page=${page}`);
    if (j) {
      let n = 0;
      for (const a of (j.articles || [])) {
        if (!a.articleId || photoSeen.has(a.articleId)) continue;
        if (!a.s3image) continue;
        photoSeen.add(a.articleId);
        photos.push({
          make: pj.make, model: pj.model, vehicleId: pj.vehicleId, category: pj.category,
          articleId: a.articleId, articleNo: String(a.articleNo || "").trim(), supplier: String(a.supplierName || "").trim(),
          name: String(a.articleProductName || "").trim(), image: a.s3image,
          checked: TODAY,
        });
        n++;
      }
      console.log(`photos ${pj.make} ${pj.category} p${page}: ${(j.articles || []).length} rows, ${n} new (calls ${calls})`);
    }
  }
  if (blocked) break;
}
fs.writeFileSync(photosFile, JSON.stringify(photos));
console.log(JSON.stringify({ calls, addedOem: added, oemTotal: parts.length, engines: engines.length, photos: photos.length, blocked }));
