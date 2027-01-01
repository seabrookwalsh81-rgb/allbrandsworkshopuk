#!/usr/bin/env node
// Add makes that have parts data in data/oem-parts-extra/ but are not yet in vehicles.js.
// Models and year ranges come from data/generations.json; part rows come from oem-parts-extra.
// These makes have parts catalogue entries only (no engine specs in vehicles.js).
import fs from "fs";
import vm from "vm";

const norm = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("vehicles.js", "utf8"), ctx);
const V = ctx.window.VEHICLE_DATA;
const src = fs.readFileSync("vehicles.js", "utf8");
const headerLines = [];
for (const line of src.split("\n")) {
  if (line.startsWith("//")) headerLines.push(line);
  else if (line.startsWith("window.VEHICLE_DATA")) break;
}

const G = JSON.parse(fs.readFileSync("data/generations.json", "utf8"));
const extraMakes = new Map(); // make -> Set(models from part rows)
for (const f of fs.readdirSync("data/oem-parts-extra")) {
  if (!f.endsWith(".json")) continue;
  const j = JSON.parse(fs.readFileSync("data/oem-parts-extra/" + f, "utf8"));
  if (!j || !j.make || V[j.make]) continue;
  if (!extraMakes.has(j.make)) extraMakes.set(j.make, new Set());
  for (const r of (j.rows || [])) if (r && r.model) extraMakes.get(j.make).add(String(r.model).trim());
}

const added = [];
for (const [make, partModels] of [...extraMakes.entries()].sort((a, b) => a[0].localeCompare(b[0], "en"))) {
  const brand = G.brands?.[norm(make)];
  const models = new Map(); // model name -> gens []
  if (brand && brand.models) {
    for (const m of Object.values(brand.models)) {
      const name = String(m.name || "").trim();
      if (!name) continue;
      models.set(name, Array.isArray(m.gens) ? m.gens : []);
    }
  }
  for (const pm of partModels) {
    if (!models.has(pm)) {
      const bm = brand && brand.models ? brand.models[norm(pm)] : null;
      models.set(pm, bm && Array.isArray(bm.gens) ? bm.gens : [["Parts catalogue", null, null]]);
    }
  }
  if (!models.size) continue;
  const modelObj = {};
  for (const [name, gens] of [...models.entries()].sort((a, b) => a[0].localeCompare(b[0], "en"))) {
    const gs = (gens || []).filter(g => Array.isArray(g));
    const years = gs.map(g => Number(g[1])).filter(n => Number.isFinite(n) && n > 1900);
    const ys = years.length ? Math.min(...years) : null;
    const ye = years.length ? Math.max(...years) : null;
    const eng = gs.length
      ? gs.map(g => [String(g[0] || `${name} parts catalogue`), g[1] ?? null, g[2] ?? null, "Parts catalogue", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null])
      : [[`${name} (parts catalogue)`, null, null, "Parts catalogue", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null]];
    modelObj[name] = { ys, ye, eng };
  }
  V[make] = modelObj;
  added.push({ make, models: Object.keys(modelObj).length });
}

const sorted = {};
for (const k of Object.keys(V).sort((a, b) => a.localeCompare(b, "en"))) sorted[k] = V[k];
fs.writeFileSync("vehicles.js", headerLines.join("\n") + "\nwindow.VEHICLE_DATA = " + JSON.stringify(sorted) + ";\n");
console.log(JSON.stringify({ added, makes: Object.keys(sorted).length, models: Object.values(sorted).reduce((n, m) => n + Object.keys(m).length, 0) }));
