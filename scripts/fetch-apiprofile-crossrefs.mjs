#!/usr/bin/env node
// Cross-brand OEM cross-references from AutoPartsAPI (TecDoc 2025).
// For a list of shared OEM numbers, ask which aftermarket parts and which
// manufacturers use the same OEM number. Saves data/oem-crossrefs.json.
// Needs APIPROFILE_KEY. 1 request per second.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const KEY = (process.env.APIPROFILE_KEY || "").replace(/\s+/g, "");
if (!KEY) { console.error("APIPROFILE_KEY missing"); process.exit(1); }
const BASE = "https://auto-parts-catalog.apiprofile.com";
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const OUT = path.join(DATA, "oem-crossrefs.json");
const TODAY = new Date().toISOString().slice(0, 10);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ITEMS = [
  { oem: "04E115561H", name: "Oil filter", category: "Filters" },
  { oem: "04E115225E", name: "Drive chain (timing)", category: "Engine & Timing" },
  { oem: "06K109158AD", name: "Camshaft timing chain", category: "Engine & Timing" },
  { oem: "06K109467P", name: "Chain tensioner", category: "Engine & Timing" },
  { oem: "03C115721A", name: "Threaded union (oil filter housing)", category: "Engine & Timing" },
  { oem: "G 052150A2", name: "Lithium lubricating grease", category: "Lubricants & Fluids" },
  { oem: "N 10648301", name: "Hex socket countersunk bolt", category: "Engine" },
  { oem: "211611483", name: "Dust cap", category: "Engine" },
  { oem: "51760622", name: "Brake disc (Fiat / Alfa Romeo)", category: "Brakes" },
  { oem: "77365764", name: "Cabin air filter (Fiat / Alfa Romeo)", category: "Filters" },
  { oem: "119298", name: "Wiper blade (Fiat / Alfa Romeo)", category: "Body & Interior" },
];

const out = [];
let calls = 0;
for (const it of ITEMS) {
  const url = `${BASE}/api/artlookup/search-for-analogue-of-spare-parts-by-oem-number/article-oem-no/${encodeURIComponent(it.oem)}`;
  const res = await fetch(url, { headers: { "x-apiprofile-key": KEY, Accept: "application/json" } });
  calls++;
  const text = await res.text();
  if (!res.ok) { console.error("API", res.status, "call", calls, it.oem, text.slice(0, 120)); await sleep(1200); if (res.status === 403 || res.status === 429) break; continue; }
  let j = null;
  try { j = JSON.parse(text); } catch { console.error("bad JSON", it.oem); await sleep(1200); continue; }
  const arts = Array.isArray(j.articles) ? j.articles : [];
  const makes = [...new Set(arts.map(a => String(a.crossManufacturerName || "").trim()).filter(Boolean))].sort();
  const suppliersSeen = new Set(), examples = [];
  for (const a of arts) {
    const s = String(a.supplierName || "").trim(), no = String(a.articleNo || "").trim();
    if (!s || !no) continue;
    const k = s + "|" + no;
    if (suppliersSeen.has(k)) continue;
    suppliersSeen.add(k);
    if (examples.length < 12) examples.push({ supplier: s, articleNo: no });
  }
  out.push({
    oemNumber: it.oem, name: it.name, category: it.category,
    makesUsedBy: makes, totalAftermarket: Number(j.countArticles || arts.length || 0),
    aftermarket: examples,
    source: "AutoPartsAPI (TecDoc 2025)", sourceUrl: "https://auto-parts-catalog.apiprofile.com/", checked: TODAY,
  });
  console.log(`${it.oem} (${it.name}): ${j.countArticles ?? arts.length} aftermarket refs, makes: ${makes.join(", ")} [call ${calls}]`);
  await sleep(1200);
}
fs.writeFileSync(OUT, JSON.stringify(out));
console.log(JSON.stringify({ calls, rows: out.length }));
