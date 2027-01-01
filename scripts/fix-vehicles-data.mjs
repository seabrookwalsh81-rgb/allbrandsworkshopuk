#!/usr/bin/env node
// Repair known errors in vehicles.js:
//  - model names that wrongly include the make's company name ("AUTOMOBILES DS 3")
//  - HTML entities left in labels ("Start &amp; Stop")
//  - impossible spec values (top speed 2239 km/h, width 46888 mm, weight 14605 kg, ...)
//  - junk model rows created from failed parsing ("nan")
// Existing good values are never changed.
import fs from "fs";
import vm from "vm";

const HEADER = "// Workshop UK vehicle database (cleaned from vehicles data; missing fields filled from cardata.wiki CC BY 4.0).\n// Load before index.html app script. Array indices: [0:gen, 1:ys, 2:ye, 3:label, 4:fuel, 5:cc, 6:hp, 7:nm, 8:trans, 9:drive, 10:z100, 11:ts, 12:fe, 13:wt, 14:lengthMm, 15:widthMm, 16:heightMm, 17:wheelbaseMm, 18:bodyType]\n";

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("vehicles.js", "utf8"), ctx);
const V = ctx.window.VEHICLE_DATA;

const ENTITIES = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
function decodeEntities(value) {
  return String(value).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    const key = code.toLowerCase();
    return key in ENTITIES ? ENTITIES[key] : m;
  });
}

// Model key fixes that depend on the make.
const MODEL_MAP = {
  DR: {
    "MOTOR dr cityCROSS": "CityCross",
    "MOTOR dr1": "1",
    "MOTOR dr2": "2",
    "MOTOR dr5": "5",
  },
  DFSK: { "MOTOR CO LTD": "Unspecified" },
};
function cleanModelKey(make, model) {
  let n = String(model || "").trim();
  if (!n) return "";
  if (/^(nan|undefined|null|n\/a)$/i.test(n)) return "";
  if (/^Non renseign/i.test(n)) return "";
  if (MODEL_MAP[make] && MODEL_MAP[make][n]) return MODEL_MAP[make][n];
  n = n
    .replace(/^AUTOMOBILES\s+/i, "")
    .replace(/^MOTORS\s+/i, "")
    .replace(/^Motors\s+/i, "")
    .replace(/^MOTOR\s+/i, "")
    .replace(/^Motor\s+/i, "")
    .replace(/^Trucks\s+/i, "")
    .replace(/^MERCEDES[\s-]+BENZ\s+/i, "")
    .replace(/^TIGGO\s+/i, "Tiggo ");
  if (make === "Lightyear") n = n.replace(/^Lightyear\s+/i, "");
  return n.trim();
}

const fixes = {};
const bump = k => { fixes[k] = (fixes[k] || 0) + 1; };
let droppedModels = 0, renamedModels = 0, mergedModels = 0;

