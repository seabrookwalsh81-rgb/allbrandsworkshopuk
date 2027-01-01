#!/usr/bin/env node
// Fetch the HDASHER open filter OE & aftermarket cross-reference dataset (CC BY 4.0, no key).
// Source: https://www.dasherfilter.com/developers/
// Outputs:
//   data/dasher-filters.json        normalised dataset (meta + 1,014 SKUs)
//   data/oem-crossrefs.json         extended with OE -> aftermarket cross-references (MAHLE, BOSCH, MANN-FILTER, HENGST, SOFIMA)
//   data/dasher-filter-parts.json   OEM filter rows (make/model) that scripts/build-oem-parts-from-diagrams.mjs merges into data/oem-parts-extra/
import fs from "fs";

const TODAY = "2027-01-01";
const BASE = "https://www.dasherfilter.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120";
const SUMMARY_URL = BASE + "/api/v1/catalog-summary.json";
const INDEX_URL = BASE + "/api/v1/skus/index.json";
const SOURCE = "HDASHER filter OE & aftermarket cross-reference dataset (CC BY 4.0)";
const SOURCE_URL = "https://www.dasherfilter.com/lookup/";

const norm = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const oemKey = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const tokens = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

async function getJson(url) {
  let lastErr = null;
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" } });
      if (res.ok) return await res.json();
      lastErr = new Error("HTTP " + res.status + " " + url);
    } catch (e) { lastErr = e; }
    await new Promise(r => setTimeout(r, 700 * (i + 1)));
  }
  throw lastErr;
}

const summary = await getJson(SUMMARY_URL);
const index = await getJson(INDEX_URL);
if (!Array.isArray(index.items) || index.count < 500) throw new Error("Unexpected HDASHER index: " + index.count);
console.log("HDASHER summary", summary.stats, "index items", index.items.length);

// Site makes and models (generations.json) for mapping.
const generations = JSON.parse(fs.readFileSync("data/generations.json", "utf8")).brands;
const siteByNorm = new Map();
for (const [key, brand] of Object.entries(generations)) {
  const n = norm(brand.name || key);
  if (n && !siteByNorm.has(n)) siteByNorm.set(n, key);
}
function makeKeyForBrandWord(word) {
  const w = norm(word);
  if (!w) return null;
  if (siteByNorm.has(w)) return siteByNorm.get(w);
  const starts = [...siteByNorm.entries()].filter(([n]) => n.startsWith(w));
  if (starts.length === 1) return starts[0][1];
  const incl = [...siteByNorm.entries()].filter(([n]) => n.includes(w) || w.includes(n));
  return incl.length === 1 ? incl[0][1] : null;
}
const BRAND_ALIASES = { mercedes: "Mercedes-Benz", vw: "Volkswagen", alfa: "Alfa Romeo", land: "Land Rover", great: "Great Wall", lynk: "Lynk & Co" };
function appMake(app) {
  const s = String(app || "").trim();
  if (!s) return null;
  const first = s.split(/\s+/)[0];
  const alias = BRAND_ALIASES[first.toLowerCase()];
  const key = makeKeyForBrandWord(alias || first);
  return key ? { key, brandWord: first } : null;
}
function appModels(app, mk, brandWord) {
  const s = String(app || "").trim();
  const rest = s.toLowerCase().startsWith(String(brandWord).toLowerCase()) ? s.slice(brandWord.length) : s.replace(/^\S+/, "");
  const toks = tokens(rest);
  if (!toks.length) return [];
  const ngrams = new Set();
  for (let i = 0; i < toks.length; i++) {
    for (let n = 1; n <= 3 && i + n <= toks.length; n++) ngrams.add(toks.slice(i, i + n).join(""));
  }
  const joined = toks.join("");
  const out = [];
  for (const [mkey, model] of Object.entries(generations[mk].models)) {
    const mn = tokens(model.name || mkey).join("");
    if (mn.length < 2) continue;
    if (ngrams.has(mn) || (mn.length >= 4 && joined.includes(mn))) out.push({ mkey, name: model.name || mkey, norm: mn });
  }
  return out;
}

const FILTER_NAME = { "Oil": "Oil filter", "Engine air": "Engine air filter", "Cabin air": "Cabin air filter" };
const items = index.items.map(it => ({
  sku: it.sku,
  category: it.category,
  construction: it.construction || "",
  primary_oe: it.primary_oe || "",
  oe_numbers: Array.isArray(it.oe_numbers) ? it.oe_numbers.filter(Boolean) : [],
  cross_references: it.cross_references || {},
  dimensions_mm: it.dimensions_mm || "",
  thread: it.thread || "",
  applications_en: Array.isArray(it.applications_en) ? it.applications_en : [],
  photo_url: it.photo_url || "",
  spec_url: it.spec_url || "",
}));

