#!/usr/bin/env node
// Export repair data from the public repo github.com/iprotsiuk/garage (CC BY-SA 4.0)
// into data/garage-repair.json.
// Usage: git clone --depth 1 https://github.com/iprotsiuk/garage /tmp/garage
//        printf '{"type":"module"}\n' > /tmp/garage/package.json
//        node scripts/garage-export.mjs [/tmp/garage]
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const SRC = process.argv[2] || "/tmp/garage";
const OUT = process.argv.find(a => a.endsWith(".json")) || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "garage-repair.json");
const MERGE = process.argv.includes("--merge");
const base = path.join(SRC, "cars") + "/";
const list = (await import("file://" + base + "index.js")).default;

const meta = {
  "mx5-mazdaspeed-2005": { make: "Mazda", model: "MX-5" },
  "chevrolet-silverado-1500-2013": { make: "Chevrolet", model: "Silverado 1500" },
  "volvo-xc70-2004": { make: "Volvo", model: "XC70" },
  "gmc-sonoma-1995-ext": { make: "GMC", model: "Sonoma" },
  "ram-1500-2023": { make: "Ram", model: "1500" },
  "jeep-wrangler-unlimited-2014": { make: "Jeep", model: "Wrangler" },
  "mazda-mx5-nc-2006": { make: "Mazda", model: "MX-5" },
  "gmc-sonoma-1995-reg": { make: "GMC", model: "Sonoma" },
  "toyota-yaris-2015": { make: "Toyota", model: "Yaris" },
};
const txt = v => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
async function imp(p) { try { return (await import(p)).default || {}; } catch { return {}; } }
const out = [];
for (const c of list) {
  const m = meta[c.id] || {};
  const year = Number((c.name.match(/\b(19|20)\d{2}\b/) || [])[0]) || 0;
  const dir = c.at.replace(/^cars\//, "");
  const d = base + dir + "data/";
  const jobs = await imp(d + "jobs.js");
  const procs = await imp(d + "procedures.js");
  const partsRaw = await imp(d + "parts.js");
  const toolsRaw = await imp(d + "tools.js");
  const safetyRaw = await imp(d + "safety.js");
  const tools = Object.fromEntries(Object.entries(toolsRaw).map(([k, v]) => [k, txt((v && v.name) || k)]));
  const parts = {};
  for (const [k, p] of Object.entries(partsRaw)) {
    if (!p || typeof p !== "object") continue;
    parts[k] = { name: txt(p.name || k), does: txt(p.does || ""), specs: Array.isArray(p.specs) ? p.specs.map(s => Array.isArray(s) ? s.map(txt).filter(Boolean) : txt(s)).filter(Boolean) : [] };
    if (p.number) parts[k].number = txt(p.number);
  }
  const outJobs = [];
  const partIdsUsed = new Set();
  for (const [jid, j] of Object.entries(jobs)) {
    if (!j || typeof j !== "object") continue;
    const usedTools = new Set();
    const listProcs = [];
    for (const pid of (Array.isArray(j.procedures) ? j.procedures : [])) {
      const p = procs[pid];
      if (!p) continue;
      const steps = [];
      for (const s of (Array.isArray(p.steps) ? p.steps : [])) {
        if (!s || typeof s !== "object") continue;
        const step = {};
        if (s.do) step.do = txt(s.do);
        if (s.part) { step.part = parts[s.part]?.name || txt(s.part); partIdsUsed.add(s.part); }
        if (Array.isArray(s.tools) && s.tools.length) {
          const tn = s.tools.map(t => tools[t] || txt(t)).filter(Boolean);
          tn.forEach(t => usedTools.add(t));
          if (tn.length) step.tools = tn;
        }
        if (Array.isArray(s.specs) && s.specs.length) {
          const sp = s.specs.map(r => Array.isArray(r) ? r.map(txt).filter(Boolean) : txt(r)).filter(x => x && (Array.isArray(x) ? x.length : x));
          if (sp.length) step.specs = sp;
        }
        if (Array.isArray(s.stuck) && s.stuck.length) step.stuck = s.stuck.map(txt).filter(Boolean);
        if (s.note) step.note = txt(s.note);
        if (step.do || step.part || step.specs || step.note) steps.push(step);
      }
      const safe = (Array.isArray(p.safety) ? p.safety : []).map(k => txt(safetyRaw[k] || k)).filter(Boolean);
      listProcs.push({ id: pid, name: txt(p.name || pid), safety: safe, steps });
    }
    for (const pid of [j.part, ...(Array.isArray(j.parts) ? j.parts : [])]) if (pid) partIdsUsed.add(pid);
    outJobs.push({
      id: jid,
      name: txt(j.name || jid),
      area: txt(j.area || ""),
      parts: [j.part, ...(Array.isArray(j.parts) ? j.parts : [])].map(pid => parts[pid]?.name || txt(pid)).filter(Boolean),
      tools: [...usedTools].sort(),
      procedures: listProcs,
    });
  }
  const mdir = base + dir + "model/";
  const modelFiles = fs.existsSync(mdir) ? fs.readdirSync(mdir).filter(f => f.endsWith(".glb.txt")).filter(f => { const raw = fs.readFileSync(mdir + f, "utf8").trim(); return raw && !raw.startsWith("version https://git-lfs") && raw.length > 200; }).map(f => f.replace(/\.glb\.txt$/, "")) : [];
  out.push({
    id: c.id, make: m.make || "", model: m.model || "", year, name: c.name,
    credit: (c.by || []).join(", "),
    jobs: outJobs,
    parts: Object.fromEntries(Object.entries(parts).filter(([k]) => partIdsUsed.has(k))),
    proceduresCount: Object.keys(procs).length,
    modelFiles,
  });
  console.error(c.id, "jobs", outJobs.length, "parts kept", partIdsUsed.size, "of", Object.keys(parts).length, "models", modelFiles.join(","));
}
let final = out;
if (MERGE && fs.existsSync(OUT)) {
  const prev = JSON.parse(fs.readFileSync(OUT, "utf8"));
  const byId = new Map((Array.isArray(prev) ? prev : []).map(c => [c.id, c]));
  for (const c of out) byId.set(c.id, c);
  final = [...byId.values()];
}
fs.writeFileSync(OUT, JSON.stringify(final));
console.error("wrote", OUT, fs.statSync(OUT).size, "bytes");