function cleanRow(r, modelName) {
  if (!Array.isArray(r)) return r;
  const row = r.slice();
  while (row.length < 19) row.push(null);
  for (const i of [0, 3, 4, 8, 9, 18]) if (typeof row[i] === "string") row[i] = decodeEntities(row[i]);
  // Helper for numeric cells.
  const num = i => {
    const v = row[i];
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  // hp: repair from the label if the stored value is impossible.
  let hp = num(6);
  if (hp !== null) {
    if (hp > 2500) {
      const m = String(row[3] || "").match(/\((\d+(?:\.\d+)?)\s*HP\)/i);
      const fromLabel = m ? Number(m[1]) : NaN;
      row[6] = Number.isFinite(fromLabel) && fromLabel >= 5 && fromLabel <= 2500 ? fromLabel : null;
      bump("hp");
    } else if (hp < 5) { row[6] = null; bump("hp"); }
  }
  // Torque.
  const nm = num(7);
  if (nm !== null && (nm <= 0 || nm > 2500)) { row[7] = null; bump("nm"); }
  // 0-100 km/h (slow classics such as the 2CV can take ~45 s).
  const z100 = num(10);
  if (z100 !== null && (z100 < 1.5 || z100 > 60)) { row[10] = null; bump("z100"); }
  // Top speed (km/h). Hypercars stay under 460.
  const ts = num(11);
  if (ts !== null && (ts < 60 || ts > 460)) { row[11] = null; bump("ts"); }
  // Fuel use (L/100 km).
  const fe = num(12);
  if (fe !== null) {
    const fuel = String(row[4] || "").toLowerCase();
    if (fe > 40 || fe < 0.2 || (/electric/.test(fuel) && !/hybrid/.test(fuel))) { row[12] = null; bump("fe"); }
  }
  // Kerb weight (kg).
  let wt = num(13);
  if (wt !== null) {
    if (wt >= 100 && wt < 300) { row[13] = Math.round(wt * 10 * 10) / 10; bump("wt"); }
    else if (wt >= 10000 && wt <= 20000) { row[13] = Math.round(wt / 10 * 10) / 10; bump("wt"); }
    else if (wt < 100 || wt > 4000) { row[13] = null; bump("wt"); }
  }
  // Engine size (cc).
  let cc = num(5);
  if (cc !== null) {
    if (cc > 13000 && cc / 10 >= 800 && cc / 10 <= 13000) { row[5] = Math.round(cc / 10 * 10) / 10; bump("cc"); }
    else if (cc >= 80 && cc < 200 && cc * 10 <= 2000) { row[5] = cc * 10; bump("cc"); }
    else if (cc < 80) { row[5] = null; bump("cc"); }
  }
  // Dimensions (mm).
  const len = num(14); if (len !== null && (len < 1500 || len > 7000)) { row[14] = null; bump("len"); }
  const wid = num(15); if (wid !== null && (wid < 1300 || wid > 2300)) { row[15] = null; bump("wid"); }
  const ht = num(16); if (ht !== null && (ht < 800 || ht > 2500)) { row[16] = null; bump("ht"); }
  const wb = num(17); if (wb !== null && (wb < 1500 || wb > 4500)) { row[17] = null; bump("wb"); }
  // Rebuild the generation label when the model name changed.
  if (modelName) row[0] = `${modelName} (${Number(row[1]) || ""})`.replace(/\s+\)$/, ")");
  return row;
}

const out = {};
for (const make of Object.keys(V)) {
  const models = V[make];
  const next = {};
  for (const oldModel of Object.keys(models)) {
    const model = cleanModelKey(make, oldModel);
    if (!model) { droppedModels++; bump("dropped_models"); continue; }
    const obj = models[oldModel];
    const renamed = model !== oldModel;
    if (renamed) renamedModels++;
    const rows = (obj.eng || []).map(r => cleanRow(r, renamed ? model : null));
    if (next[model]) {
      // Merge into an existing model key after renaming.
      mergedModels++;
      const target = next[model];
      const seen = new Set(target.eng.map(r => JSON.stringify(r)));
      for (const r of rows) {
        const k = JSON.stringify(r);
        if (seen.has(k)) continue;
        seen.add(k);
        target.eng.push(r);
      }
      if (obj.ys && (!target.ys || obj.ys < target.ys)) target.ys = obj.ys;
      if (obj.ye && (!target.ye || obj.ye > target.ye)) target.ye = obj.ye;
    } else {
      next[model] = { ...obj, eng: rows };
    }
  }
  out[make] = next;
}

fs.writeFileSync("vehicles.js", HEADER + "window.VEHICLE_DATA = " + JSON.stringify(out) + ";\n");
let models = 0, engines = 0;
for (const mk of Object.keys(out)) for (const md of Object.keys(out[mk])) { models++; engines += out[mk][md].eng.length; }
console.log(JSON.stringify({ makes: Object.keys(out).length, models, engines, droppedModels, renamedModels, mergedModels, fixes, bytes: fs.statSync("vehicles.js").size }, null, 1));