// Map SKUs to site makes/models and build model-level filter rows.
const rowSeen = new Set();
const filterRows = [];
let mappedSkus = 0;
for (const it of items) {
  const name = FILTER_NAME[it.category] || (it.category + " filter");
  const perModel = new Map();
  const skuMakes = new Set();
  for (const app of it.applications_en) {
    const mk = appMake(app);
    if (!mk) continue;
    skuMakes.add(mk.key);
    for (const m of appModels(app, mk.key, mk.brandWord)) perModel.set(mk.key + "|" + m.mkey, { mk: mk.key, model: m.name });
  }
  if (skuMakes.size) mappedSkus++;
  const pn = it.oe_numbers.join(" / ") || it.primary_oe;
  if (!pn) continue;
  for (const { mk, model } of perModel.values()) {
    const makeName = generations[mk].name;
    const key = [makeName, model, pn, name].join("|").toLowerCase();
    if (rowSeen.has(key)) continue;
    rowSeen.add(key);
    const bits = [];
    if (it.construction) bits.push(it.construction);
    if (it.dimensions_mm) bits.push(it.dimensions_mm + " mm");
    bits.push("Aftermarket cross-references: " + Object.keys(it.cross_references).join(", "));
    filterRows.push({
      make: makeName,
      model,
      engine: "",
      year: "",
      category: "Filters",
      name,
      partNumber: pn,
      note: "OEM filter reference from HDASHER (CC BY 4.0). " + bits.join(". ") + ". Check engine code, dimensions and VIN before you buy.",
      source: SOURCE,
      sourceUrl: SOURCE_URL,
      checked: TODAY,
    });
  }
}
console.log("filter rows", filterRows.length, "from mapped SKUs", mappedSkus, "of", items.length);

// Build OE -> aftermarket cross-reference entries.
const groups = new Map();
for (const it of items) {
  const makeNames = new Set();
  for (const app of it.applications_en) {
    const mk = appMake(app);
    if (mk) makeNames.add(generations[mk.key].name);
  }
  const oes = [...new Set((it.oe_numbers.length ? it.oe_numbers : [it.primary_oe]).filter(Boolean))];
  for (const oe of oes) {
    const k = oemKey(oe);
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, { oe, name: FILTER_NAME[it.category] || (it.category + " filter"), makes: new Set(), pairs: new Map() });
    const g = groups.get(k);
    for (const m of makeNames) g.makes.add(m);
    for (const [supplier, arr] of Object.entries(it.cross_references || {})) {
      for (const art of (Array.isArray(arr) ? arr : [])) {
        if (!art) continue;
        const pk = supplier.toUpperCase() + "|" + String(art).toUpperCase();
        if (!g.pairs.has(pk)) g.pairs.set(pk, { supplier, articleNo: String(art) });
      }
    }
  }
}
console.log("unique HDASHER OE numbers", groups.size);

const crossPath = "data/oem-crossrefs.json";
const existing = JSON.parse(fs.readFileSync(crossPath, "utf8"));
const byKey = new Map();
for (const e of existing) if (e && e.oemNumber) byKey.set(oemKey(e.oemNumber), e);
let added = 0, merged = 0, addedPairs = 0;
const sorted = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
for (const [k, g] of sorted) {
  const pairs = [...g.pairs.values()];
  const makes = [...g.makes].sort();
  const cur = byKey.get(k);
  if (cur) {
    const seen = new Set((cur.aftermarket || []).map(a => String(a.supplier || "").toUpperCase() + "|" + String(a.articleNo || "").toUpperCase()));
    let fresh = 0;
    for (const p of pairs) {
      const pk = p.supplier.toUpperCase() + "|" + p.articleNo.toUpperCase();
      if (seen.has(pk)) continue;
      seen.add(pk); (cur.aftermarket ||= []).push(p); fresh++;
    }
    const mset = new Set([...(cur.vehicleMakes || []), ...makes]);
    cur.vehicleMakes = [...mset].sort();
    cur.totalAftermarket = Number(cur.totalAftermarket || 0) + fresh;
    if (fresh) { merged++; addedPairs += fresh; }
  } else {
    const entry = {
      oemNumber: g.oe,
      name: g.name,
      category: "Filters",
      vehicleMakes: makes,
      totalAftermarket: pairs.length,
      aftermarket: pairs,
      source: SOURCE,
      sourceUrl: SOURCE_URL,
      checked: TODAY,
    };
    existing.push(entry);
    byKey.set(k, entry);
    added++; addedPairs += pairs.length;
  }
}
fs.writeFileSync(crossPath, JSON.stringify(existing));
console.log("oem-crossrefs: total", existing.length, "new", added, "merged", merged, "aftermarket pairs added", addedPairs);

const dataset = {
  meta: {
    source: "HDASHER Automotive Filter OE & Aftermarket Cross-Reference Dataset",
    sourceUrl: "https://www.dasherfilter.com/developers/",
    lookupUrl: SOURCE_URL,
    provider: summary.provider,
    licence: summary.license || "CC BY 4.0",
    licenceUrl: summary.license_url || "https://creativecommons.org/licenses/by/4.0/",
    doi: summary.doi,
    doiUrl: summary.doi_url,
    checked: TODAY,
    skus: items.length,
    oeNumbers: groups.size,
    crossReferences: summary.stats.crossref_entries,
    brands: summary.stats.included_brands,
    crossRefBrands: summary.stats.crossref_brands,
    disclaimer: summary.disclaimer,
    note: "Open filter catalogue (oil, engine air, cabin air). OE numbers and aftermarket cross-references (MAHLE, BOSCH, MANN-FILTER, HENGST, SOFIMA) are for lookup only. Verify dimensions, sealing and fit before you buy.",
  },
  items,
};
fs.writeFileSync("data/dasher-filters.json", JSON.stringify(dataset));
fs.writeFileSync("data/dasher-filter-parts.json", JSON.stringify({
  meta: { source: SOURCE, sourceUrl: SOURCE_URL, licence: dataset.meta.licence, checked: TODAY, count: filterRows.length },
  rows: filterRows,
}));
console.log("wrote data/dasher-filters.json", fs.statSync("data/dasher-filters.json").size, "bytes; data/dasher-filter-parts.json", fs.statSync("data/dasher-filter-parts.json").size, "bytes");
