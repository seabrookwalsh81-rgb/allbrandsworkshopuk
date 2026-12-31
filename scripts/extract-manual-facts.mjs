#!/usr/bin/env node
// Extract safe facts (tyre pressures, oil grades, fluid capacities, service intervals)
// from owner manual PDFs in ./manuals and write data/manual-facts.json.
// Facts only. No manual text, photos or diagrams are copied.
// Manual credit: mycarusermanual.com (owner manuals).
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { PDFParse } from "pdf-parse";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const MANUAL_DIR = path.join(ROOT, "manuals");
const OUT = path.join(ROOT, "data", "manual-facts.json");
const TODAY = new Date().toISOString().slice(0, 10);

const MAKE_SLUGS = { "aston martin": "aston-martin", audi: "audi", bmw: "bmw", chevrolet: "chevrolet", citroen: "citroen", "citroën": "citroen", cupra: "cupra", ds: "ds", dacia: "dacia", fiat: "fiat", ford: "ford", honda: "honda", hyundai: "hyundai", jaguar: "jaguar", jeep: "jeep", kia: "kia", "land rover": "land-rover", "range rover": "range-rover", lexus: "lexus", mazda: "mazda", mercedes: "mercedes", "mercedes-benz": "mercedes", "mercedes-amg": "mercedes", mg: "mg", mini: "mini", mitsubishi: "mitsubishi", nissan: "nissan", peugeot: "peugeot", porsche: "porsche", ram: "ram", renault: "renault", seat: "seat", "škoda": "skoda", skoda: "skoda", subaru: "subaru", suzuki: "suzuki", tesla: "tesla", toyota: "toyota", vauxhall: "vauxhall", volkswagen: "vw", vw: "vw", volvo: "volvo" };

function loadVehicleData() {
  const src = fs.readFileSync(path.join(ROOT, "vehicles.js"), "utf8");
  const m = src.match(/window\.VEHICLE_DATA\s*=\s*(\{[\s\S]*\})\s*;?\s*$/);
  if (!m) throw new Error("VEHICLE_DATA not found in vehicles.js");
  return JSON.parse(m[1]);
}
const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const low = s => String(s || "").toLowerCase();

function findVehicle(vd, filename, text) {
  const hay = (low(filename) + " " + low(text.slice(0, 12000)));
  const fnHay = low(filename).replace(/[_\-]+/g, " ");
  const makes = Object.keys(vd).sort((a, b) => b.length - a.length);
  let make = null;
  // Prefer a make found in the file name, then in the manual text.
  for (const pass of [fnHay, hay]) {
    for (const mk of makes) {
      const k = low(mk);
      if (k.length >= 3 && pass.includes(k)) { make = mk; break; }
      if (mk === "VW" && /\bvw\b/.test(pass)) { make = mk; break; }
    }
    if (make) break;
  }
  if (!make) return { make: null, model: null, year: null };
  const models = Object.keys(vd[make] || {}).sort((a, b) => b.length - a.length);
  let model = null;
  for (const pass of [fnHay, hay]) {
    for (const mo of models) {
      const k = low(mo);
      if (k.length < 2) continue;
      if (pass.includes(k)) { model = mo; break; }
    }
    if (model) break;
  }
  // Model year: 4-digit year in the file name first, then in the text.
  const ym = fnHay.match(/\b(19[5-9]\d|20[0-3]\d)\b/) || hay.match(/\b(19[5-9]\d|20[0-3]\d)\b/);
  return { make, model, year: ym ? Number(ym[1]) : null };
}

function cleanLine(s) {
  return String(s || "").replace(/\s+/g, " ").replace(/^[•\-–—*. ]+/, "").trim();
}

function linesOf(text) {
  return text.split(/\r?\n/).map(cleanLine).filter(l => l.length >= 4 && l.length <= 180);
}

