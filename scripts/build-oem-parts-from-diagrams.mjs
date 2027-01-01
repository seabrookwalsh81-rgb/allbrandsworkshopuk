#!/usr/bin/env node
// Build data/oem-parts-extra/<make-slug>.json rows from data/oem-diagrams.json part lists.
// Files are loaded only for the selected make in the Parts tab.
import fs from "fs";

const diagrams = JSON.parse(fs.readFileSync("data/oem-diagrams.json", "utf8"));
const outDir = "data/oem-parts-extra";
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const slug = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const catMap = {
  "Brakes": "Brakes",
  "Service & Filters": "Filters",
  "Engine & Timing": "Engine & Timing",
  "Suspension & Steering": "Suspension & Steering",
  "Transmission & Driveline": "Transmission & Driveline",
  "Electrical": "Electrical",
  "Cooling & HVAC": "Cooling & HVAC",
  "Fuel & Exhaust": "Fuel & Exhaust",
  "Mounts": "Engine",
  "Repair": "Repair",
};
const today = "2027-01-01";
const byMake = new Map();
const seen = new Set();
let added = 0, skipped = 0;
for (const d of diagrams) {
  if (!d || !d.make || !d.model || !Array.isArray(d.parts)) continue;
  for (const p of d.parts) {
    const pn = String(p.partNumber || "").trim();
    const name = String(p.name || "").trim();
    if (!pn || !name || pn.length < 3) continue;
    if (/^(n\/a|none|-|0)$/i.test(pn)) continue;
    const mk = slug(d.make);
    const key = [mk, String(d.model).toLowerCase(), pn.toUpperCase()].join("|");
    if (seen.has(key)) { skipped++; continue; }
    seen.add(key);
    const row = {
      make: d.make,
      model: d.model,
      engine: d.variant ? String(d.variant).slice(0, 80) : "",
      year: (String(d.series || "").match(/\b(19|20)\d{2}\b/g) || []).slice(-1)[0] || "",
      category: catMap[d.category] || d.category || "Repair",
      name: name.slice(0, 140),
      partNumber: pn,
      note: "OEM number from the Catcar.info parts diagram. Check the engine code, model year, position and VIN before you buy.",
      source: "Catcar.info aftermarket catalogue",
      sourceUrl: "https://www.catcar.info/",
      checked: today,
    };
    if (!byMake.has(mk)) byMake.set(mk, { make: d.make, rows: [] });
    byMake.get(mk).rows.push(row);
    added++;
  }
}
// Merge OEM filter rows built by scripts/fetch-dasher-filters.mjs (HDASHER, CC BY 4.0).
if (fs.existsSync("data/dasher-filter-parts.json")) {
  const filters = JSON.parse(fs.readFileSync("data/dasher-filter-parts.json", "utf8"));
  let filterAdded = 0;
  for (const r of (filters.rows || [])) {
    if (!r || !r.make || !r.model || !r.partNumber) continue;
    const mk = slug(r.make);
    const key = [mk, String(r.model).toLowerCase(), String(r.partNumber).toUpperCase(), String(r.name || "").toLowerCase()].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    if (!byMake.has(mk)) byMake.set(mk, { make: r.make, rows: [] });
    byMake.get(mk).rows.push(r);
    filterAdded++;
  }
  console.log("HDASHER filter rows added:", filterAdded);
}
// Merge lorry/HGV aftermarket rows built by scripts/fetch-catcar-trucks.py.
if (fs.existsSync("data/catcar-extra-parts.json")) {
  const trucks = JSON.parse(fs.readFileSync("data/catcar-extra-parts.json", "utf8"));
  let truckAdded = 0;
  for (const r of (trucks.rows || [])) {
    if (!r || !r.make || !r.model || !r.partNumber) continue;
    const mk = slug(r.make);
    const key = [mk, String(r.model).toLowerCase(), String(r.partNumber).toUpperCase(), String(r.name || "").toLowerCase()].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    if (!byMake.has(mk)) byMake.set(mk, { make: r.make, rows: [] });
    byMake.get(mk).rows.push(r);
    truckAdded++;
  }
  console.log("Catcar truck aftermarket rows added:", truckAdded);
}
// Merge Mercedes-Benz truck OEM rows built by scripts/fetch-catcar-truck-oem.py.
if (fs.existsSync("data/truck-oem-parts.json")) {
  const tk = JSON.parse(fs.readFileSync("data/truck-oem-parts.json", "utf8"));
  let tkAdded = 0;
  for (const r of (tk.rows || [])) {
    if (!r || !r.make || !r.model || !r.partNumber) continue;
    const mk = slug(r.make);
    const key = [mk, String(r.model).toLowerCase(), String(r.partNumber).toUpperCase(), String(r.name || "").toLowerCase()].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    if (!byMake.has(mk)) byMake.set(mk, { make: r.make, rows: [] });
    byMake.get(mk).rows.push(r);
    tkAdded++;
  }
  console.log("Mercedes truck OEM rows added:", tkAdded);
}
// Merge aircraft FAA PMA rows built by scripts/fetch-aircraft-pma.py (CC0 1.0 via OpenAirDocs).
if (fs.existsSync("data/aircraft-pma.json")) {
  const ac = JSON.parse(fs.readFileSync("data/aircraft-pma.json", "utf8"));
  let acAdded = 0;
  for (const r of (ac.rows || [])) {
    if (!r || !r.make || !r.model || !r.partNumber) continue;
    const mk = slug(r.make);
    const key = [mk, String(r.model).toLowerCase(), String(r.partNumber).toUpperCase(), String(r.name || "").toLowerCase()].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    if (!byMake.has(mk)) byMake.set(mk, { make: r.make, rows: [] });
    byMake.get(mk).rows.push(r);
    acAdded++;
  }
  console.log("Aircraft FAA PMA rows added:", acAdded);
}
const sizes = {};
for (const [mk, group] of byMake) {
  const body = JSON.stringify({ make: group.make, count: group.rows.length, rows: group.rows });
  fs.writeFileSync(`${outDir}/${mk}.json`, body);
  sizes[mk] = group.rows.length;
}
console.log(JSON.stringify({added, skipped, files: byMake.size, sizes}));
