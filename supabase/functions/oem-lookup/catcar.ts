// Catcar.info aftermarket catalogue reader (TecDoc data).
//
// The catalogue exposes vehicle -> type -> article-group pages. The article
// group page lists aftermarket parts with "for OE number: ..." values. We
// resolve make -> model series -> engine type -> common service-part groups and
// return the OE numbers that suppliers cross-reference.

export const SOURCE_NAME = "Catcar.info aftermarket catalogue (TecDoc OE cross-reference)";
export const SOURCE_URL = "https://www.catcar.info/totalcatalog/?lang=en";
export const CHECKED_DATE = "2026-12-31";

const BASE = "https://www.catcar.info";
const CATALOG = BASE + "/totalcatalog/";
const HEADERS: Record<string, string> = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
  "referer": CATALOG + "?lang=en",
  "accept": "text/html,application/xhtml+xml",
  "accept-language": "en-GB,en;q=0.9",
};

// Site make name -> Catcar brand_id (from /totalcatalog/?lang=en).
export const BRAND_IDS: Record<string, number> = {
  "AC": 666, "Acura": 1213, "Aixam": 1190, "Alfa Romeo": 502, "Alpina": 898,
  "Alpine": 844, "Aro": 1163, "Artega": 10997, "Aston Martin": 909, "Audi": 504,
  "Austin": 505, "BAIC": 11270, "Bentley": 848, "Bertone": 1193, "BMW": 511,
  "Borgward": 600, "Bristol": 1195, "Bugatti": 824, "Buick": 849, "BYD": 10624,
  "Cadillac": 852, "Caterham": 1198, "Chery": 10389, "Chevrolet": 602,
  "Chrysler": 513, "Citroën": 514, "Dacia": 603, "Daewoo": 649, "Daihatsu": 517,
  "Daimler": 518, "Datsun": 841, "De Tomaso": 1203, "Dodge": 521, "DS": 11964,
  "FAW": 11108, "Ferrari": 745, "Fiat": 524, "Fisker": 11235, "Ford": 525,
  "FSO": 813, "Geely": 10091, "Geo": 864, "GMC": 527, "Hindustan": 1207,
  "Honda": 533, "Hummer": 1214, "Hyundai": 647, "Infiniti": 1234, "Isuzu": 538,
  "Jaguar": 540, "Jeep": 910, "KGM": 639, "Kia": 648, "KTM": 10263, "Lada": 545,
  "Lamborghini": 746, "Lancia": 546, "Land Rover": 1292, "Lexus": 874,
  "Ligier": 1221, "Lincoln": 1152, "Lotus": 837, "Mahindra": 1158,
  "Maserati": 809, "Maxus": 10802, "Maybach": 222, "Mazda": 552, "McLaren": 1226,
  "Mercedes-AMG": 553, "Mercedes-Benz": 553, "MG": 554, "MINI": 1231,
  "Mitsubishi": 555, "Morgan": 838, "Morris": 556, "Nissan": 558,
  "Oldsmobile": 1151, "Opel": 561, "Pagani": 11661, "Panoz": 1238, "Peugeot": 563,
  "Pininfarina": 10548, "Plymouth": 882, "Pontiac": 812, "Porsche": 565,
  "Proton": 816, "Qoros": 11336, "Reliant": 811, "Renault": 566,
  "Rolls-Royce": 748, "Rover": 568, "RUF": 11649, "Saab": 569, "Samsung": 4260,
  "Santana": 635, "Saturn": 1497, "SEAT": 573, "Škoda": 575, "Smart": 1149,
  "Spyker": 10258, "SsangYong": 639, "Subaru": 576, "Suzuki": 577, "SWM": 11903,
  "Talbot": 578, "Tata": 642, "Tesla": 10830, "Toyota": 579, "TVR": 893,
  "Vauxhall": 583, "Volkswagen": 587, "Volvo": 586, "Westfield": 935,
  "Wiesmann": 1266,
};

