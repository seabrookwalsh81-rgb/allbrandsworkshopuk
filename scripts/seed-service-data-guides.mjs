#!/usr/bin/env node
// Add original repair guides built from facts already in service-data.js:
//   oil rows     -> engine oil capacity, grade and interval guide (one per row)
//   torque rows  -> one torque sheet per model (rows grouped by model)
//   coolant rows -> one coolant type and capacity guide per model
// It also fixes brand spelling in repair_guides (Seat -> SEAT, Citroen -> Citroën,
// Skoda -> Škoda, Mini -> MINI) and removes placeholder guide rows whose model is
// "GROUP xx", "UnknownModel", "AIM OF ..." or a Suzuki model filed under Smart.
// The guide text is original plain-English workshop text built from the data facts.
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (canonical host mgluitlhxwygauyseqeb).
// Usage: node scripts/seed-service-data-guides.mjs [--dry]
import fs from "fs";
import vm from "vm";

const U = (process.env.SUPABASE_URL || "https://mgluitlhxwygauyseqeb.supabase.co").replace(/\/+$/, "").replace(/supabase\.co$/, "supabase.co");
const CANON_U = "https://mgluitlhxwygauyseqeb.supabase.co";
const K = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").replace(/\s+/g, "");
const DRY = process.argv.includes("--dry");
const TODAY = new Date().toISOString().slice(0, 10);

const norm = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const slug = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("vehicles.js", "utf8"), ctx);
const V = ctx.window.VEHICLE_DATA;
const brandCanon = new Map(Object.keys(V).map(b => [norm(b), b]));

const ctx2 = { window: {} };
vm.createContext(ctx2);
vm.runInContext(fs.readFileSync("service-data.js", "utf8"), ctx2);
const S = ctx2.window.SERVICE_DATA;

