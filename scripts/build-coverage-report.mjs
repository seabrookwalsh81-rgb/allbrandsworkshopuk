#!/usr/bin/env node
// Rebuild data/coverage-report.md from the data files.
import fs from "fs";
import vm from "vm";
const ctx = {window: {}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("vehicles.js", "utf8"), ctx);
const V = ctx.window.VEHICLE_DATA;
const norm = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const idx = JSON.parse(fs.readFileSync("data/specs/index.json", "utf8"));
const diag = JSON.parse(fs.readFileSync("data/oem-diagrams.json", "utf8"));
const dm = {};
for (const r of diag) dm[r.make] = (dm[r.make] || 0) + 1;
const sp = {};
for (const k in idx.makes) { const m = idx.makes[k]; sp[norm(m.make)] = (sp[norm(m.make)] || 0) + m.count; }
const extra = {};
for (const f of fs.readdirSync("data/oem-parts-extra")) { const x = JSON.parse(fs.readFileSync("data/oem-parts-extra/" + f, "utf8")); extra[x.make] = x.count; }
const base = JSON.parse(fs.readFileSync("data/oem-parts.json", "utf8"));
const baseRows = Array.isArray(base) ? base : base.rows || [];
const baseM = {};
for (const r of baseRows) baseM[r.make || r.brand] = (baseM[r.make || r.brand] || 0) + 1;
const out = [];
for (const mk in V) {
  const models = Object.keys(V[mk]);
  let eng = 0; const miss = {};
  for (const md of models) for (const e of (V[mk][md].eng || [])) {
    eng++;
    for (const [i, k] of [[4, "fuel"], [5, "cc"], [6, "hp"], [7, "nm"], [8, "trans"], [9, "drive"], [10, "z100"], [11, "ts"], [12, "fe"], [13, "wt"], [14, "len"], [15, "wid"], [16, "ht"], [17, "wb"], [18, "body"]])
      if (e[i] === "" || e[i] == null) miss[k] = (miss[k] || 0) + 1;
  }
  out.push({make: mk, models: models.length, eng, spec: sp[norm(mk)] || 0, diag: dm[mk] || 0, extra: extra[mk] || 0, base: baseM[mk] || 0, miss});
}
out.sort((a, b) => b.diag - a.diag || b.spec - a.spec || b.eng - a.eng);
const sum = k => out.reduce((n, o) => n + o[k], 0);
const fmt = n => n.toLocaleString("en-GB");
let md = "# Data coverage report\n\n";
md += "Counts from the data files: vehicles.js (models and engine rows), data/specs (extra cardata.wiki spec rows), data/oem-diagrams.json (OEM diagrams with part numbers), data/oem-parts-extra (OEM part numbers taken from diagrams) and data/oem-parts.json (base parts).\n\n";
md += `- Makes in the vehicle database: ${out.length}\n`;
md += `- Makes with extra spec rows: ${out.filter(o => o.spec > 0).length} (${fmt(sum("spec"))} rows)\n`;
md += `- Makes with OEM diagrams: ${out.filter(o => o.diag > 0).length} (${fmt(sum("diag"))} diagrams)\n`;
md += `- Makes with OEM part numbers from diagrams: ${out.filter(o => o.extra > 0).length} (${fmt(sum("extra"))} rows)\n`;
md += `- Total models: ${fmt(sum("models"))}, engine rows: ${fmt(sum("eng"))}\n\n`;
md += "Missing values count only the rows in vehicles.js. Body type is not in most cardata.wiki files, so it stays empty for many rows.\n\n";
md += "| Make | Models | Engines | Extra specs | Diagrams | Extra OEM parts | Base parts | Missing key fields |\n|---|---:|---:|---:|---:|---:|---:|---|\n";
for (const o of out) {
  const gaps = Object.entries(o.miss).filter(([k]) => k !== "body").map(([k, v]) => k + ": " + v).join(", ") || "-";
  md += `| ${o.make} | ${o.models} | ${o.eng} | ${o.spec} | ${o.diag} | ${o.extra} | ${o.base} | ${gaps} |\n`;
}
fs.writeFileSync("data/coverage-report.md", md);
console.log("wrote coverage report; diagrams", sum("diag"), "extra", sum("extra"));
