#!/usr/bin/env node
// Background seeder: pre-fetches and caches core charm.li repair sections and
// wiring diagram pages for popular UK-compatible models (1982-2013 coverage).
//
// Calls the deployed Supabase edge function "charm-guide" for each vehicle, so
// the same polite scraping, image caching and DB caching logic is used.
//
// Usage:
//   SUPABASE_URL=https://xxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
//     node scripts/seed-charm-guides.mjs
//
// Env options:
//   SEED_YEAR_START=2000 SEED_YEAR_END=2013
//   SEED_MODELS="Ford:Focus,Ford:Fiesta,Volkswagen:Golf,BMW:3 Series,Honda:Civic,Toyota:Yaris"
//   SEED_MAX_VEHICLES=0            (0 = all)
//   SEED_SECTIONS_PER_VEHICLE=2    (extra leaf pages per vehicle)
//   SEED_DELAY_MS=400              (pause between calls; the function also rate-limits charm.li)
//   SEED_DRY_RUN=1                 (print the plan only)
//   SEED_FORCE=1                   (bypass the cache and re-fetch)

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const DEFAULT_MODELS = [
  "Ford:Focus",
  "Ford:Fiesta",
  "Volkswagen:Golf",
  "BMW:3 Series",
  "Honda:Civic",
  "Toyota:Yaris",
];

const YEAR_START = Number(process.env.SEED_YEAR_START || 2000);
const YEAR_END = Number(process.env.SEED_YEAR_END || 2013);
const MODELS = (process.env.SEED_MODELS || DEFAULT_MODELS.join(","))
  .split(",").map((s) => s.trim()).filter(Boolean)
  .map((s) => {
    const i = s.indexOf(":");
    return i > 0 ? { make: s.slice(0, i).trim(), model: s.slice(i + 1).trim() } : null;
  }).filter(Boolean);
const MAX_VEHICLES = Number(process.env.SEED_MAX_VEHICLES || 0);
const SECTIONS_PER_VEHICLE = Number(process.env.SEED_SECTIONS_PER_VEHICLE || 2);
const DELAY_MS = Number(process.env.SEED_DELAY_MS || 400);
const DRY_RUN = ["1", "true", "yes"].includes(String(process.env.SEED_DRY_RUN || "").toLowerCase());
const FORCE = ["1", "true", "yes"].includes(String(process.env.SEED_FORCE || "").toLowerCase());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callGuide(make, model, year, path = "") {
  const params = new URLSearchParams({ make, model, year: String(year) });
  if (path) params.set("path", path);
  if (FORCE) params.set("force", "1");
  const url = `${SUPABASE_URL}/functions/v1/charm-guide?${params.toString()}`;
  const headers = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers });
      const data = await res.json().catch(() => ({}));
      if (res.status >= 500 && res.status !== 503 && attempt < 2) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      return { status: res.status, data };
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
      if (attempt < 2) await sleep(1500 * (attempt + 1));
    }
  }
  return { status: 0, data: { ok: false, error: lastErr || "network error" } };
}

function pickLeafSections(sections, limit) {
  if (!Array.isArray(sections) || limit <= 0) return [];
  const pages = sections.filter((s) => s && s.kind !== "folder" && s.path);
  const diagrams = pages.filter((s) => /Diagrams/i.test(s.path));
  const core = pages.filter((s) => !/Diagrams/i.test(s.path) &&
    /(Maintenance|Engine, Cooling and Exhaust|Brakes and Traction Control|Powertrain Management)/i.test(s.path));
  const out = [];
  const seen = new Set();
  const add = (s) => { if (s && !seen.has(s.path)) { seen.add(s.path); out.push(s); } };
  const half = Math.ceil(limit / 2);
  diagrams.slice(0, half).forEach(add);
  core.slice(0, limit - out.length).forEach(add);
  pages.forEach((s) => { if (out.length < limit) add(s); });
  return out.slice(0, limit);
}

