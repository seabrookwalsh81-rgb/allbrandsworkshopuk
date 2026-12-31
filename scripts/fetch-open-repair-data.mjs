#!/usr/bin/env node
// Fetch open-licensed repair data:
// 1. Maintenance schedules (CC BY 4.0) from github.com/tsyrenov1987/car-maintenance-schedules (credit: Servlog, servlog.app).
// 2. Torque specs and oil specs from the free AutoTools public API (autotools.brightcoding.dev, free use with attribution to AutoTools).
// Writes data/maintenance-schedules.json, data/torque-specs.json, data/oil-specs.json.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data");
const TODAY = new Date().toISOString().slice(0, 10);

async function getJson(url) {
  const res = await fetch(url, { headers: { "user-agent": "allbrandsworkshopuk-data-tools/1.0", accept: "application/json" } });
  if (!res.ok) throw new Error(url + " -> " + res.status);
  return res.json();
}

// 1. Maintenance schedules
{
  const url = "https://raw.githubusercontent.com/tsyrenov1987/car-maintenance-schedules/main/data/maintenance-schedules.json";
  const raw = await getJson(url);
  const models = Array.isArray(raw.models) ? raw.models : [];
  const universal = Array.isArray(raw.universal) ? raw.universal : [];
  const out = {
    credit: "Maintenance schedules: Servlog (servlog.app), CC BY 4.0",
    sourceUrl: "https://servlog.app",
    licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    repoUrl: "https://github.com/tsyrenov1987/car-maintenance-schedules",
    source: "Car Maintenance Schedules open dataset (Servlog)",
    sourceUrlRaw: url,
    checked: TODAY,
    models,
    universal,
  };
  fs.writeFileSync(path.join(OUT, "maintenance-schedules.json"), JSON.stringify(out, null, 1));
  console.log("maintenance-schedules.json models", models.length, "universal", universal.length);
}

// 2. AutoTools torque specs and oil specs (one request each)
{
  const base = "https://autotools.brightcoding.dev";
  const torque = await getJson(base + "/api/torque-specs");
  const tOut = {
    credit: "Torque specs: AutoTools (autotools.brightcoding.dev)",
    sourceUrl: base,
    source: "AutoTools public API torque-specs",
    sourceUrlRaw: base + "/api/torque-specs",
    checked: TODAY,
    brands: torque.brands || [],
    components: torque.components || [],
    specs: torque.specs || [],
  };
  fs.writeFileSync(path.join(OUT, "torque-specs.json"), JSON.stringify(tOut, null, 1));
  console.log("torque-specs.json specs", tOut.specs.length);

  const oil = await getJson(base + "/api/oil-specs");
  const oOut = {
    credit: "Oil specs: AutoTools (autotools.brightcoding.dev)",
    sourceUrl: base,
    source: "AutoTools public API oil-specs",
    sourceUrlRaw: base + "/api/oil-specs",
    checked: TODAY,
    items: Array.isArray(oil) ? oil : [],
  };
  fs.writeFileSync(path.join(OUT, "oil-specs.json"), JSON.stringify(oOut, null, 1));
  console.log("oil-specs.json items", oOut.items.length);
}
