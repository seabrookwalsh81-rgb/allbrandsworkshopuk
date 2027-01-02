#!/usr/bin/env node
// Fill data/carimage-models.json with carimage.dev hosted image URLs for models that have no photo yet.
//
// The frontend (index.html) reads data/carimage-models.json and shows the hosted URL on selector cards
// and the vehicle detail hero when no local photo exists. Hosted URLs never expire, need no key in the
// page and are loaded from the carimage.dev CDN. Each image counts once per month when it first loads.
//
// Usage:
//   CARIMAGE_API_KEY=cimg_... node scripts/carimage-dev-urls.mjs [--limit 30]
//   node scripts/carimage-dev-urls.mjs --list [--limit 40]        (no key needed: list the next targets)
//   CARIMAGE_API_KEY=... node scripts/carimage-dev-urls.mjs --pairs "Volkswagen:Golf R,BMW:M3" --limit 2
//   Options: --market GB (default), --view front-3-4 (default), --color silver (default), --limit N (30)
//
// Plans: Free = 30 vehicle images (+30 one-time), Starter $59/mo = 100, Pro $99/mo = 2,500,
// Business $199/mo = 10,000. API docs: https://carimage.dev/agents.md | spec: https://carimage.dev/openapi.json
// Get a key: https://carimage.dev/dashboard

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://carimage.dev";
const OUT = path.join(ROOT, "data", "carimage-models.json");
const KEY = String(process.env.CARIMAGE_API_KEY || "").trim();
const args = process.argv.slice(2);
const has = f => args.includes(f);
const opt = (f, d) => { const i = args.indexOf(f); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const LIMIT = Math.max(1, Number(opt("--limit", 30)));
const MARKET = String(opt("--market", "GB")).toUpperCase();
const VIEW = String(opt("--view", "front-3-4"));
const COLOR = String(opt("--color", "silver"));
const LIST_ONLY = has("--list");
const read = rel => fs.readFileSync(path.join(ROOT, rel), "utf8");

// ---- Frontend naming helpers (kept in sync with index.html) ----
const IMG_MAKE_ALIAS = { dsautomobiles: "ds", vauxhall: "opel" };
const imgAlnum = v => String(v ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const imgModelKey = (make, model) => imgAlnum(make) + "|" + imgAlnum(model);
const imgGenKey = (make, model, genName) => imgAlnum(make) + "|" + imgAlnum(model) + "|" + genName;
function prettyGenModelName(make, name) {
  const raw = String(name ?? "");
  if (/^bmw$/i.test(String(make ?? ""))) {
    const m = raw.match(/^series\s*(\d+)\s*(.*)$/i);
    if (m) {
      const suffix = m[2].toLowerCase().replace(/[^a-z]+/g, "");
      const map = { "": "", touring: " Touring", gt: " Gran Turismo", grancoupe: " Gran Coupé", coupe: " Coupé", cabrio: " Cabriolet", compact: " Compact", activetourer: " Active Tourer", grantourer: " Gran Tourer" };
      return `${m[1]} Series${map[suffix] ?? (m[2] ? " " + m[2].trim() : "")}`;
    }
  }
  return raw;
}
function selModelNorm(make, model) {
  let n = imgAlnum(model);
  const mk = imgAlnum(make);
  if (mk && n.startsWith(mk) && n.length > mk.length + 1) n = n.slice(mk.length);
  return n.replace(/klasse/g, "class");
}
function genBrandForMake(genData, make) {
  const brands = genData?.brands || {};
  const k = imgAlnum(make);
  return brands[k] || brands[IMG_MAKE_ALIAS[k]] || null;
}
function selectorGenerationsFor(genData, make, model) {
  const brand = genBrandForMake(genData, make);
  if (!brand || !brand.models) return [];
  const wanted = selModelNorm(make, model);
  const out = [];
  for (const m of Object.values(brand.models)) {
    const pretty = prettyGenModelName(make, m.name || "");
    const keyNorm = selModelNorm(make, pretty);
    const rawNorm = selModelNorm(make, m.name || "");
    const rawKeyNorm = imgAlnum(m.name || "");
    if (keyNorm === wanted || rawNorm === wanted || rawKeyNorm === wanted || imgAlnum(pretty) === imgAlnum(model)) {
      for (const g of m.gens || []) out.push({ genName: g[0], from: g[1], to: g[2], modelName: pretty, manifestMake: brand.name || make });
    }
  }
  return out;
}

// ---- Data ----
function loadVehicleData() {
  const sandbox = { window: {} };
  vm.runInNewContext(read("vehicles.js"), sandbox, { timeout: 30000 });
  return sandbox.window.VEHICLE_DATA || {};
}
function loadOut() {
  if (!fs.existsSync(OUT)) return { source: "carimage.dev", models: {} };
  try {
    const j = JSON.parse(fs.readFileSync(OUT, "utf8"));
    return { ...j, models: j.models && typeof j.models === "object" ? j.models : {} };
  } catch { return { source: "carimage.dev", models: {} }; }
}
function ukRankList() {
  const m = read("index.html").match(/const UK_BRAND_NAMES = \[([\s\S]*?)\];/);
  if (!m) return new Map();
  const names = [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
  const rank = new Map();
  names.forEach((n, i) => { const k = imgAlnum(n); if (!rank.has(k)) rank.set(k, i); });
  return rank;
}

function buildTargets() {
  const VEHICLE_DATA = loadVehicleData();
  const genData = JSON.parse(read("data/generations.json"));
  const manifestRaw = read("data/vehicle-images.json");
  const manifest = manifestRaw ? JSON.parse(manifestRaw) : { models: {}, generations: {} };
  const out = loadOut();
  const uk = ukRankList();
  const pairs = opt("--pairs", "").trim();

  const canonByAlnum = new Map(Object.keys(VEHICLE_DATA).map(k => [imgAlnum(k), k]));
  const catalogMakes = new Set(Object.keys(VEHICLE_DATA));
  for (const b of Object.values(genData.brands || {})) if (b?.name) {
    const k = imgAlnum(b.name), alias = IMG_MAKE_ALIAS[k];
    if (!canonByAlnum.has(k) && !(alias && canonByAlnum.has(alias)) && b.name !== "Unknown") catalogMakes.add(b.name);
  }
  const sortedMakes = [...catalogMakes].sort((a, b) => {
    const ra = uk.has(imgAlnum(a)) ? uk.get(imgAlnum(a)) : 10000, rb = uk.has(imgAlnum(b)) ? uk.get(imgAlnum(b)) : 10000;
    return ra - rb || a.localeCompare(b, "en");
  });

  const modelsFor = make => {
    const map = new Map();
    const add = name => {
      if (!name || /^unknown/i.test(String(name).trim())) return;
      const k = selModelNorm(make, name);
      if (!k) return;
      if (!map.has(k) || String(name).length < map.get(k).length) map.set(k, String(name));
    };
    const canon = canonByAlnum.get(imgAlnum(make));
    if (canon) Object.keys(VEHICLE_DATA[canon] || {}).forEach(add);
    const brand = genBrandForMake(genData, make);
    for (const m of Object.values(brand?.models || {})) add(prettyGenModelName(make, m.name || ""));
    return [...map.values()].sort((a, b) => a.localeCompare(b, "en"));
  };

  const hasPhoto = (make, model) => {
    if (manifest.models?.[imgModelKey(make, model)]?.image) return true;
    for (const g of selectorGenerationsFor(genData, make, model)) {
      if (manifest.generations?.[imgGenKey(g.manifestMake || make, g.modelName, g.genName)]?.image) return true;
    }
    return false;
  };

  const targets = [];
  if (pairs) {
    for (const p of pairs.split(",").map(s => s.trim()).filter(Boolean)) {
      const i = p.indexOf(":");
      if (i < 0) continue;
      const rawMake = p.slice(0, i).trim(), model = p.slice(i + 1).trim();
      const make = sortedMakes.find(m => imgAlnum(m) === imgAlnum(rawMake)) || rawMake;
      targets.push({ make, model });
    }
  } else {
    for (const make of sortedMakes) {
      for (const model of modelsFor(make)) {
        const key = imgModelKey(make, model);
        if (out.models[key]?.url) continue;
        if (hasPhoto(make, model)) continue;
        targets.push({ make, model });
      }
    }
  }
  return { targets, out, genData, manifest };
}

// ---- API ----
async function api(pathname, init = {}) {
  const headers = { Authorization: "Bearer " + KEY, Accept: "application/json" };
  if (init.body) headers["Content-Type"] = "application/json";
  if (init.headers) Object.assign(headers, init.headers);
  const res = await fetch(API + pathname, { ...init, headers });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = data?.error?.message || data?.title || data?.detail || data?.message || text.slice(0, 200);
    const err = new Error(`${res.status} ${pathname}: ${msg}`);
    err.status = res.status; err.body = data;
    throw err;
  }
  return data;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

function namesMatch(target, params) {
  const wantedMake = imgAlnum(target.make), gotMake = imgAlnum(params.make);
  const makeOk = wantedMake === gotMake || (IMG_MAKE_ALIAS[wantedMake] || wantedMake) === gotMake ||
    (wantedMake === "mercedesamg" && gotMake === "mercedesbenz");
  if (!makeOk) return false;
  const a = selModelNorm(target.make, target.model), b = imgAlnum(params.model);
  if (!a || !b) return false;
  return a === b || a.startsWith(b) || b.startsWith(a) || a.includes(b) || b.includes(a);
}

async function main() {
  const { targets, out, genData } = buildTargets();
  const picked = targets.slice(0, LIMIT);
  console.log(`${targets.length} model(s) without a photo; this run takes ${picked.length} (limit ${LIMIT}, market ${MARKET}).`);
  if (LIST_ONLY) {
    picked.forEach((t, i) => console.log(`${String(i + 1).padStart(3)}. ${t.make} ${t.model}`));
    return;
  }
  if (!KEY) {
    console.error("Missing CARIMAGE_API_KEY. Create a key at https://carimage.dev/dashboard and save it as the project secret CARIMAGE_API_KEY.");
    process.exit(1);
  }

  // 1. Resolve each model to a catalog vehicle id (free, does not count).
  const resolved = [];
  for (const t of picked) {
    try {
      const r = await api("/api/v1/images/resolve", { method: "POST", body: JSON.stringify({ query: `${t.make} ${t.model}`, market: MARKET }) });
      const p = r?.data?.params;
      if (!p?.vehicle_id) { console.log(`- skip ${t.make} ${t.model}: no catalog match`); continue; }
      if (!namesMatch(t, p)) { console.log(`- skip ${t.make} ${t.model}: matched other vehicle (${p.make} ${p.model} ${p.year})`); continue; }
      resolved.push({ ...t, vehicleId: p.vehicle_id, year: p.year, matched: `${p.make} ${p.model} ${p.year}`, confidence: r.data.confidence });
    } catch (e) {
      console.log(`- skip ${t.make} ${t.model}: ${e.message}`);
      if (e.status === 401 || e.status === 403) break;
      if (e.status === 429) await sleep(3000);
    }
    await sleep(120);
  }
  console.log(`Resolved ${resolved.length} vehicle(s).`);
  if (!resolved.length) { console.log("Nothing to add."); return; }

  // 2. Mint hosted URLs (free; each image counts once per month when it first loads).
  const fresh = [];
  for (let i = 0; i < resolved.length; i += 50) {
    const chunk = resolved.slice(i, i + 50);
    const body = {
      images: chunk.map(t => ({ vehicle: t.vehicleId, view: VIEW, color: COLOR, width: 640, height: 400, trim: true, format: "auto" })),
      market: MARKET,
    };
    let r;
    try {
      r = await api("/api/v1/hosted-urls", { method: "POST", body: JSON.stringify(body) });
    } catch (e) {
      console.error(`Hosted URL request failed: ${e.message}`);
      process.exitCode = 1;
      break;
    }
    const list = Array.isArray(r?.data) ? r.data : (r?.data ? [r.data] : []);
    for (const h of list) {
      const id = h?.vehicle?.vehicle_id;
      const t = chunk.find(x => x.vehicleId === id) || (list.length === 1 ? chunk[0] : null);
      if (!t || !h?.url) continue;
      out.models[imgModelKey(t.make, t.model)] = {
        url: h.url,
        make: t.make,
        model: t.model,
        year: h.vehicle?.year ?? t.year ?? null,
        vehicleId: t.vehicleId,
        view: h.vehicle?.view || VIEW,
        color: h.vehicle?.color || COLOR,
        market: MARKET,
        drive: h.drive || null,
        credit: "Car Image API (carimage.dev)",
        creditUrl: "https://carimage.dev",
        added: new Date().toISOString().slice(0, 10),
      };
      fresh.push(`${t.make} ${t.model} -> ${h.url}`);
    }
  }

  out.source = "carimage.dev";
  out.generated = new Date().toISOString().slice(0, 10);
  out.market = MARKET;
  out.view = VIEW;
  out.color = COLOR;
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");
  fresh.forEach(l => console.log("+ " + l));
  console.log(`Saved ${fresh.length} hosted URL(s) to data/carimage-models.json (${Object.keys(out.models).length} total).`);

  // 3. Show plan usage.
  try {
    const acc = await api("/api/v1/account");
    const d = acc?.data || {};
    console.log(`Account: plan ${d.plan?.code || "?"}; this month used ${d.limits_usage?.vehicle_images_this_month ?? "?"} of ${d.plan?.limits?.images_per_month ?? d.plan?.allowance ?? "?"}.`);
  } catch (e) { console.log(`Account check: ${e.message}`); }
}

main().catch(e => { console.error(e.message || e); process.exit(1); });