// Catcar spare_id values for common service-part groups (TecDoc generic groups).
const GROUPS: Array<{ name: string; id: number }> = [
  { name: "Oil Filter", id: 100470 },
  { name: "Air Filter", id: 100260 },
  { name: "Cabin Air Filter", id: 100263 },
  { name: "Fuel Filter", id: 100261 },
  { name: "Brake Pad", id: 100030 },
  { name: "Brake Disc", id: 100032 },
  { name: "Spark Plug", id: 100151 },
  { name: "Wiper Blade", id: 100133 },
];

export interface OemRow {
  name: string;
  category: string;
  engine: string;
  year: string;
  partNumber: string;
  note: string;
  source: string;
  sourceUrl: string;
  checked: string;
}

export interface OemMatch {
  brand: string;
  modelSeries: string;
  modelYears: string;
  engineType: string;
  engineCode: string;
  engineYears: string;
  hp: string;
  cc: string;
}

export interface OemLookupResult {
  ok: boolean;
  available: boolean;
  reason?: string;
  rows: OemRow[];
  match?: OemMatch | null;
}

function b64(text: string): string {
  return btoa(text);
}

function unb64(text: string): string {
  return atob(text);
}

function clean(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ");
}

function stripTags(html: string): string {
  return clean(html.replace(/<[^>]+>/g, " "));
}

function normWords(value: string): string[] {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

// Words that do not help tell models apart ("3 Series" == "3").
const GENERIC_MODEL_WORDS = new Set(["series", "class", "model"]);
const ROMAN_GENERATIONS = new Set(["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"]);

// Base model tokens: drop parentheses and a trailing generation marker such as
// "VII" or "D" (Golf VII, Corsa D), so "Golf VII" compares equal to "Golf".
function modelBaseName(value: string): string[] {
  const toks = normWords(value.replace(/\([^)]*\)/g, " ")).filter((w) => !GENERIC_MODEL_WORDS.has(w));
  while (toks.length > 1) {
    const last = toks[toks.length - 1];
    if (ROMAN_GENERATIONS.has(last) || /^[a-z]$/.test(last)) toks.pop();
    else break;
  }
  return toks;
}

function yearSpan(from: string, to: string): { start: number; end: number } {
  const sy = Number((from.match(/(\d{4})/) || [])[1] || 0);
  const ey = to ? Number((to.match(/(\d{4})/) || [])[1] || 9999) : 9999;
  return { start: sy || 0, end: ey || 9999 };
}

function typeYearSpan(text: string): { start: number; end: number } {
  const parts = clean(text).split("-");
  const start = Number((parts[0] || "").match(/(\d{4})/)?.[1] || 0);
  const endText = parts[1] || "";
  const end = endText.includes("/") ? Number(endText.match(/(\d{4})/)?.[1] || 9999) : 9999;
  return { start: start || 0, end: end || 9999 };
}

function inYear(span: { start: number; end: number }, year: number): boolean {
  if (!year) return true;
  return (!span.start || year >= span.start) && (!span.end || year <= span.end);
}

// Catcar resets some HTTP/2 clients. Use an HTTP/1.1 client when the runtime
// supports one (Supabase Edge Functions run on Deno).
// deno-lint-ignore no-explicit-any
const HTTP1_CLIENT: any = (() => {
  try {
    // deno-lint-ignore no-explicit-any
    const D = Deno as any;
    return D.createHttpClient ? D.createHttpClient({ http1: true }) : undefined;
  } catch {
    return undefined;
  }
})();