function resolveModels(make, raw) {
  const lookup = new Map(Object.keys(V[make] || {}).map(m => [norm(m), m]));
  const out = [];
  for (const part of String(raw || "").split(/[\/,|]/).map(s => s.trim()).filter(Boolean)) {
    let hit = lookup.get(norm(part));
    if (!hit) {
      for (const [nm, orig] of lookup) {
        if (nm.length >= 3 && norm(part).length >= 3 && (nm === norm(part) || nm.startsWith(norm(part)) || norm(part).startsWith(nm))) { hit = orig; break; }
      }
    }
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}
function yearsLabel(r) {
  const a = String(r.yearFrom ?? "").trim(), b = String(r.yearTo ?? "").trim();
  if (a && b && a !== b) return `${a}–${b}`;
  if (a) return b === a ? a : `${a} on`;
  if (b) return `up to ${b}`;
  return "";
}
function clip(s, n) { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; }
function steps(list) { return list.filter(Boolean).map((instruction, i) => ({ step_number: i + 1, instruction, diagram: null })); }
const SRC_FALLBACK = `Workshop service data, checked ${TODAY}`;

// ---- existing rows ---------------------------------------------------------
async function rest(path, opts = {}) {
  const res = await fetch(CANON_U + path, {
    ...opts,
    headers: { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  if (!res.ok && res.status !== 404) throw new Error(`${opts.method || "GET"} ${path} -> HTTP ${res.status} ${(await res.text().catch(() => "")).slice(0, 160)}`);
  const text = await res.text().catch(() => "");
  try { return text ? JSON.parse(text) : null; } catch { return text; }
}
async function loadExisting() {
  const rows = [];
  let offset = 0;
  while (true) {
    const page = await rest(`/rest/v1/repair_guides?select=id,brand,model,engine,category,title&order=id.asc&limit=1000&offset=${offset}`);
    if (!Array.isArray(page) || !page.length) break;
    rows.push(...page);
    offset += page.length;
  }
  return rows;
}

const existing = await loadExisting();
const exByKey = new Map();
for (const g of existing) {
  const k = norm(g.brand) + "|" + norm(g.model);
  if (!exByKey.has(k)) exByKey.set(k, []);
  exByKey.get(k).push(g);
}
const exTitles = (make, model) => (exByKey.get(norm(make) + "|" + norm(model)) || []).map(g => String(g.title || ""));

// ---- guides -----------------------------------------------------------------
const guides = [];
const idSeen = new Map();
function addGuide(g) {
  let id = g.id.slice(0, 180);
  const n = (idSeen.get(id) || 0) + 1;
  idSeen.set(id, n);
  if (n > 1) id = `${id.slice(0, 175)}-${n}`;
  guides.push({ ...g, id });
}

// 1. Engine oil capacity and grade
const OIL_TOOLS = ["Drain pan", "Socket set", "Torque wrench", "Oil filter wrench", "Funnel", "New crush washer", "New oil filter"];
for (const r of (S.oil || [])) {
  const make = brandCanon.get(norm(r.make));
  if (!make) continue;
  const cap = String(r.capacityL || "").trim(), capNote = String(r.capacityNote || "").trim();
  const visc = String(r.viscosity || "").trim(), grade = String(r.grade || "").trim(), interval = String(r.interval || "").trim(), note = String(r.note || "").trim();
  if (!cap && !capNote && !visc && !grade && !interval) continue;
  const models = resolveModels(make, r.model);
  if (!models.length) continue;
  const yrs = yearsLabel(r);
  const eng = String(r.engine || "").trim();
  for (const model of models) {
    if (exTitles(make, model).some(t => /engine oil/i.test(t))) continue;
    const engLbl = clip([eng && eng !== "All engines" ? eng : "", r.fuel || ""].filter(Boolean).join(" · ") || "All engines", 60);
    const title = clip(`Engine oil capacity and grade — ${engLbl}${yrs ? ` (${yrs})` : ""}`, 150);
    const facts = [];
    if (eng || r.fuel) facts.push(`Engine: ${eng || "not listed"}. Fuel: ${r.fuel || "not listed"}.`);
    if (cap || capNote) facts.push(`Engine oil capacity: ${[cap ? `${cap} L` : "", capNote ? `(${capNote})` : ""].filter(Boolean).join(" ")}.`);
    if (visc || grade) facts.push(`Oil: ${[visc, grade ? `grade ${grade}` : ""].filter(Boolean).join(", ")}.`);
    if (interval) facts.push(`Change interval: ${interval}.`);
    if (note) facts.push(`Note: ${clip(note, 300)}${/[.!?]$/.test(note) ? "" : "."}`);
    const src = `${r.source || "Workshop service data"}${r.sourceUrl ? ` (${r.sourceUrl})` : ""}, checked ${r.checked || TODAY}`;
    const list = [
      `Park the ${make} ${model} on level ground. Run the engine for 2 minutes, then switch it off and let it cool.`,
      yrs ? `Model years: ${yrs}.` : null,
      ...facts,
      "Set the parking brake. Chock the rear wheels. Raise the front of the car and support it on axle stands.",
      "Put the drain pan under the sump plug. Remove the plug and let the old oil drain completely.",
      "Fit a new washer and refit the sump plug. Tighten it to the value in the torque guide for this model.",
      "Remove the old oil filter. Smear a little new oil on the seal of the new filter and fit it. Tighten it by hand only.",
      "Fill the engine with new oil. Start with about 90% of the listed capacity, then check the dipstick and top up.",
      "Run the engine for 1 minute and check for leaks. Stop the engine, wait 5 minutes and check the level again.",
      "Reset the service light if the car has one. Put the old oil in a sealed container and take it to a recycling centre.",
      `Facts from: ${src}. Check the engine code and handbook for your exact model year.`,
    ];
    addGuide({
      id: `abb-sd-oil-${slug(make)}-${slug(model)}-${slug(eng || r.fuel || "all")}-${slug(yrs || "all")}`,
      brand: make, model, engine: clip(eng || "All engines", 80), category: "Engine & Timing", title,
      tools_needed: OIL_TOOLS, torque_specs: [], steps: steps(list),
    });
  }
}

// 2. Coolant type and capacity (grouped by model)
const COOLANT_TOOLS = ["Drain pan", "Socket set", "Funnel", "New coolant", "Distilled water", "Jack", "Axle stands"];
const coolantGroups = new Map();
for (const r of (S.coolant || [])) {
  const make = brandCanon.get(norm(r.make));
  if (!make) continue;
  const models = resolveModels(make, r.model);
  for (const model of models) {
    const k = make + "|" + model;
    if (!coolantGroups.has(k)) coolantGroups.set(k, { make, model, rows: [] });
    coolantGroups.get(k).rows.push(r);
  }
}
for (const { make, model, rows } of coolantGroups.values()) {
  if (exTitles(make, model).some(t => /coolant/i.test(t))) continue;
  const items = [], seen = new Set(), srcs = new Set();
  for (const r of rows) {
    const eng = String(r.engine || "").trim();
    if (/^noengine$/i.test(eng)) continue;
    let spec = String(r.spec || "").trim();
    const cap = String(r.capacityL || "").trim();
    const note = String(r.note || "").trim();
    if (/^(above|below|avoid|recommendation|when|selective|do not|use only|never)\b/i.test(spec)) { continue; }
    if (!spec && !cap && !note) continue;
    const engLbl = eng && !/^all engines?$/i.test(eng) ? clip(eng, 46) : "";
    const line = `${engLbl ? engLbl + ": " : ""}${[spec, cap ? `${cap} L` : ""].filter(Boolean).join(" · ")}${note ? ` — ${clip(note, 120)}` : ""}`.trim();
    if (!line || line.endsWith(":") || seen.has(line.toLowerCase())) continue;
    seen.add(line.toLowerCase());
    items.push(line);
    if (r.source) srcs.add(`${r.source}${r.sourceUrl ? ` (${r.sourceUrl})` : ""}`);
  }
  if (!items.length) continue;
  const shown = items.slice(0, 24);
  const list = [
    `Park the ${make} ${model} on level ground. Let the engine cool completely before you open the cooling system.`,
    "Never open the coolant cap while the engine is hot. Hot coolant can burn you.",
    ...shown.map(it => `Coolant data: ${it}.`),
    "Drain the old coolant into a clean container. Flush the system with water if the coolant is dirty or old.",
    "Close the drain plug. Fill the system with the listed coolant. Mix it with water only when the maker says so.",
    "Open the heater to full hot. Start the engine and let it idle with the cap off. Add coolant as the level drops.",
    "Squeeze the radiator hoses to push out air. Close the cap when the level stays steady and the top hose is warm.",
    "Run the engine to normal temperature. Check the level again when the engine is cold. Look for leaks.",
    "Dispose of old coolant at a recycling centre. Do not pour it down a drain.",
    `Facts from: ${[...srcs].slice(0, 3).join("; ") || SRC_FALLBACK}${shown.length < items.length ? `. This guide lists ${shown.length} of ${items.length} entries.` : ""}. Check the engine code and handbook for your exact model year.`,
  ];
  addGuide({
    id: `abb-sd-coolant-${slug(make)}-${slug(model)}`,
    brand: make, model, engine: "All engines", category: "Cooling & HVAC", title: "Coolant type and capacity",
    tools_needed: COOLANT_TOOLS, torque_specs: [], steps: steps(list),
  });
}

// 3. Torque sheets (grouped by model)
const torqueGroups = new Map();
for (const r of (S.torque || [])) {
  const make = brandCanon.get(norm(r.make));
  if (!make) continue;
  const models = resolveModels(make, r.model);
  for (const model of models) {
    const k = make + "|" + model;
    if (!torqueGroups.has(k)) torqueGroups.set(k, { make, model, rows: [] });
    torqueGroups.get(k).rows.push(r);
  }
}
for (const { make, model, rows } of torqueGroups.values()) {
  const titles = exTitles(make, model);
  const covered = new Set();
  for (const t of titles) {
    const m = String(t).match(/^(.+?)\s+torque$/i);
    if (m) covered.add(norm(m[1]));
  }
  const lines = [], seen = new Set(), srcs = new Set();
  for (const r of rows) {
    const comp = String(r.component || "").trim();
    const nm = String(r.nm || "").trim();
    if (!comp || !nm) continue;
    if (covered.has(norm(comp))) continue;
    const lb = String(r.lbft || "").trim();
    const eng = /^all engines?$/i.test(String(r.engine || "")) ? "" : String(r.engine || "").trim();
    const note = String(r.note || "").trim();
    const line = `${comp}: ${nm} Nm${lb ? ` (${lb} lb-ft)` : ""}${eng ? ` — ${clip(eng, 50)}` : ""}${note ? ` (${clip(note, 100)})` : ""}`;
    if (seen.has(line.toLowerCase())) continue;
    seen.add(line.toLowerCase());
    lines.push(line);
    if (r.source) srcs.add(`${r.source}${r.sourceUrl ? ` (${r.sourceUrl})` : ""}`);
  }
  if (!lines.length) continue;
  const shown = lines.slice(0, 40);
  const list = [
    `Park the ${make} ${model} on level ground and set the parking brake.`,
    "Clean the threads of each fastener and check for damage. Use new stretch bolts where the maker lists them as one-use parts.",
    "Tighten fasteners in the listed order. Use a calibrated torque wrench. Apply values in stages where the maker gives a sequence.",
    ...shown.map(l => `Torque: ${l}.`),
    "Check the torque again after the first drive. Re-tighten any fastener that is not at the listed value.",
    `Facts from: ${[...srcs].slice(0, 2).join("; ") || SRC_FALLBACK}${shown.length < lines.length ? `. This guide lists ${shown.length} of ${lines.length} values.` : ""}. Check the engine code and handbook for your exact model year.`,
  ];
  addGuide({
    id: `abb-sd-torque-${slug(make)}-${slug(model)}`,
    brand: make, model, engine: "All engines", category: "Adjustment Data & Torques", title: `Torque specs — ${model}`,
    tools_needed: ["Torque wrench", "Socket set", "Thread cleaner"], torque_specs: shown, steps: steps(list),
  });
}

// ---- cleanup lists ----------------------------------------------------------
const brandFix = [];
const junkIds = [];
for (const g of existing) {
  const canon = brandCanon.get(norm(g.brand));
  if (canon && canon !== g.brand) brandFix.push({ id: g.id, brand: canon, from: g.brand });
  const model = String(g.model || ""), title = String(g.title || "");
  if (/^(GROUP\b|AIM OF\b|WIRING\b)/i.test(model) || /^GROUP\b/i.test(title) || /^UnknownModel$/i.test(model.trim()) ||
      (/^smart$/i.test(g.brand) && /suzuki/i.test(model))) junkIds.push(g.id);
}

console.log(JSON.stringify({
  existing: existing.length,
  newGuides: guides.length,
  byTopic: {
    oil: guides.filter(g => g.id.startsWith("abb-sd-oil-")).length,
    coolant: guides.filter(g => g.id.startsWith("abb-sd-coolant-")).length,
    torque: guides.filter(g => g.id.startsWith("abb-sd-torque-")).length,
  },
  makesWithNew: new Set(guides.map(g => g.brand)).size,
  brandFix: brandFix.length,
  junkIds: junkIds.length,
}));
if (DRY) {
  const perMake = {};
  for (const g of guides) perMake[g.brand] = (perMake[g.brand] || 0) + 1;
  console.log("new per make:", Object.entries(perMake).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m}:${n}`).join(", "));
  console.log("brand fixes:", [...new Set(brandFix.map(b => `${b.from}->${b.brand}`))].join(", "));
  console.log("sample oil:", JSON.stringify(guides.find(g => g.id.startsWith("abb-sd-oil-")), null, 1).slice(0, 1800));
  console.log("sample torque:", JSON.stringify(guides.find(g => g.id.startsWith("abb-sd-torque-")), null, 1).slice(0, 1500));
  console.log("sample coolant:", JSON.stringify(guides.find(g => g.id.startsWith("abb-sd-coolant-")), null, 1).slice(0, 1500));
  process.exit(0);
}
if (!K) { console.error("SUPABASE_SERVICE_ROLE_KEY is required."); process.exit(1); }

// 1. brand spellings
let fixed = 0;
for (const b of brandFix) {
  const r = await rest(`/rest/v1/repair_guides?id=eq.${encodeURIComponent(b.id)}`, { method: "PATCH", body: JSON.stringify({ brand: b.brand }), headers: { Prefer: "return=minimal" } });
  if (r !== undefined) fixed++;
}
console.log("brand rows fixed:", fixed);

// 2. junk rows
let removed = 0;
for (let i = 0; i < junkIds.length; i += 40) {
  const batch = junkIds.slice(i, i + 40);
  await rest(`/rest/v1/repair_guides?id=in.(${batch.map(encodeURIComponent).join(",")})`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
  removed += batch.length;
}
console.log("junk rows removed:", removed);

// 3. new guides
let ok = 0, failed = 0;
for (let i = 0; i < guides.length; i += 40) {
  const batch = guides.slice(i, i + 40);
  try {
    await rest("/rest/v1/repair_guides?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(batch) });
    ok += batch.length;
  } catch (err) {
    failed += batch.length;
    console.error("batch failed:", err?.message || err);
  }
}
console.log(JSON.stringify({ ok, failed }));
if (failed) process.exit(1);
