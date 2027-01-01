#!/usr/bin/env node
// Fill empty fields in vehicles.js from data/specs (cardata.wiki, CC BY 4.0).
// Also add missing engine rows for models that exist in vehicles.js.
// Existing values are never overwritten.
import fs from "fs";
import vm from "vm";

const norm = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const slug = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const ctx = {window: {}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("vehicles.js", "utf8"), ctx);
const V = ctx.window.VEHICLE_DATA;
const idx = JSON.parse(fs.readFileSync("data/specs/index.json", "utf8"));
const cache = {};
function specsFor(mk) {
  const e = idx.makes[slug(mk)];
  if (!e) return [];
  if (!cache[e.file]) cache[e.file] = JSON.parse(fs.readFileSync("data/specs/" + e.file, "utf8")).rows;
  return cache[e.file];
}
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
  if (/HYBRID.?DIESEL/.test(s)) return "Diesel (hybrid)";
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
function cleanModel(raw, mk) {
  let model = String(raw || "").trim();
  let yf = 0, yt = 0;
  let m = model.match(/^(19|20)\d{2}\s*[-\/]?\s*(.+)$/);
  if (m) { yf = Number(model.slice(0, 4)); model = m[2]; }
  const mkRe = new RegExp("^\\s*" + mk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s+", "i");
  model = model.replace(mkRe, "");
  m = model.match(/\b(?:Model Year\s*)?(19|20)\d{2}\b\s*$/i);
  if (m && !yf) { yf = Number(model.match(/\b((19|20)\d{2})\b\s*$/)[1]); model = model.replace(/\b(?:Model Year\s*)?(19|20)\d{2}\b\s*$/i, "").trim(); }
  m = model.match(/\b(\d{2})\s*MY\b/i);
  if (m && !yf) { yf = 2000 + Number(m[1]); if (yf > 2030) yf -= 100; model = model.replace(/\b\d{2}\s*MY\b/i, "").trim(); }
  return {model: model.trim(), yf, yt};
}
function modelScore(siteN, specN) {
  if (!siteN || !specN) return 0;
  if (siteN === specN) return 6;
  const min = Math.min(siteN.length, specN.length);
  if (min >= 3 && (siteN.startsWith(specN) || specN.startsWith(siteN))) return 3;
  if (min >= 4 && (siteN.includes(specN) || specN.includes(siteN))) return 2;
  return 0;
}
const fills = {ts: 0, z100: 0, fe: 0, wt: 0, len: 0, wid: 0, ht: 0, wb: 0, nm: 0, cc: 0, hp: 0, body: 0, fuel: 0, trans: 0, drive: 0, ye: 0};
let matched = 0, addedEngines = 0, modelsTouched = 0;
let rowsBefore = 0, rowsAfter = 0;
for (const mk of Object.keys(V)) {
  const specs = specsFor(mk);
  if (!specs.length) continue;
  const prepared = specs.map(r => ({r, ...cleanModel(r.model, mk), yf: Number(r.yf) || 0, yt: Number(r.yt) || 0})).map(o => ({...o, yf: o.yf || o.r.yf || 0}));
  // fix: cleanModel returns yf, spec row may also have yf
  const sp = specs.map(r => {
    const cm = cleanModel(r.model, mk);
    const yf = Number(r.yf) || cm.yf || 0;
    const yt = Number(r.yt) || (yf && cm.yf && !r.yf ? yf : 0) || 0;
    return {r, modelN: norm(cm.model), modelRaw: cm.model, yf, yt};
  });
  for (const md of Object.keys(V[mk])) {
    const nm = norm(md);
    const cand = sp.filter(c => modelScore(nm, c.modelN) > 0);
    if (!cand.length) continue;
    modelsTouched++;
    const modelExact = cand.some(c => c.modelN === nm);
    const usedKeys = new Set();
    const engines = V[mk][md].eng || [];
    rowsBefore += engines.length;
    for (const r of engines) {
      while (r.length < 19) r.push("");
      const y = Number(r[1]) || 0;
      const label = String(r[3] || "").toLowerCase();
      const dm = label.match(/\b([1-6]\.[0-9])\s*l?\b/);
      let best = null, bs = 0;
      for (const c of cand) {
        let s = modelScore(nm, c.modelN);
        const cy = c.yf;
        if (cy && y) {
          const end = c.yt || cy;
          if (y >= cy - 1 && y <= end + 1) s += 3;
          else s -= 1;
        }
        if (dm && c.r.cc && Math.abs(parseFloat(dm[1]) - c.r.cc / 1000) <= 0.15) s += 3;
        if (r[6] && c.r.hp && Math.abs(Number(r[6]) - c.r.hp) <= 6) s += 4;
        if (r[7] && c.r.nm && Math.abs(Number(r[7]) - c.r.nm) <= 15) s += 2;
        if (r[5] && c.r.cc && Math.abs(Number(r[5]) - c.r.cc) <= 80) s += 1;
        if (r[4] && c.r.fuel && fuelLabel(c.r.fuel) && fuelLabel(c.r.fuel) === r[4]) s += 2;
        if (s > bs) { bs = s; best = c; }
      }
      if (!best) {
        // model-level body fallback when exactly one body style exists
        if (!r[18]) {
          const bodies = [...new Set(cand.map(c => bodyLabel(c.r.body)).filter(Boolean))];
          if (bodies.length === 1) { r[18] = bodies[0]; fills.body++; }
        }
        continue;
      }
      if (bs < 5 || (!modelExact && bs < 7)) {
        if (!r[18]) {
          const bodies = [...new Set(cand.map(c => bodyLabel(c.r.body)).filter(Boolean))];
          if (bodies.length === 1) { r[18] = bodies[0]; fills.body++; }
        }
        continue;
      }
      matched++;
      usedKeys.add(best.modelN + "|" + norm(best.r.variant) + "|" + best.yf);
      const b = best.r;
      if (!r[11] && b.ts) { r[11] = b.ts; fills.ts++; }
      if (!r[10] && b.z100) { r[10] = b.z100; fills.z100++; }
      if (!r[12]) {
        if (b.l100) { r[12] = b.l100; fills.fe++; }
        else if (b.mpg) { r[12] = Math.round((282.481453 / b.mpg) * 100) / 100; fills.fe++; }
      }
      if (!r[13] && b.wt) { r[13] = b.wt; fills.wt++; }
      if (!r[14] && b.len) { r[14] = b.len; fills.len++; }
      if (!r[15] && b.wid) { r[15] = b.wid; fills.wid++; }
      if (!r[16] && b.ht) { r[16] = b.ht; fills.ht++; }
      if (!r[17] && b.wb) { r[17] = b.wb; fills.wb++; }
      if (!r[7] && b.nm) { r[7] = b.nm; fills.nm++; }
      if (!r[5] && b.cc) { r[5] = b.cc; fills.cc++; }
      if (!r[6] && b.hp) { r[6] = b.hp; fills.hp++; }
      if (!r[4]) { const f = fuelLabel(b.fuel); if (f) { r[4] = f; fills.fuel++; } }
      if (!r[8]) { const t = transLabel(b.gearbox, b.gears); if (t) { r[8] = t; fills.trans++; } }
      if (!r[9]) { const d = driveLabel(b.drive); if (d) { r[9] = d; fills.drive++; } }
      if (!r[18]) { const bl = bodyLabel(b.body); if (bl) { r[18] = bl; fills.body++; } }
      if ((!r[2] || r[2] === "") && (best.yf || best.yt) && y) {
        const end = best.yt || best.yf;
        if (end && end >= y - 1 && end <= y + 12) { r[2] = end; fills.ye++; }
      }
    }
    // Add engine rows from cardata that are not in the site data for this model
    const sigOf = (cc, hp, fuel) => {
      const ccn = Number(cc) || 0, hpn = Number(hp) || 0;
      const f = /diesel/i.test(String(fuel || "")) ? "d" : /electric/i.test(String(fuel || "")) ? "e" : "p";
      if (!ccn && !hpn) return "";
      return (ccn ? Math.round(ccn / 40) : "x") + "|" + (hpn ? Math.round(hpn / 6) : "x") + "|" + f;
    };
    const existingKeys = new Set(engines.map(e => norm(e[3]) + "|" + (Number(e[1]) || 0)));
    const existingSigs = new Set(engines.map(e => sigOf(e[5], e[6], e[4])).filter(Boolean));
    for (const c of cand) {
      if (!modelExact && modelScore(nm, c.modelN) < 2) continue;
      const b = c.r;
      const variant = String(b.variant || "").trim();
      if (!variant || !c.yf) continue;
      const specCount = [b.cc, b.hp, b.nm, b.gearbox, b.drive, b.len].filter(x => Number(x) || String(x || "").trim()).length;
      if (!Number(b.hp) && !/electric/i.test(String(b.fuel || "")) && !Number(b.cc)) continue;
      if (specCount < 2) continue;
      const label = variant;
      const key = norm(label) + "|" + (Number(c.yf) || 0);
      if (existingKeys.has(key)) continue;
      const sig = sigOf(b.cc, b.hp, b.fuel);
      if (sig && existingSigs.has(sig)) continue;
      if (usedKeys.has(c.modelN + "|" + norm(variant) + "|" + c.yf)) continue;
      const trans = transLabel(b.gearbox, b.gears);
      const drive = driveLabel(b.drive);
      const fuel = fuelLabel(b.fuel);
      const row = [
        `${md} (${c.yf || ""})`.replace(/\s+\)$/, ")").replace(/ \(\)$/, ""),
        c.yf || "", c.yt || c.yf || "", label, fuel, Number(b.cc) || "", Number(b.hp) || "", Number(b.nm) || "",
        trans, drive, Number(b.z100) || "", Number(b.ts) || "",
        b.l100 ? b.l100 : (b.mpg ? Math.round((282.481453 / b.mpg) * 100) / 100 : ""),
        Number(b.wt) || "", Number(b.len) || "", Number(b.wid) || "", Number(b.ht) || "", Number(b.wb) || "",
        bodyLabel(b.body) || ""
      ];
      engines.push(row);
      existingKeys.add(key);
      if (sig) existingSigs.add(sig);
      addedEngines++;
    }
    rowsAfter += engines.length;
  }
}
const header = `// Workshop UK vehicle database (cleaned from vehicles data; missing fields filled from cardata.wiki CC BY 4.0).\n// Load before index.html app script. Array indices: [0:gen, 1:ys, 2:ye, 3:label, 4:fuel, 5:cc, 6:hp, 7:nm, 8:trans, 9:drive, 10:z100, 11:ts, 12:fe, 13:wt, 14:lengthMm, 15:widthMm, 16:heightMm, 17:wheelbaseMm, 18:bodyType]\n`;
fs.writeFileSync("vehicles.js", header + "window.VEHICLE_DATA = " + JSON.stringify(V) + ";\n");
console.log(JSON.stringify({modelsTouched, matched, addedEngines, rowsBefore, rowsAfter, fills, bytes: fs.statSync("vehicles.js").size}));