function extractFacts(text) {
  const lines = linesOf(text);
  const seen = new Set();
  const pick = (arr, test, ctxWords, limit) => {
    const out = [];
    for (let i = 0; i < lines.length && out.length < limit; i++) {
      const l = lines[i];
      if (!test(l)) continue;
      if (ctxWords && ctxWords.length && !ctxWords.some(w => low(l).includes(w))) {
        // allow the keyword on a neighbour line, but keep only the value line
        const around = low((lines[i - 1] || "") + " " + (lines[i + 1] || ""));
        if (!ctxWords.some(w => around.includes(w))) continue;
      }
      const key = low(l);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(l);
    }
    return out;
  };
  // 1. Tyre pressures: a pressure value near tyre/tyre words.
  const pressures = pick(lines,
    l => /\b(tyre|tire|reifen)\b/i.test(l) && /\b\d{1,2}([.,]\d)?\s?(bar|psi|kpa)\b/i.test(l) ||
         /\b(front|rear|vorne|hinten)\b/i.test(l) && /\b\d{1,2}([.,]\d)?\s?(bar|psi|kpa)\b/i.test(l),
    ["tyre", "tire", "reifen", "pressure", "druck"], 8);
  // 2. Oil grades and approvals.
  const oil = pick(lines,
    l => /\b(0W|5W|10W|15W|20W|25W)-\d{2}\b/i.test(l) || /\bSAE\s*\d{1,2}W-\d{2}\b/i.test(l),
    ["oil", "engine", "sae", "viscosity", "specification", "approval", "longlife"], 8);
  // 3. Fluid capacities.
  const fluids = pick(lines,
    l => /\b(engine oil|coolant|brake fluid|adblue|washer fluid|power steering|gearbox oil|transmission oil|differential oil|refrigerant)\b/i.test(l) &&
         /\b\d+(?:[.,]\d+)?\s?(l|litre|litres|liter|liters|qt|quarts|gal)\b/i.test(l),
    [], 8);
  // 4. Service intervals.
  const service = pick(lines,
    l => /\b(service|maintenance|oil change|inspection|interval)\b/i.test(l) &&
         /\b(every\s+\d+[\d,.]*\s?(miles|mi|km|months|years)|\d[\d,.]*\s?(miles|mi|km)\b|every\s+\d+\s+(months|years))\b/i.test(l),
    [], 8);
  return { tyrePressures: pressures, oilGrades: oil, fluidCapacities: fluids, serviceIntervals: service };
}

async function pdfText(file) {
  const buf = fs.readFileSync(file);
  const parser = new PDFParse({ data: new Uint8Array(buf) });
  const res = await parser.getText();
  try { await parser.destroy(); } catch {}
  return res.text || "";
}

function manualFiles() {
  const files = [];
  const scan = dir => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) scan(p);
      else if (/\.pdf$/i.test(e.name)) files.push(p);
    }
  };
  scan(MANUAL_DIR);
  // Also allow PDFs directly in the project root.
  for (const e of fs.readdirSync(ROOT, { withFileTypes: true })) if (e.isFile() && /\.pdf$/i.test(e.name)) files.push(path.join(ROOT, e.name));
  return files;
}

const vd = loadVehicleData();
const rows = [];
const files = manualFiles();
for (const file of files) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  try {
    const text = await pdfText(file);
    const veh = findVehicle(vd, path.basename(file), text);
    if (!veh.make) { console.log("SKIP (no make match):", rel); continue; }
    if (!veh.model) { console.log("SKIP (no model match):", rel, "make", veh.make); continue; }
    const facts = extractFacts(text);
    const count = Object.values(facts).reduce((n, a) => n + a.length, 0);
    if (!count) { console.log("SKIP (no safe facts found):", rel, veh.make, veh.model); continue; }
    const slug = MAKE_SLUGS[low(veh.make)] || MAKE_SLUGS[low(veh.make.replace("Mercedes-AMG", "mercedes"))];
    rows.push({
      make: veh.make, model: veh.model, year: veh.year || null,
      ...facts,
      manualFile: rel,
      credit: "Owner manual facts from mycarusermanual.com",
      sourceUrl: slug ? "https://www.mycarusermanual.com/" + slug : "https://www.mycarusermanual.com/",
      checked: TODAY,
    });
    console.log("OK:", rel, "→", veh.make, veh.model, veh.year || "", JSON.stringify(Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, v.length]))));
  } catch (e) {
    console.log("ERROR:", rel, e.message);
  }
}
fs.writeFileSync(OUT, JSON.stringify(rows, null, 1));
console.log(JSON.stringify({ pdfFiles: files.length, rows: rows.length, out: "data/manual-facts.json" }));