async function fetchPage(url: string, timeoutMs = 30000): Promise<{ ok: boolean; status: number; text: string; error?: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const init: RequestInit & { client?: unknown } = { headers: HEADERS, signal: ctrl.signal, redirect: "follow" };
    if (HTTP1_CLIENT) init.client = HTTP1_CLIENT;
    const res = await fetch(url, init);
    const text = await res.text().catch(() => "");
    return { ok: res.ok && text.length > 0, status: res.status, text };
  } catch (err) {
    return { ok: false, status: 0, text: "", error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

interface ModelEntry {
  href: string;
  name: string;
  from: string;
  to: string;
}

function parseModels(html: string): ModelEntry[] {
  const out: ModelEntry[] = [];
  for (const row of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const link = row[1].match(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!link || !/st=30/.test(link[1])) continue;
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => stripTags(m[1]));
    out.push({
      href: link[1].replace(/&amp;/g, "&"),
      name: stripTags(link[2]),
      from: cells[1] || "",
      to: cells[2] || "",
    });
  }
  return out;
}

interface TypeEntry {
  href: string;
  name: string;
  years: string;
  kw: string;
  hp: string;
  code: string;
  cc: string;
  body: string;
  axle: string;
}

function parseTypes(html: string): TypeEntry[] {
  const out: TypeEntry[] = [];
  for (const row of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const link = row[1].match(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!link || !/st=40/.test(link[1])) continue;
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => stripTags(m[1]));
    out.push({
      href: link[1].replace(/&amp;/g, "&"),
      name: stripTags(link[2]),
      years: cells[1] || "",
      kw: cells[2] || "",
      hp: cells[3] || "",
      code: cells[4] || "",
      cc: cells[5] || "",
      body: cells[6] || "",
      axle: cells[7] || "",
    });
  }
  return out;
}