async function main() {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
    process.exit(1);
  }
  if (!MODELS.length) {
    console.error("SEED_MODELS is empty or malformed (use Make:Model,Make:Model).");
    process.exit(1);
  }
  const vehicles = [];
  for (let year = YEAR_START; year <= YEAR_END; year++) {
    for (const { make, model } of MODELS) {
      vehicles.push({ make, model, year });
      if (MAX_VEHICLES > 0 && vehicles.length >= MAX_VEHICLES) break;
    }
    if (MAX_VEHICLES > 0 && vehicles.length >= MAX_VEHICLES) break;
  }

  console.log(`Seed plan: ${vehicles.length} vehicle(s), ${MODELS.length} model(s), years ${YEAR_START}-${YEAR_END}`);
  console.log(`Calls per vehicle: root + Repair and Diagnosis + Parts and Labor + up to ${SECTIONS_PER_VEHICLE} leaf page(s)`);
  if (DRY_RUN) {
    for (const v of vehicles) console.log(`  DRY RUN ${v.year} ${v.make} ${v.model}`);
    console.log("Dry run complete - nothing fetched.");
    return;
  }

  const summary = { vehicles: 0, cached: 0, fetched: 0, fallback: 0, pages: 0, images: 0, errors: 0, failures: [] };
  const bumpPages = (data) => {
    if (data && data.ok) {
      summary.pages += 1;
      if (Array.isArray(data.images)) summary.images += data.images.length;
    }
  };

  for (const v of vehicles) {
    summary.vehicles += 1;
    const label = `${v.year} ${v.make} ${v.model}`;

    // 1. Model root page (lists Repair and Diagnosis + Parts and Labor)
    const root = await callGuide(v.make, v.model, v.year);
    if (!root.data || root.data.ok === false) {
      summary.errors += 1;
      summary.failures.push(`${label}: ${root.data?.error || root.data?.message || "HTTP " + root.status}`);
      console.log(`FAIL  ${label} - ${root.data?.error || root.data?.message || "HTTP " + root.status}`);
      await sleep(DELAY_MS);
      continue;
    }
    bumpPages(root.data);
    if (root.data.available === false) {
      summary.fallback += 1;
      console.log(`FALLBACK ${label} (${root.data.reason || "charm.li not available"})`);
      await sleep(DELAY_MS);
      continue;
    }
    if (root.data.cached) summary.cached += 1; else summary.fetched += 1;

    // 2. Core index directories
    const corePaths = ["Repair and Diagnosis/", "Parts and Labor/"];
    let repairDir = null;
    for (const path of corePaths) {
      const res = await callGuide(v.make, v.model, v.year, path);
      bumpPages(res.data);
      if (res.status === 404) continue;
      if (res.data && res.data.ok && res.data.available !== false) {
        if (res.data.cached) summary.cached += 1; else summary.fetched += 1;
        if (path === "Repair and Diagnosis/") repairDir = res.data;
      } else if (res.data && res.data.available === false) {
        summary.fallback += 1;
      }
      await sleep(DELAY_MS);
    }

    // 3. A few leaf pages: wiring diagrams + core repair sections
    const picks = pickLeafSections(repairDir?.sections || [], SECTIONS_PER_VEHICLE);
    for (const s of picks) {
      const res = await callGuide(v.make, v.model, v.year, s.path);
      bumpPages(res.data);
      if (res.status === 404) {
        // Some index entries are listing-only; skip quietly
      } else if (res.data && res.data.ok && res.data.available !== false) {
        if (res.data.cached) summary.cached += 1; else summary.fetched += 1;
      } else {
        summary.errors += 1;
        summary.failures.push(`${label} [${s.path}]: ${res.data?.error || res.data?.message || "HTTP " + res.status}`);
      }
      await sleep(DELAY_MS);
    }
    console.log(`OK    ${label} - root ${root.data.cached ? "cached" : "fetched"}, ${picks.length} leaf page(s)`);
  }

  console.log("\n=== Seed summary ===");
  console.log(JSON.stringify(summary, null, 2));
  if (summary.errors > 0 && summary.pages === 0) process.exit(1);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
