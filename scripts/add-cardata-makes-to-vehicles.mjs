#!/usr/bin/env node
// Add makes that exist in the cardata.wiki spec files (data/specs/) but not yet
// in vehicles.js. Rows use the same layout as the rest of vehicles.js.
// Source: cardata.wiki (CC BY 4.0).
import fs from "fs";
import vm from "vm";

const NEW_MAKES = {
  abarth: "Abarth",
  bac: "BAC",
  farizon: "Farizon",
  gwm: "GWM",
  ginetta: "Ginetta",
  levc: "LEVC",
  leapmotor: "Leapmotor",
  munro: "Munro",
  skywell: "Skywell",
  zender: "Zender",
};

const norm = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const HEADER = "// Workshop UK vehicle database (cleaned from vehicles data; missing fields filled from cardata.wiki CC BY 4.0).\n// Load before index.html app script. Array indices: [0:gen, 1:ys, 2:ye, 3:label, 4:fuel, 5:cc, 6:hp, 7:nm, 8:trans, 9:drive, 10:z100, 11:ts, 12:fe, 13:wt, 14:lengthMm, 15:widthMm, 16:heightMm, 17:wheelbaseMm, 18:bodyType]\n";

function bodyLabel(b) {
  const s = String(b || "").toLowerCase();
  if (/hatch|compact/.test(s)) return "Hatchback";
  if (/saloon|sedan|notch/.test(s)) return "Saloon";
  if (/estate|wagon|touring|avant|sw|kombi/.test(s)) return "Estate";
  if (/suv|off.?road|crossover|4x4/.test(s)) return "SUV";
  if (/convert|cabrio|roadster|spider|spyder|targa/.test(s)) return "Convertible";
  if (/coupe|fastback/.test(s)) return "Coupe";
  if (/mpv|minivan|people|van/.test(s)) return "MPV";
  return "";
}
function fuelLabel(f) {
  const s = String(f || "").toUpperCase();
  if (!s) return "";
  if (/PLUG.?IN/.test(s)) return "Plug-in Hybrid";
  if (/HYBRID/.test(s) && /DIESEL/.test(s)) return "Diesel (hybrid)";
  if (/HYBRID/.test(s)) return "Petrol Hybrid";
  if (/ELECTRIC/.test(s)) return "Electric";
  if (/DIESEL/.test(s)) return "Diesel";
  if (/^PETROL/.test(s)) return "Petrol";
  if (/LPG/.test(s)) return "LPG";
  if (/CNG|NATURAL GAS/.test(s)) return "CNG";
  return "";
}
function transLabel(gearbox, gears) {
  const g = String(gearbox || "").toUpperCase();
  const n = Number(gears) || 0;
  if (!g) return "";
  const sp = n ? `${n}-speed ` : "";
  if (/^CVT/.test(g)) return n ? `${n}-speed CVT` : "CVT";
  if (/DCT|DUAL CLUTCH|DSG|TCT|SELESPEED|SEMI/.test(g)) return `${sp}dual-clutch automatic`.trim();
  if (/AUTOMATIC|AT\b|TIPTRONIC|ZF/.test(g)) return `${sp}automatic`.trim();
  if (/MANUAL|MT\b/.test(g)) return `${sp}manual`.trim();
  return "";
}
function driveLabel(d) {
  const s = String(d || "").toUpperCase();
  if (/AWD|4WD|FOUR/.test(s)) return "All Wheel Drive";
  if (/RWD/.test(s)) return "Rear Wheel Drive";
  if (/FWD/.test(s)) return "Front Wheel Drive";
  return "";
}
function cleanModel(raw, make) {
  let model = String(raw || "").trim();
  model = model.replace(/^(?:19|20)\d{2}(?=[A-Za-z])/, "");
  const ym = model.match(/^((?:19|20)\d{2})\s+(.+)$/);
  if (ym && norm(ym[2]).startsWith(norm(make))) model = ym[2].trim();
  const mk = norm(make);
  if (mk && norm(model).startsWith(mk) && norm(model).length > mk.length + 1) {
    const short = model.replace(new RegExp("^\\s*" + make.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s+", "i"), "").trim();
    if (short) model = short;
  }
  return model.trim();
}
const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("vehicles.js", "utf8"), ctx);
const V = ctx.window.VEHICLE_DATA;

const report = [];
for (const [specSlug, makeName] of Object.entries(NEW_MAKES)) {
  if (V[makeName]) continue;
  const file = "data/specs/" + specSlug + ".json";
  if (!fs.existsSync(file)) { console.log("skip", makeName, "(no spec file)"); continue; }
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const groups = new Map();
  for (const r of data.rows) {
    let model = cleanModel(r.model, makeName);
    if (!model) continue;
    if (makeName === "Abarth" && /^500\s*\/\s*595\s*\/\s*695$/.test(model)) {
      const v = String(r.variant || "");
      if (/^500\b/.test(v)) model = "500";
      else if (/^595\b/.test(v)) model = "595";
      else if (/^695\b/.test(v)) model = "695";
      else if (/^595\/695\b/.test(v)) model = "595";
    }
    const yf = Number(r.yf) || null;
    const yt = Number(r.yt) || null;
    const hp = num(r.hp);
    let label = String(r.variant || r.model || "").trim();
    if (hp && !/\(\s*\d+(\.\d+)?\s*(?:hp|ps)\s*\)/i.test(label)) label += ` (${Math.round(hp)} HP)`;
    const l100 = num(r.l100) || (r.mpg ? Math.round((282.481453 / Number(r.mpg)) * 100) / 100 : null);
    const row = [
      `${model} (${yf || ""})`.replace(/\s+\)$/, ")"),
      yf || "",
      yt,
      label,
      fuelLabel(r.fuel) || null,
      num(r.cc),
      hp,
      num(r.nm),
      transLabel(r.gearbox, r.gears) || null,
      driveLabel(r.drive) || null,
      num(r.z100),
      num(r.ts),
      l100,
      num(r.wt),
      num(r.len),
      num(r.wid),
      num(r.ht),
      num(r.wb),
      bodyLabel(r.body) || null,
    ];
    if (!groups.has(model)) groups.set(model, []);
    groups.get(model).push(row);
  }
  if (!groups.size) { console.log("skip", makeName, "(no rows)"); continue; }
  const modelObj = {};
  for (const model of [...groups.keys()].sort((a, b) => a.localeCompare(b, "en"))) {
    const rows = groups.get(model).sort((a, b) => (Number(a[1]) || 0) - (Number(b[1]) || 0) || String(a[3]).localeCompare(String(b[3])));
    const ys = Math.min(...rows.map(r => Number(r[1]) || 9999).filter(y => y !== 9999));
    const ye = rows.some(r => !r[2]) ? null : Math.max(...rows.map(r => Number(r[2]) || 0));
    modelObj[model] = { ys: Number.isFinite(ys) ? ys : null, ye, eng: rows };
  }
  V[makeName] = modelObj;
  report.push({ make: makeName, models: Object.keys(modelObj).length, engines: [...groups.values()].reduce((n, a) => n + a.length, 0) });
}

const sorted = {};
for (const k of Object.keys(V).sort((a, b) => a.localeCompare(b, "en"))) sorted[k] = V[k];
fs.writeFileSync("vehicles.js", HEADER + "window.VEHICLE_DATA = " + JSON.stringify(sorted) + ";\n");
console.log(JSON.stringify({ added: report, makes: Object.keys(sorted).length, bytes: fs.statSync("vehicles.js").size }, null, 1));
