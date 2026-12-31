#!/usr/bin/env node
// Add OEM part numbers from AutoPartsAPI (auto-parts-catalog.apiprofile.com)
// for VW Golf and BMW 3 Series to data/oem-parts.json.
// Needs APIPROFILE_KEY. Rate limit: 1 request per second. Stops on 403/429.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const KEY = (process.env.APIPROFILE_KEY || "").replace(/\s+/g, "");
if (!KEY) { console.error("APIPROFILE_KEY missing"); process.exit(1); }
const BASE = "https://auto-parts-catalog.apiprofile.com";
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "oem-parts.json");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TODAY = new Date().toISOString().slice(0, 10);

const VEHICLES = [
  { make: "Volkswagen", model: "Golf", engine: "2.0 TDI (Golf VII, 2012-2021)", year: "2012-2021", vehicleId: 56147 },
  { make: "BMW", model: "3 Series", engine: "320d (3 Series G20, 2018+)", year: "2018+", vehicleId: 133249 },
];
const TERMS = ["brake", "filter", "oil", "timing"];

function categoryFor(name) {
  const s = String(name || "").toLowerCase();
  if (/brake|caliper|disc|pad|abs/.test(s)) return "Brakes";
  if (/filter/.test(s)) return "Filters";
  if (/oil|sump|lubric|gasket.*sump/.test(s)) return "Lubricants & Fluids";
  if (/timing|chain|belt|tensioner|camshaft|pulley/.test(s)) return "Engine & Timing";
  if (/suspension|shock|strut|arm|joint|bush|spring|steer/.test(s)) return "Suspension & Steering";
  if (/spark|ignition|coil|glow/.test(s)) return "Ignition";
  return "Engine";
}

let calls = 0;
async function getOem(vehicleId, term, page = 1) {
  const url = `${BASE}/api/articles-oem/selecting-oem-parts-vehicle-modification-description-product-group/type-id/1/vehicle-id/${vehicleId}/lang-id/4/search-param/${encodeURIComponent(term)}?page=${page}`;
  const res = await fetch(url, { headers: { "x-apiprofile-key": KEY, Accept: "application/json" } });
  calls++;
  const text = await res.text();
  if (!res.ok) { console.error("API", res.status, "call", calls, text.slice(0, 160)); return { stop: res.status === 403 || res.status === 429, rows: [] }; }
  let json = null;
  try { json = JSON.parse(text); } catch { console.error("bad JSON call", calls); return { stop: false, rows: [] }; }
  return { stop: false, rows: json.oemNumbers || [], total: json.countOemNumbers || 0, pages: json.totalPages || 0 };
}

const existing = JSON.parse(fs.readFileSync(OUT, "utf8"));
const seen = new Set(existing.map(r => [r.make, r.model, String(r.partNumber || "").trim().toUpperCase(), String(r.name || "")].join("|")));
const added = [];
let stop = false;

for (const v of VEHICLES) {
  for (const term of TERMS) {
    if (stop) break;
    const r = await getOem(v.vehicleId, term, 1);
    if (r.stop) { stop = true; console.log("Quota or rate limit hit. Stop."); break; }
    const rows = [];
    for (const o of r.rows) {
      const pn = String(o.articleOemNo || "").trim();
      const name = String(o.articleProductName || "").trim();
      if (!pn || !name) continue;
      const key = [v.make, v.model, pn.toUpperCase(), name].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        make: v.make,
        model: v.model,
        engine: v.engine,
        year: v.year,
        category: categoryFor(name),
        name,
        partNumber: pn,
        note: "OEM number from AutoPartsAPI (TecDoc 2025). Check engine code, position and VIN before you buy.",
        source: "AutoPartsAPI (TecDoc 2025)",
        sourceUrl: "https://auto-parts-catalog.apiprofile.com/",
        checked: TODAY,
      });
    }
    added.push(...rows);
    console.log(`${v.make} ${v.model} "${term}": total ${r.total}, got ${r.rows.length}, new ${rows.length} (calls ${calls})`);
    await sleep(1200);
  }
}

existing.push(...added);
fs.writeFileSync(OUT, JSON.stringify(existing));
console.log(JSON.stringify({ calls, added: added.length, totalRows: existing.length, stoppedForQuota: stop }));
