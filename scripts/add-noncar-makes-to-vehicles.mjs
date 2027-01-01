#!/usr/bin/env node
// Add non-car makes (motorcycles, boats, jet skis, outboard motors, lorries/HGV) to vehicles.js and data/generations.json.
// Models come from rows with a "body" field in data/oem-diagrams.json and data/catcar-extra-parts.json models.
// These rows only carry an OEM parts catalogue entry; no engine performance specs are added.
import fs from "fs";
import vm from "vm";

const norm = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const slug = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const diagrams = JSON.parse(fs.readFileSync("data/oem-diagrams.json", "utf8"));
const groups = new Map(); // make -> Map(model -> { body, years:Set })
function addModel(make, model, body, year) {
  if (!make || !model || !body) return;
  if (!groups.has(make)) groups.set(make, new Map());
  const mm = groups.get(make);
  if (!mm.has(model)) mm.set(model, { body, years: new Set() });
  if (year) mm.get(model).years.add(year);
}
for (const r of diagrams) {
  if (!r || !r.body || !r.make || !r.model) continue;
  const m = String(r.series || "").match(/\b(19|20)\d{2}\b/);
  addModel(r.make, r.model, r.body, m ? Number(m[0]) : null);
}
if (fs.existsSync("data/catcar-extra-parts.json")) {
  const extra = JSON.parse(fs.readFileSync("data/catcar-extra-parts.json", "utf8"));
  for (const m of (extra.models || [])) addModel(m.make, m.model, m.body || "Truck", m.year || null);
}
if (fs.existsSync("data/aircraft-pma.json")) {
  const ac = JSON.parse(fs.readFileSync("data/aircraft-pma.json", "utf8"));
  for (const m of (ac.models || [])) addModel(m.make, m.model, m.body || "Aeroplane", null);
}

// Load vehicles.js
const src = fs.readFileSync("vehicles.js", "utf8");
const headerLines = [];
for (const line of src.split("\n")) {
  if (line.startsWith("//")) headerLines.push(line);
  else if (line.startsWith("window.VEHICLE_DATA")) break;
}
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(src, ctx);
const V = ctx.window.VEHICLE_DATA;

const addedMakes = [];
for (const [make, models] of groups) {
  if (V[make]) { console.log("skip existing make", make); continue; }
  const modelObj = {};
  for (const [model, info] of [...models.entries()].sort((a, b) => a[0].localeCompare(b[0], "en"))) {
    const years = [...info.years].filter(Boolean).sort((a, b) => a - b);
    const ys = years.length ? years[0] : null;
    const ye = years.length ? years[years.length - 1] : null;
    const eng = [];
    if (years.length) {
      for (const y of years) {
        eng.push([`${model} (${y})`, y, y, `OEM parts catalogue (${y})`, null, null, null, null, null, null, null, null, null, null, null, null, null, null, info.body]);
      }
    } else {
      eng.push([`${model} (catalogue)`, null, null, "OEM parts catalogue", null, null, null, null, null, null, null, null, null, null, null, null, null, null, info.body]);
    }
    modelObj[model] = { ys, ye, eng };
  }
  V[make] = modelObj;
  addedMakes.push({ make, models: Object.keys(modelObj).length });
}
const sorted = {};
for (const k of Object.keys(V).sort((a, b) => a.localeCompare(b, "en"))) sorted[k] = V[k];
fs.writeFileSync("vehicles.js", headerLines.join("\n") + "\nwindow.VEHICLE_DATA = " + JSON.stringify(sorted) + ";\n");

// generations.json
const G = JSON.parse(fs.readFileSync("data/generations.json", "utf8"));
G.brands ||= {};
let addedModels = 0;
for (const [make, models] of groups) {
  const bkey = norm(make);
  if (!G.brands[bkey]) G.brands[bkey] = { name: make, models: {} };
  const brand = G.brands[bkey];
  brand.models ||= {};
  for (const [model, info] of models) {
    const mkey = norm(model);
    if (!mkey || brand.models[mkey]) continue;
    const years = [...info.years].filter(Boolean).sort((a, b) => a - b);
    const gens = years.length
      ? years.map(y => [`Model year ${y}`, y, y])
      : [["Parts catalogue", null, null]];
    brand.models[mkey] = { name: model, gens };
    addedModels++;
  }
}
let nBrands = 0, nModels = 0, nGens = 0, nOpen = 0;
for (const b of Object.values(G.brands)) {
  nBrands++;
  for (const m of Object.values(b.models || {})) {
    nModels++;
    for (const g of (m.gens || [])) {
      nGens++;
      if (g[2] === null || g[2] === undefined) nOpen++;
    }
  }
}
G.stats = { brands: nBrands, models: nModels, generations: nGens, openEnded: nOpen };
fs.writeFileSync("data/generations.json", JSON.stringify(G));
console.log(JSON.stringify({ addedMakes, addedModels, vehiclesMakes: Object.keys(sorted).length, genBrands: nBrands, genModels: nModels, genGenerations: nGens }));