function linkParam(href: string): string {
  const m = href.match(/[?&]l=([^&]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

function decodeLink(href: string): string {
  try {
    return unb64(linkParam(href));
  } catch {
    return "";
  }
}

function tokensStartWith(all: string[], prefix: string[]): boolean {
  if (!prefix.length || all.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) if (all[i] !== prefix[i]) return false;
  return true;
}

function parseOurEngine(engine: string): { hp: number; cc: number; codes: string[]; automatic: boolean | null; electric: boolean } {
  const text = clean(engine);
  const upper = text.toUpperCase();
  const hp = Number((text.match(/\((\d+)\s*HP\)/i) || text.match(/(\d+)\s*HP\b/i) || [])[1] || 0);
  const litres = Number((text.match(/(\d+(?:\.\d+)?)\s*L\b/i) || [])[1] || 0);
  const explicitCc = Number((text.match(/(\d{3,4})\s*CC\b/i) || [])[1] || 0);
  const cc = explicitCc || (litres ? Math.round(litres * 1000) : 0);
  const codes = (upper.match(/\b[A-Z]{2,5}\d[A-Z0-9]{1,4}\b/g) || []).filter((c) => c.length >= 4);
  const automatic = /\b\d*(?:AT|CVT|DSG|S TRONIC|POWERSHIFT|AUTOMATIC)\b/i.test(text) ? true : null;
  const electric = /ELECTRIC/i.test(text);
  return { hp, cc, codes, automatic, electric };
}

function pickModel(models: ModelEntry[], modelName: string, year: number, engine: string): ModelEntry | null {
  const want = modelBaseName(modelName);
  if (!want.length) return null;
  const candidates = models.filter((m) => {
    const got = modelBaseName(m.name);
    return tokensStartWith(got, want);
  });
  if (!candidates.length) return null;
  if (candidates.length === 1) return candidates[0];

  const engineTokens = new Set(normWords(engine));
  const bodyWords = ["touring", "estate", "avant", "sedan", "saloon", "hatchback", "convertible", "cabrio", "coupe", "suv", "sportback", "allroad", "cross", "van"];
  const bodyHint = bodyWords.find((w) => engineTokens.has(w));

  const scored = candidates.map((m) => {
    const got = modelBaseName(m.name);
    const span = yearSpan(m.from, m.to);
    const dist = !year ? 0 : year < span.start ? span.start - year : year > span.end ? year - span.end : 0;
    let score = 0;
    if (got.length === want.length) score += 30;
    else score += 10;
    if (bodyHint && got.includes(bodyHint)) score += 40;
    if (dist === 0) score += 10;
    else score -= Math.min(dist, 20);
    return { m, score, start: span.start || 0, length: got.length };
  }).sort((a, b) => b.score - a.score || b.start - a.start || a.length - b.length || a.m.name.length - b.m.name.length);
  return scored[0]?.m || candidates[0];
}

function pickType(types: TypeEntry[], year: number, engine: string, fuel: string): { type: TypeEntry | null; score: number } {
  if (!types.length) return { type: null, score: 0 };
  const ours = parseOurEngine(engine);
  const engineUpper = clean(engine).toUpperCase();
  const fuelText = clean(fuel).toLowerCase();
  const wantsDiesel = /diesel/.test(fuelText) || /\b(TDI|DCI|CDTI|HDI|BLUEHDI|CRDI|TDCI|JTDM|JTD|D4D|CDI)\b/i.test(engineUpper);
  const wantsPetrol = /petrol|hybrid/.test(fuelText) || /\b(TSI|TFSI|MPI|GTI|GTE|ECOBOOST|PURETECH|TCE|VVT|VTEC)\b/i.test(engineUpper);

  const yearFiltered = year ? types.filter((t) => inYear(typeYearSpan(t.years), year)) : types;
  const pool = yearFiltered.length ? yearFiltered : types;

  let best: TypeEntry | null = null;
  let bestScore = -1;
  for (const t of pool) {
    let score = 0;
    const thp = Number(t.hp || 0);
    const tcc = Number(t.cc || 0);
    if (ours.hp && thp) {
      const hpDiff = Math.abs(ours.hp - thp);
      if (hpDiff === 0) score += 30;
      else if (hpDiff <= 3) score += 8;
      else if (hpDiff <= 10) score += 3;
      score -= Math.min(hpDiff, 100) * 0.15;
    }
    if (ours.cc && tcc) {
      const diff = Math.abs(ours.cc - tcc);
      if (diff <= 20) score += 20;
      else if (diff <= 100) score += 10;
      else if (diff <= 200) score += 4;
    }
    if (ours.codes.some((c) => engineUpper.includes(c) && (t.code || "").toUpperCase() === c)) score += 25;
    if (t.code && engineUpper.includes(t.code.toUpperCase()) && t.code.length >= 3) score += 25;
    const typeDiesel = /\b(TDI|DCI|CDTI|HDI|BLUEHDI|D4D|CRDI|TDCI|JTDM|JTD|CDI|GTD)\b/i.test(t.name);
    const typePetrol = /\b(TSI|TFSI|MPI|GTI|GTE|ECOBOOST|PURETECH|TCE|VVT|VTEC)\b/i.test(t.name);
    if (wantsDiesel && typeDiesel) score += 15;
    if (wantsDiesel && typePetrol && !typeDiesel) score -= 15;
    if (wantsPetrol && typePetrol && !typeDiesel) score += 8;
    if (wantsPetrol && typeDiesel) score -= 15;
    if (yearFiltered.length) score += 5;
    if (score > bestScore) { bestScore = score; best = t; }
  }
  return { type: best, score: bestScore };
}

function extractOeNumbers(html: string): string[] {
  const text = htmlToText(html);
  const re = /OE number:\s*([0-9A-Za-z][0-9A-Za-z .\-\/]{3,35}?)\s*;/g;
  const seen = new Set<string>();
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const value = clean(m[1]);
    if (value.length < 5 || value.length > 32) continue;
    if (!/[0-9]/.test(value)) continue;
    if (!/^[0-9A-Za-z][0-9A-Za-z .\-\/]*$/.test(value)) continue;
    const key = value.toUpperCase().replace(/[^0-9A-Z]/g, "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= 12) break;
  }
  return out;
}

function unavailable(reason: string): OemLookupResult {
  return { ok: true, available: false, reason, rows: [], match: null };
}

export async function lookupOemParts(
  make: string,
  model: string,
  year: number,
  engine: string,
  fuel: string,
): Promise<OemLookupResult> {
  const brandId = BRAND_IDS[clean(make)];
  if (!brandId) return unavailable("make_not_in_catalogue");

  // The Vauxhall brand page is empty in the aftermarket catalogue; the same
  // models sit under Opel, so use that as a fallback for Vauxhall.
  const brandIds = [brandId];
  if (/^vauxhall$/i.test(clean(make)) && !brandIds.includes(561)) brandIds.push(561);

  let models: ModelEntry[] = [];
  let chosenModel: ModelEntry | null = null;
  for (const id of brandIds) {
    const modelsRes = await fetchPage(CATALOG + "?st=20&l=" + encodeURIComponent(b64(`brand_id==${id}`)) + "&lang=en");
    if (!modelsRes.ok) return unavailable(`source_error:${modelsRes.status}:${modelsRes.error || ""}`.slice(0, 180));
    models = parseModels(modelsRes.text);
    chosenModel = pickModel(models, model, year, engine);
    if (chosenModel) break;
  }
  if (!chosenModel) return unavailable("model_not_found");

  const typesRes = await fetchPage(BASE + chosenModel.href);
  if (!typesRes.ok) return unavailable(`source_error:${typesRes.status}:${typesRes.error || ""}`.slice(0, 180));
  const types = parseTypes(typesRes.text);
  const picked = pickType(types, year, engine, fuel);
  const chosenType = picked.type;
  if (!chosenType) return unavailable("engine_not_found");
  if (clean(engine) && picked.score < 4) return unavailable("engine_not_matched");

  const baseLink = decodeLink(chosenType.href);
  if (!baseLink) return unavailable("source_error");

  // Fetch the part-group pages one at a time. Catcar throttles parallel requests
  // from Cloudflare, so a short pause and a per-page timeout keeps the lookup
  // useful even when one heavy page is slow.
  const requestedGroups = GROUPS;
  const pages: Array<{ group: { name: string; id: number }; url: string; res: { ok: boolean; status: number; text: string; error?: string } }> = [];
  let failed = 0;
  for (const group of requestedGroups) {
    const link = b64(baseLink + `||spare_id==${group.id}`);
    const url = CATALOG + "?st=50&l=" + encodeURIComponent(link) + "&lang=en";
    const res = await fetchPage(url, 12000);
    pages.push({ group, url, res });
    failed = res.ok ? 0 : failed + 1;
    if (failed >= 2) break;
    await new Promise((r) => setTimeout(r, 150));
  }

  const mspan = yearSpan(chosenModel.from, chosenModel.to);
  const tspan = typeYearSpan(chosenType.years);
  const match: OemMatch = {
    brand: clean(make),
    modelSeries: chosenModel.name,
    modelYears: [mspan.start || "", mspan.end === 9999 ? "" : mspan.end].filter(Boolean).join("–"),
    engineType: chosenType.name,
    engineCode: chosenType.code,
    engineYears: [tspan.start || "", tspan.end === 9999 ? "" : tspan.end].filter(Boolean).join("–"),
    hp: chosenType.hp,
    cc: chosenType.cc,
  };

  const rows: OemRow[] = [];
  for (const { group, url, res } of pages) {
    if (!res.ok) continue;
    const numbers = extractOeNumbers(res.text);
    if (!numbers.length) continue;
    rows.push({
      name: group.name,
      category: group.name,
      engine: [chosenType.code, chosenType.hp ? chosenType.hp + " hp" : "", chosenType.cc ? chosenType.cc + " cc" : ""].filter(Boolean).join(" · "),
      year: [tspan.start || "", tspan.end === 9999 ? "" : tspan.end].filter(Boolean).join("–"),
      partNumber: numbers.join(" / "),
      note: numbers.length > 1
        ? "OE cross-references listed for this part by aftermarket suppliers. Check position and VIN."
        : "OE cross-reference listed for this part by aftermarket suppliers. Check by VIN.",
      source: SOURCE_NAME,
      sourceUrl: url,
      checked: CHECKED_DATE,
    });
  }

  return { ok: true, available: rows.length > 0, reason: rows.length ? undefined : "no_oe_numbers", rows, match };
}
