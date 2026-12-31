#!/usr/bin/env node
// Imports the external datasets into Supabase (tables created by
// supabase/migrations/20261231096000_vehicle_datasets.sql).
//
// Usage:
//   SUPABASE_URL=https://xxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
//     node scripts/import-vehicle-datasets.mjs
//
// Environment:
//   REPOS_DIR     folder with cloned repos (default /tmp/repos)
//                 car-api, dtc-database, OBDex
//   IMPORT_ONLY   optional comma list: parts,generations,schedules,obd (default all)
//   DRY_RUN=1     validate the build without calling Supabase
//
// The site also serves bundled copies of these datasets from ./data, built by
// scripts/build-external-data.mjs, so the Vehicle Detail page works before this
// import runs.

import fs from "node:fs";
import path from "node:path";
import {
  buildGenerations,
  buildParts,
  buildObd,
  buildSchedules,
  COMMON_OBD_CODES,
  loadDtcRows,
  loadObdex,
} from "./lib/external-data.mjs";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const REPOS = process.env.REPOS_DIR || "/tmp/repos";
const ONLY = new Set(String(process.env.IMPORT_ONLY || "parts,generations,schedules,obd").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
const DRY_RUN = ["1", "true", "yes"].includes(String(process.env.DRY_RUN || "").toLowerCase());

if (!DRY_RUN && (!SUPABASE_URL || !SERVICE_KEY)) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (or set DRY_RUN=1 to validate row counts only).");
  process.exit(1);
}

async function upsert(table, rows, onConflict, batch = 300) {
  if (DRY_RUN) {
    console.log(`  [dry run] ${table}: ${rows.length} row(s), on_conflict=${onConflict}, sample=${JSON.stringify(rows[0]).slice(0, 180)}`);
    return;
  }
  for (let i = 0; i < rows.length; i += batch) {
    const chunk = rows.slice(i, i + batch);
    const url = `${SUPABASE_URL}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`${table} rows ${i + 1}-${i + chunk.length} failed (HTTP ${res.status}): ${text.slice(0, 400)}`);
    }
    console.log(`  ${table}: ${Math.min(i + batch, rows.length)}/${rows.length}`);
  }
}

function importParts(carApiDir) {
  const raw = JSON.parse(fs.readFileSync(path.join(carApiDir, "car-parts.json"), "utf8"));
  const parts = buildParts(raw);
  const rows = [];
  const seen = new Set();
  let order = 0;
  const add = (row) => { if (seen.has(row.id)) return; seen.add(row.id); rows.push(row); };
  for (const c of parts.data.categories) {
    add({ id: c.id, parent_id: null, name: c.name, kind: "category", slug: c.id, source: "lifeofcapo/car-api", sort_order: order++, make_norm: null });
    for (const s of c.subcategories) {
      const subId = `${c.id}/${s.id}`;
      add({ id: subId, parent_id: c.id, name: s.name, kind: "subcategory", slug: s.id, source: "lifeofcapo/car-api", sort_order: order++, make_norm: null });
      for (const p of s.parts) {
        add({ id: `part:${p.slug}`, parent_id: subId, name: p.name, kind: "part", slug: p.slug, source: "lifeofcapo/car-api", sort_order: order++, make_norm: null });
      }
    }
  }
  return rows;
}

function importGenerations(carApiDir) {
  const raw = JSON.parse(fs.readFileSync(path.join(carApiDir, "car-brands.json"), "utf8"));
  const gens = buildGenerations(raw);
  const rows = [];
  const seen = new Set();
  for (const [makeNorm, brand] of Object.entries(gens.data.brands)) {
    for (const [modelNorm, model] of Object.entries(brand.models)) {
      for (const g of model.gens) {
        const key = `${makeNorm}|${modelNorm}|${g[0]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({
          make: brand.name, model: model.name, make_norm: makeNorm, model_norm: modelNorm,
          generation: g[0], year_from: g[1], year_to: g[2], source: "lifeofcapo/car-api",
        });
      }
    }
  }
  return rows;
}

function importSchedules() {
  const sched = buildSchedules();
  return sched.data.items.map((it) => ({
    id: `global:${it.service_key}`,
    service_key: it.service_key,
    name: it.name,
    category: it.category,
    description: it.description,
    interval_miles: it.interval_miles,
    interval_months: it.interval_months,
    fluid_spec: it.fluid_spec,
    quantity: it.quantity,
    labor_hours: it.labor_hours,
    oil_filter_part_number: it.oil_filter_part_number,
    applies_fuel: it.applies_fuel,
    make: null, model: null, make_norm: null, model_norm: null,
    source: it.source,
    note: it.note,
    sort_order: it.sort_order,
  }));
}

function importObd() {
  const dtcRows = loadDtcRows(path.join(REPOS, "dtc-database"));
  const obdexMap = loadObdex(path.join(REPOS, "OBDex"));
  const obd = buildObd(dtcRows, obdexMap, COMMON_OBD_CODES);
  const seen = new Set();
  return obd.dbRows.filter((r) => {
    const key = `${r.code}|${r.manufacturer}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((r) => ({
    code: r.code,
    manufacturer: r.manufacturer,
    manufacturer_key: r.manufacturer_key,
    brand_norm: r.brand_norm,
    is_generic: r.is_generic,
    type: r.type,
    category: r.category,
    title: r.title,
    description: r.description,
    symptoms: r.symptoms,
    causes: r.causes,
    repair: r.repair,
    flags: r.flags,
    related_codes: r.related_codes,
    enriched: r.enriched,
    sources: r.sources,
    reviewed: r.reviewed || null,
    source: r.source,
  }));
}

async function main() {
  if (ONLY.has("parts")) {
    console.log("Importing part_categories…");
    const rows = importParts(path.join(REPOS, "car-api"));
    await upsert("part_categories", rows, "id");
  }
  if (ONLY.has("generations")) {
    console.log("Importing vehicle_generations…");
    const rows = importGenerations(path.join(REPOS, "car-api"));
    await upsert("vehicle_generations", rows, "make_norm,model_norm,generation");
  }
  if (ONLY.has("schedules")) {
    console.log("Importing service_schedules…");
    await upsert("service_schedules", importSchedules(), "id");
  }
  if (ONLY.has("obd")) {
    console.log("Importing obd_codes (this can take a minute)…");
    const rows = importObd();
    await upsert("obd_codes", rows, "code,manufacturer", 200);
  }
  console.log("Import complete.");
}

main().catch((err) => {
  console.error("Import failed:", err.message || err);
  process.exit(1);
});
