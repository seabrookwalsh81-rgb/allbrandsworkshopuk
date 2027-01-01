// Build data/uk-recalls.json from the DVSA UK vehicle recall file (Open Government Licence v3.0).
// Source file: https://carsmultiverse.com/data/uk-recalls-dvsa.json (copy of DVSA RecallsFile.csv).
// Every row keeps its source and licence in the output file.
import fs from "node:fs";
import vm from "node:vm";

const SOURCE_URL = "https://carsmultiverse.com/data/uk-recalls-dvsa.json";
const OFFICIAL_URL = "https://check-vehicle-recalls.service.gov.uk/";
const LICENSE_URL = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/";
const OUT = "data/uk-recalls.json";

function normMake(value) {
  return String(value || "").normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/[^a-z0-9]/g, "");
}

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("vehicles.js", "utf8"), ctx);
const VEHICLE_DATA = ctx.window.VEHICLE_DATA || {};
const keys = Object.keys(VEHICLE_DATA);
const keyNorm = new Map(keys.map(k => [normMake(k), k]));
const makeAlias = new Map([["vw", "volkswagen"], ["mercedes", "mercedesbenz"], ["chevy", "chevrolet"]]);
function canonMake(name) {
  const v = normMake(name);
  if (!v) return null;
  if (keyNorm.has(v)) return keyNorm.get(v);
  const target = makeAlias.get(v) || v;
  for (const k of keys) {
    const kv = normMake(k);
    if ((makeAlias.get(kv) || kv) === target) return k;
  }
  return null;
}
// Makes whose DVSA name covers several brands, or uses a different spelling.
const MULTI_MAKE = {
  fiatchryslerautomobiles: ["Abarth", "Alfa Romeo", "Chrysler", "Dodge", "Fiat", "Jeep", "Lancia"],
  dsautomobiles: ["DS"],
  citroen: ["Citroën"],
};
function targetsFor(rawMake) {
  const n = normMake(rawMake);
  if (MULTI_MAKE[n]) return MULTI_MAKE[n].filter(m => keys.includes(m));
  const c = canonMake(rawMake);
  return c ? [c] : [];
}

const rows = JSON.parse(fs.readFileSync("/tmp/ukrecalls.json", "utf8")).data || [];
const makes = {};
let kept = 0;
for (const r of rows) {
  const targets = targetsFor(r.make);
  if (!targets.length) continue;
  const row = {
    r: String(r.reference || "").trim(),
    d: String(r.launched || "").trim(),
    m: String(r.models || "").trim().slice(0, 160),
    c: String(r.concern || "").trim().slice(0, 500),
    v: Number(r.vehicles) || 0,
  };
  if (!row.m || !row.c) continue;
  for (const t of targets) {
    (makes[t] = makes[t] || []).push(row);
  }
  kept++;
}
for (const list of Object.values(makes)) list.sort((a, b) => String(b.d).localeCompare(String(a.d)));

const out = {
  credit: "UK vehicle recalls: DVSA (Check vehicle recalls), via CarsMultiverse (CC BY 4.0). Contains public sector information licensed under the Open Government Licence v3.0.",
  source: "DVSA Check vehicle recalls (RecallsFile.csv), via CarsMultiverse uk-recalls-dvsa dataset",
  sourceUrl: SOURCE_URL,
  officialUrl: OFFICIAL_URL,
  licence: "Open Government Licence v3.0; CarsMultiverse data CC BY 4.0",
  licenceUrl: LICENSE_URL,
  checked: new Date().toISOString().slice(0, 10),
  rows: kept,
  makes,
};
fs.writeFileSync(OUT, JSON.stringify(out));
const size = fs.statSync(OUT).size;
console.log(`wrote ${OUT}: ${kept} rows, ${Object.keys(makes).length} makes, ${(size / 1024).toFixed(0)} KB`);
console.log("top makes:", Object.entries(makes).sort((a, b) => b[1].length - a[1].length).slice(0, 15).map(([m, l]) => `${m}(${l.length})`).join(", "));
