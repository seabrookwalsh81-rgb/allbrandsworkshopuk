#!/usr/bin/env node
// Add more repair guides to public.repair_guides from open data already in data/:
//  - AutoTools public API torque specs (autotools.brightcoding.dev)
//  - AutoTools public API oil specs (autotools.brightcoding.dev)
//  - Servlog maintenance schedules (servlog.app, CC BY 4.0)
// The guide text is short original workshop notes built from the data facts.
// Needs SUPABASE_SERVICE_ROLE_KEY.
// Usage: node scripts/seed-more-repair-guides.mjs [--dry]
import fs from "fs";
import vm from "vm";

const U = "https://mgluitlhxwygauyseqeb.supabase.co";
const K = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").replace(/\s+/g, "");
const DRY = process.argv.includes("--dry");
const CHECKED = "2027-01-01";

const slug = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const norm = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync("vehicles.js", "utf8"), ctx);
const V = ctx.window.VEHICLE_DATA;
const brandCanon = new Map(Object.keys(V).map(b => [norm(b), b]));

function resolveModels(brandRaw, modelRaw) {
  const mkey = brandCanon.get(norm(brandRaw));
  if (!mkey) return [];
  const models = new Set(Object.keys(V[mkey]).map(m => [norm(m), m]));
  const lookup = new Map(Object.keys(V[mkey]).map(m => [norm(m), m]));
  const out = [];
  for (const part of String(modelRaw || "").split("/").map(s => s.trim()).filter(Boolean)) {
    let hit = lookup.get(norm(part));
    if (!hit) {
      // allow "3 Series" style partial names and drop engine-code text
      for (const [nm, orig] of lookup) {
        if (nm.length >= 3 && (nm === norm(part) || (norm(part).length >= 3 && (nm.startsWith(norm(part)) || norm(part).startsWith(nm))))) { hit = orig; break; }
      }
    }
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return { make: mkey, models: out };
}

const guides = [];
const seenIds = new Set();
function addGuide(g) {
  if (seenIds.has(g.id)) return;
  seenIds.add(g.id);
  guides.push(g);
}

// 1. Torque specs
const CAT_BY_COMP = {
  wheel: "Suspension & Steering", "oil-drain": "Engine & Timing", "spark-plug": "Engine & Timing",
  "cylinder-head": "Engine & Timing", caliper: "Brakes", "wheel-bearing": "Suspension & Steering",
  flywheel: "Engine & Timing", suspension: "Suspension & Steering", injector: "Engine & Timing",
};
const TOOLS_BY_COMP = {
  wheel: ["Socket set", "Torque wrench", "Jack", "Axle stands", "Wheel chock"],
  "oil-drain": ["Drain pan", "Socket set", "Torque wrench", "New crush washer"],
  "spark-plug": ["Spark plug socket", "Ratchet and extension", "Torque wrench", "Compressed air or brush"],
  "cylinder-head": ["Socket set", "Torque wrench", "Angle gauge", "New head bolts if stretch type"],
  caliper: ["Socket set", "Torque wrench", "Brake cleaner", "Jack", "Axle stands"],
  "wheel-bearing": ["Socket set", "Torque wrench", "Jack", "Axle stands", "New hub nut"],
  flywheel: ["Socket set", "Torque wrench", "Flywheel lock tool", "Angle gauge"],
  suspension: ["Socket set", "Torque wrench", "Jack", "Axle stands", "Ball joint splitter"],
  injector: ["Socket set", "Torque wrench", "Engine cleaner", "Compressed air"],
};
const torque = JSON.parse(fs.readFileSync("data/torque-specs.json", "utf8"));
for (const s of (torque.specs || [])) {
  const { make, models } = resolveModels(s.brand, s.model);
  if (!make || !models.length) continue;
  const nm = String(s.torque_nm ?? "").trim(), lb = String(s.torque_lbft ?? "").trim();
  if (!nm) continue;
  const label = s.component_label || s.component || "Fastener";
  const val = `${label}: ${nm} Nm${lb ? ` (${lb} lb-ft)` : ""}`;
  for (const model of models) {
    const id = `abb-torque-${slug(make)}-${slug(model)}-${s.id}`;
    const steps = [
      `Park the ${make} ${model} on level ground. Set the parking brake and chock the wheels.`,
      `Find the ${label.toLowerCase()} in the table below. Clean the threads and check that the fastener is in good condition.`,
      s.note ? `Note from the source data: ${s.note}` : "Use new bolts or nuts where the maker lists them as one-use parts.",
      `Tighten the ${label.toLowerCase()} in stages to ${nm} Nm${lb ? ` (${lb} lb-ft)` : ""} with a calibrated torque wrench.${s.engine ? ` This value is listed for the ${s.engine} engine.` : ""}`,
      "Check the torque again after the first drive. Re-check any nut or bolt that is not at the listed value.",
      `Source: AutoTools public API torque specs (autotools.brightcoding.dev), checked ${CHECKED}. Check the engine code and manual for your exact model year.`,
    ];
    addGuide({
      id, brand: make, model, engine: s.engine || "All engines", category: CAT_BY_COMP[s.component] || "Repair",
      title: `${label} torque`, tools_needed: TOOLS_BY_COMP[s.component] || ["Socket set", "Torque wrench"],
      torque_specs: [val], steps: steps.map((instruction, i) => ({ step_number: i + 1, instruction, diagram: null })),
    });
  }
}

// 2. Oil specs
const OIL_TOOLS = ["Drain pan", "Socket set", "Torque wrench", "Oil filter wrench", "Funnel", "New crush washer", "New oil filter"];
const oil = JSON.parse(fs.readFileSync("data/oil-specs.json", "utf8"));
for (const o of (oil.items || [])) {
  const { make, models } = resolveModels(o.brand, o.model);
  if (!make || !models.length) continue;
  for (const model of models) {
    const id = `abb-oil-${slug(make)}-${slug(model)}-${o.id}`;
    const km = Number(o.interval_km) || null;
    const miles = km ? Math.round(km * 0.621371 / 500) * 500 : null;
    const steps = [
      `Park the ${make} ${model} on level ground. Run the engine for 2 minutes, then switch it off and let it cool.`,
      "Set the parking brake. Chock the rear wheels. Raise the front and support it on axle stands.",
      "Put the drain pan under the sump. Remove the oil drain plug and let the oil drain fully.",
      "Fit a new crush washer and refit the plug. Tighten it to the torque value in the workshop manual for your engine code.",
      `Use engine oil of grade ${o.viscosity || "as listed in the handbook"}${o.note ? ` (${o.note})` : ""}. Fill with about ${o.oil_qty_l || "the listed"} litres, then check the dipstick.`,
      `Fit a new oil filter: ${o.oil_filter || "match the filter maker's listing for your engine code"}. Tighten it as the filter maker says.`,
      `Run the engine for 1 minute. Stop it, wait 5 minutes, then check the oil level and add oil if needed.${miles ? ` The source data lists a service interval of ${km} km (about ${miles.toLocaleString("en-GB")} miles).` : ""}`,
      "Check for leaks at the drain plug and filter. Reset the service light.",
      `Source: AutoTools public API oil specs (autotools.brightcoding.dev), checked ${CHECKED}. Check the handbook for your engine code and model year.`,
    ];
    addGuide({
      id, brand: make, model, engine: o.engine || "All engines", category: "Engine & Timing",
      title: `Engine oil and filter change${o.engine ? ` (${o.engine})` : ""}`, tools_needed: OIL_TOOLS,
      torque_specs: [],
      steps: steps.map((instruction, i) => ({ step_number: i + 1, instruction, diagram: null })),
    });
  }
}

// 3. Maintenance schedules (Servlog, CC BY 4.0)
const NICE = {
  oil_change: "Engine oil and filter", tire_rotation: "Tyre rotation", brake_fluid: "Brake fluid",
  engine_air_filter: "Engine air filter", cabin_air_filter: "Cabin air filter", transmission_fluid: "Transmission fluid",
  coolant: "Coolant", spark_plugs: "Spark plugs", timing_belt: "Timing belt", battery: "Battery check",
  wiper_blades: "Wiper blades", differential_fluid: "Differential fluid", transfer_case_fluid: "Transfer case fluid",
  power_steering_fluid: "Power steering fluid", fuel_filter: "Fuel filter", serpentine_belt: "Drive belt",
};
const maint = JSON.parse(fs.readFileSync("data/maintenance-schedules.json", "utf8"));
for (const m of (maint.models || [])) {
  const { make, models } = resolveModels(m.make, m.model);
  if (!make || !models.length) continue;
  const intervals = m.intervals || {};
  const keys = Object.keys(intervals).filter(k => intervals[k]);
  if (!keys.length) continue;
  for (const model of models) {
    const id = `abb-schedule-${slug(make)}-${slug(model)}-${slug(m.years || "all")}`.slice(0, 180);
    const steps = [];
    steps.push(`Model years: ${m.years || "see handbook"}.${m.engine_note ? ` Engine note: ${m.engine_note}` : ""}`);
    for (const k of keys) steps.push(`${NICE[k] || k.replace(/_/g, " ")}: ${intervals[k]}`);
    if (m.model_specific_note) steps.push(`Model note: ${m.model_specific_note}`);
    steps.push("These are typical intervals from the open schedule data. Short trips, towing and dusty roads make the severe schedule apply. Follow the service book and service display for your vehicle.");
    steps.push(`Source: Servlog open Car Maintenance Schedules dataset (servlog.app, CC BY 4.0), checked ${CHECKED}.`);
    addGuide({
      id, brand: make, model, engine: m.engine_note ? String(m.engine_note).split(";")[0].slice(0, 80) : "All engines",
      category: "Service & Filters", title: `Service schedule and intervals (${m.years || "all years"})`,
      tools_needed: [], torque_specs: [], steps: steps.map((instruction, i) => ({ step_number: i + 1, instruction, diagram: null })),
    });
  }
}

console.log(JSON.stringify({ guides: guides.length, torque: torque.specs?.length, oil: oil.items?.length, schedules: maint.models?.length }));
if (DRY) { console.log(guides.slice(0, 3).map(g => [g.id, g.brand, g.model, g.category, g.title])); process.exit(0); }
if (!K) { console.error("SUPABASE_SERVICE_ROLE_KEY is required."); process.exit(1); }
const H = { apikey: K, Authorization: "Bearer " + K, "Content-Type": "application/json" };
let ok = 0, failed = 0;
for (let i = 0; i < guides.length; i += 50) {
  const batch = guides.slice(i, i + 50);
  const res = await fetch(`${U}/rest/v1/repair_guides?on_conflict=id`, {
    method: "POST", headers: { ...H, Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(batch),
  });
  if (res.ok) { ok += batch.length; }
  else { failed += batch.length; console.error("batch failed", res.status, (await res.text()).slice(0, 200)); }
}
console.log(JSON.stringify({ ok, failed }));
if (failed) process.exit(1);
