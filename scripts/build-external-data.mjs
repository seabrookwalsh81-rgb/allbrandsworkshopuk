#!/usr/bin/env node
// Builds the static datasets served by the site from the external repositories.
//
// Usage:
//   node scripts/build-external-data.mjs
// Environment:
//   REPOS_DIR   folder with cloned repos (default /tmp/repos)
//               car-api, dtc-database, OBDex
// Outputs (in ./data):
//   parts-catalog.json        car-api car-parts.json -> category tree (Braking, Suspension, Engine, Filtration, ...)
//   generations.json          car-api car-brands.json -> model generation years
//   service-schedules.json    Car-Log starter catalog + Vehicle Databases ServiceItem schema, UK miles
//   obd/manufacturers.json    dtc-database manufacturer-specific codes grouped by make
//   obd/generic-index.json    all generic OBD-II codes (code + title) for search
//   obd/generic/<prefix>.json detailed OBDex entries, split by 3-character code prefix (lazy loaded)
//   obd/common.json           common generic codes shown by default on a vehicle page

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildGenerations,
  buildParts,
  buildObd,
  buildSchedules,
  COMMON_OBD_CODES,
  loadDtcRows,
  loadObdex,
} from "./lib/external-data.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPOS = process.env.REPOS_DIR || "/tmp/repos";
const OUT = path.join(ROOT, "data");
const OBD_OUT = path.join(OUT, "obd");
const GEN_OUT = path.join(OBD_OUT, "generic");

function writeJson(file, value, pretty = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value));
}

function kb(file) {
  return (fs.statSync(file).size / 1024).toFixed(1) + " KB";
}

function requireDir(dir, label) {
  if (!fs.existsSync(dir)) {
    console.error(`Missing ${label} checkout at ${dir}. Clone it or set REPOS_DIR.`);
    process.exit(1);
  }
}

function main() {
  const carApi = path.join(REPOS, "car-api");
  const dtc = path.join(REPOS, "dtc-database");
  const obdex = path.join(REPOS, "OBDex");
  requireDir(carApi, "lifeofcapo/car-api");
  requireDir(dtc, "Wal33D/dtc-database");
  requireDir(obdex, "foerbsnavi/OBDex");

  const manifest = {
    generated: new Date().toISOString().slice(0, 10),
    sources: {
      "lifeofcapo/car-api": "https://github.com/lifeofcapo/car-api (car-parts.json, car-brands.json)",
      "Wal33D/dtc-database": "https://github.com/Wal33D/dtc-database (data/dtc_codes.db)",
      "foerbsnavi/OBDex": "https://github.com/foerbsnavi/OBDex (data/generic/*.yaml)",
      "daimik/Car-Log": "https://github.com/daimik/Car-Log (app/db.py SEED_TYPES)",
      "api-evangelist/vehicle-databases": "https://apis.io/json-structure/vehicle-databases/vehicle-databases-service-item-structure/ (ServiceItem schema)",
    },
    files: {},
  };

  // 1. Generations
  const carBrands = JSON.parse(fs.readFileSync(path.join(carApi, "car-brands.json"), "utf8"));
  const generations = buildGenerations(carBrands);
  writeJson(path.join(OUT, "generations.json"), generations.data);
  manifest.files["generations.json"] = { ...generations.stats, bytes: fs.statSync(path.join(OUT, "generations.json")).size };
  console.log("generations:", generations.stats, kb(path.join(OUT, "generations.json")));

  // 2. Parts tree
  const carParts = JSON.parse(fs.readFileSync(path.join(carApi, "car-parts.json"), "utf8"));
  const parts = buildParts(carParts);
  writeJson(path.join(OUT, "parts-catalog.json"), parts.data);
  manifest.files["parts-catalog.json"] = { ...parts.stats, bytes: fs.statSync(path.join(OUT, "parts-catalog.json")).size };
  console.log("parts:", parts.stats, kb(path.join(OUT, "parts-catalog.json")));
  for (const c of parts.data.categories) console.log(`  ${c.name}: ${c.count} parts in ${c.subcategories.length} groups`);

  // 3. Service schedules
  const schedules = buildSchedules();
  writeJson(path.join(OUT, "service-schedules.json"), schedules.data, true);
  manifest.files["service-schedules.json"] = { ...schedules.stats, bytes: fs.statSync(path.join(OUT, "service-schedules.json")).size };
  console.log("service schedules:", schedules.stats, kb(path.join(OUT, "service-schedules.json")));

  // 4. OBD codes
  const dtcRows = loadDtcRows(dtc);
  const obdexMap = loadObdex(obdex);
  const obd = buildObd(dtcRows, obdexMap, COMMON_OBD_CODES);
  fs.rmSync(GEN_OUT, { recursive: true, force: true });
  writeJson(path.join(OBD_OUT, "manufacturers.json"), obd.manufacturers);
  writeJson(path.join(OBD_OUT, "generic-index.json"), obd.genericIndex);
  writeJson(path.join(OBD_OUT, "common.json"), { source: "foerbsnavi/OBDex", generated: obd.genericIndex.generated, codes: obd.common });
  let chunkBytes = 0;
  for (const [prefix, entries] of Object.entries(obd.chunks)) {
    const file = path.join(GEN_OUT, `${prefix}.json`);
    writeJson(file, { entries });
    chunkBytes += fs.statSync(file).size;
  }
  manifest.files["obd"] = {
    ...obd.stats,
    manufacturersBytes: fs.statSync(path.join(OBD_OUT, "manufacturers.json")).size,
    genericIndexBytes: fs.statSync(path.join(OBD_OUT, "generic-index.json")).size,
    chunksBytes: chunkBytes,
  };
  console.log("obd:", obd.stats);
  console.log("  manufacturers.json", kb(path.join(OBD_OUT, "manufacturers.json")));
  console.log("  generic-index.json", kb(path.join(OBD_OUT, "generic-index.json")));
  console.log("  generic chunks total", (chunkBytes / 1024).toFixed(1) + " KB in", Object.keys(obd.chunks).length, "files");
  console.log("  largest chunks:", Object.entries(obd.chunks)
    .map(([prefix, entries]) => [prefix, Object.keys(entries).length, JSON.stringify({ entries }).length])
    .sort((a, b) => b[2] - a[2]).slice(0, 5).map(([p, n, b]) => `${p}(${n} codes, ${(b / 1024).toFixed(0)} KB)`).join(", "));

  writeJson(path.join(OUT, "vehicle-datasets-manifest.json"), manifest, true);
  console.log("done");
}

main();
