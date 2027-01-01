#!/usr/bin/env node
// Build OEM -> aftermarket cross-references from RockAuto product info pages.
// Reads data/rockauto/moreinfo-results.json, matches OEM numbers to parts that
// already exist on the site, and merges new aftermarket links into
// data/oem-crossrefs.json. Also writes data/rockauto/rockauto-crossrefs.json.
import fs from "node:fs";

const DATA = "data";
const CHECKED = new Date().toISOString().slice(0, 10);
const SOURCE = "RockAuto product information (OEM / Interchange Numbers)";
const norm = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const generic = new Set(["VARIOUS MFR", "PRO-TEC", "ULTRA-POWER", "CHAMP / LUBER-FINER"]);

const more = JSON.parse(fs.readFileSync(`${DATA}/rockauto/moreinfo-results.json`, "utf8")).items;

// Build an index of OEM numbers that exist in the site's part data.
const dataIndex = new Map();
function addRow(r, kind) {
  const make = r.make || "";
  const nums = String(r.partNumber || "").split("/").map(s => s.trim()).filter(Boolean);
  for (const pn of nums) {
    const k = norm(pn);
    if (!k) continue;
    if (!dataIndex.has(k)) dataIndex.set(k, { rows: [], baseRows: [], extraRows: [] });
    const x = dataIndex.get(k);
    x.rows.push(r);
    (kind === "base" ? x.baseRows : x.extraRows).push(r);
  }
}
const baseParts = JSON.parse(fs.readFileSync(`${DATA}/oem-parts.json`, "utf8"));
for (const r of baseParts) addRow(r, "base");
for (const f of fs.readdirSync(`${DATA}/oem-parts-extra`)) {
  const j = JSON.parse(fs.readFileSync(`${DATA}/oem-parts-extra/${f}`, "utf8"));
  for (const r of j.rows || []) addRow(r, "extra");
}

// Collect aftermarket items per OEM number from RockAuto info pages.
const byOem = new Map();
for (const item of more) {
  const supplier = String(item.brand || "").trim();
  const articleNo = String(item.part || "").trim();
  if (!supplier || !articleNo || /undefined/i.test(supplier + articleNo)) continue;
  const checked = String(item.checked || CHECKED);
  for (const raw of item.oemNumbers || []) {
    const oem = String(raw || "").trim();
    if (!oem || /show all|\.\.\./i.test(oem)) continue;
    const k = norm(oem);
    if (k.length < 4 || /^0+$/.test(k)) continue;
    if (!byOem.has(k)) byOem.set(k, { key: k, oemNumber: oem, checked: "", items: new Map() });
    const e = byOem.get(k);
    const real = dataIndex.get(k)?.rows?.[0]?.partNumber;
    if (real) {
      const realMatch = String(real).split("/").map(s => s.trim()).find(p => norm(p) === k);
      if (realMatch) e.oemNumber = realMatch;
    }
    if (checked > e.checked) e.checked = checked;
    e.items.set(supplier.toUpperCase() + "|" + articleNo.toUpperCase(), { supplier, articleNo, info: item.info, category: item.category });
  }
}

const toAftermarket = items => [...items.values()]
  .sort((a, b) => (generic.has(a.supplier.toUpperCase()) - generic.has(b.supplier.toUpperCase())) || a.supplier.localeCompare(b.supplier) || a.articleNo.localeCompare(b.articleNo))
  .map(({ supplier, articleNo }) => ({ supplier, articleNo }));

const allEntries = [];
const siteEntries = [];
for (const e of byOem.values()) {
  const idx = dataIndex.get(e.key);
  if (!idx) continue;
  const rows = idx.baseRows.length ? idx.baseRows : idx.extraRows;
  const row = rows[0];
  const makes = [...new Set(idx.rows.map(r => String(r.make || "").trim()).filter(Boolean))]
    .map(m => m.length <= 4 && m === m.toLowerCase() ? m[0].toUpperCase() + m.slice(1) : m)
    .sort();
  const aft = toAftermarket(e.items);
  const first = [...e.items.values()][0];
  const entry = {
    oemNumber: e.oemNumber,
    name: row.name || row.category || first?.category || "Part",
    category: row.category || first?.category || "Part",
    vehicleMakes: makes,
    totalAftermarket: aft.length,
    aftermarket: aft.slice(0, 12),
    source: SOURCE,
    sourceUrl: first?.info || "https://www.rockauto.com/en/partsearch/",
    checked: e.checked || CHECKED,
  };
  allEntries.push(entry);
  siteEntries.push(entry);
}
siteEntries.sort((a, b) => a.oemNumber.localeCompare(b.oemNumber));

// Save the full RockAuto-derived set separately for audit.
fs.writeFileSync(`${DATA}/rockauto/rockauto-crossrefs.json`, JSON.stringify(allEntries, null, 2));

// Merge into the cross-reference file that the site loads.
const cross = JSON.parse(fs.readFileSync(`${DATA}/oem-crossrefs.json`, "utf8"));
const byKey = new Map(cross.map(c => [norm(c.oemNumber), c]));
let added = 0, updated = 0;
for (const e of siteEntries) {
  const existing = byKey.get(norm(e.oemNumber));
  if (!existing) {
    cross.push(e);
    byKey.set(norm(e.oemNumber), e);
    added++;
    continue;
  }
  const seen = new Set(existing.aftermarket.map(a => a.supplier.toUpperCase() + "|" + a.articleNo.toUpperCase()));
  let n = 0;
  for (const a of e.aftermarket) {
    const k = a.supplier.toUpperCase() + "|" + a.articleNo.toUpperCase();
    if (seen.has(k)) continue;
    seen.add(k);
    existing.aftermarket.push(a);
    n++;
  }
  existing.totalAftermarket = Number(existing.totalAftermarket || 0) + n;
  if (existing.aftermarket.length > 12) existing.aftermarket = existing.aftermarket.slice(0, 12);
  if (n > 0 && String(e.checked || "") > String(existing.checked || "")) existing.checked = e.checked;
  updated++;
}
fs.writeFileSync(`${DATA}/oem-crossrefs.json`, JSON.stringify(cross, null, 2));

const siteKeys = new Set(siteEntries.map(e => norm(e.oemNumber)));
const baseCovered = new Set();
const baseBefore = new Set();
const oldKeys = new Set(cross.filter(c => c.source !== SOURCE).map(c => norm(c.oemNumber)));
for (const r of baseParts) {
  const nums = String(r.partNumber || "").split("/").map(s => s.trim()).filter(Boolean).map(norm);
  if (nums.some(k => siteKeys.has(k))) baseCovered.add(r);
  if (nums.some(k => oldKeys.has(k))) baseBefore.add(r);
}
console.log(JSON.stringify({
  rockautoOemNumbers: byOem.size,
  withSiteParts: allEntries.length,
  crossrefEntriesAdded: added,
  crossrefEntriesUpdated: updated,
  totalCrossrefs: cross.length,
  baseRowsWithRockAutoCrossref: baseCovered.size,
  baseRowsCoveredBefore: baseBefore.size,
  baseRowsNewlyCovered: [...baseCovered].filter(r => !baseBefore.has(r)).length,
}, null, 2));
