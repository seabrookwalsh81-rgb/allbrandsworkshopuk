// Charm.li repair guide + wiring diagram cache endpoint.
//
// GET/POST params:
//   make   (required) e.g. "Ford"
//   model  (required) e.g. "Focus"
//   year   (required) e.g. 2010
//   path   (optional) sub-page path relative to the charm.li model root,
//          e.g. "Repair and Diagnosis/Maintenance/Drive Belt/"
//   force  (optional) "1"/true to bypass the cache
//
// Returns cached pages from public.charm_guides when available. On a miss it
// fetches charm.li politely (rate-limited), copies diagram images into the
// public "diagrams" Storage bucket, rewrites <img> srcs to those stored files,
// caches the page and returns it. When charm.li does not cover the vehicle
// (charm.li is 1982-2013 only, US market biased) it returns a fallback block
// built from the free AutoTools public API, cached in public.charm_fallbacks.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  cleanSpaces,
  encodeCharmPath,
  matchCharmMake,
  matchCharmModel,
  normKey,
  normalizeSubPath,
  parseCharmMakes,
  parseCharmPage,
  parseCharmYears,
  parseYearModels,
  safeDecode,
} from "./charm.ts";

const CHARM_BASE = "https://charm.li";
const AUTOTOOLS_BASE = "https://autotools.brightcoding.dev";
const BUCKET = "diagrams";
const USER_AGENT =
  "AllBrandsWorkshopUK/1.0 (cached service manual archive; +https://allbrandsworkshopuk.elegant-drip.workers.dev)";

const MIN_CHARM_GAP_MS = Number(Deno.env.get("CHARM_MIN_GAP_MS") ?? "1200");
const IMAGE_GAP_MS = Number(Deno.env.get("CHARM_IMAGE_GAP_MS") ?? "250");
const MAX_IMAGES = Number(Deno.env.get("CHARM_MAX_IMAGES") ?? "24");
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const TIME_BUDGET_MS = Number(Deno.env.get("CHARM_TIME_BUDGET_MS") ?? "45000");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// --- Polite fetch queue -----------------------------------------------------
// Every charm.li request in this isolate waits until MIN_CHARM_GAP_MS has
// passed since the previous one, and is retried on 429/502/503.
let queue: Promise<void> = Promise.resolve();
let lastAt = 0;

function politeFetch(url: string, minGap = MIN_CHARM_GAP_MS, accept = "text/html,application/xhtml+xml,*/*"): Promise<Response> {
  const run = queue.then(async () => {
    const wait = Math.max(0, lastAt + minGap - Date.now());
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastAt = Date.now();
    return await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: accept, "Accept-Language": "en-GB,en;q=0.9" },
      redirect: "follow",
    });
  });
  queue = run.then(() => {}, () => {});
  return run;
}

async function politeFetchRetry(url: string, minGap = MIN_CHARM_GAP_MS): Promise<Response> {
  let res = await politeFetch(url, minGap);
  for (let attempt = 0; attempt < 2; attempt++) {
    if (![429, 502, 503, 504].includes(res.status)) break;
    const retryAfter = Number(res.headers.get("retry-after") || "0");
    const wait = retryAfter > 0 ? Math.min(retryAfter * 1000, 15000) : 3000 * (attempt + 1);
    await new Promise((r) => setTimeout(r, wait));
    res = await politeFetch(url, minGap);
  }
  return res;
}

async function fetchJson(url: string, timeoutMs = 12000): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = String(error.message || "").toLowerCase();
  return error.code === "42P01" || error.code === "PGRST205" || msg.includes("does not exist") || msg.includes("schema cache");
}

// --- Cache helpers ----------------------------------------------------------
// deno-lint-ignore no-explicit-any
function rowResponse(row: any, cached: boolean) {
  return {
    ok: true,
    cached,
    available: true,
    make: row.make,
    model: row.model,
    year: row.year,
    path: row.path || "",
    title: row.title || "",
    html: row.html || "",
    sections: Array.isArray(row.sections) ? row.sections : [],
    images: Array.isArray(row.images) ? row.images : [],
    resolved: row.charm_model_path
      ? {
        charmMake: row.charm_make,
        charmYear: row.charm_year,
        charmModelPath: row.charm_model_path,
        charmModelLabel: row.charm_model_label,
      }
      : null,
    sourceUrl: row.source_url || null,
    fetchedAt: row.fetched_at || null,
  };
}

// --- Vehicle mapping --------------------------------------------------------
async function resolveMapping(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  make: string,
  model: string,
  year: number,
  force: boolean,
) {
  const makeNorm = normKey(make);
  const modelNorm = normKey(model);
  if (!force) {
    const { data, error } = await supabase
      .from("charm_vehicle_map")
      .select("*")
      .eq("make_norm", makeNorm)
      .eq("model_norm", modelNorm)
      .eq("year", year)
      .maybeSingle();
    if (isMissingTable(error)) return { ok: false, reason: "migration_required", detail: String(error?.message || "") };
    if (data) return { ok: true, ...data, cachedMap: true };
  }

  const rootRes = await politeFetchRetry(CHARM_BASE + "/");
  if (!rootRes.ok) return { ok: false, reason: "charm_unavailable", detail: `charm.li returned HTTP ${rootRes.status}` };
  const makes = parseCharmMakes(await rootRes.text());
  const charmMake = matchCharmMake(make, makes);
  if (!charmMake) {
    return { ok: false, reason: "make_not_available", detail: `charm.li has no manual directory for ${make}` };
  }

  const makeRes = await politeFetchRetry(CHARM_BASE + "/" + charmMake.href);
  if (!makeRes.ok) return { ok: false, reason: "make_not_available", detail: `charm.li make page returned HTTP ${makeRes.status}` };
  const years = parseCharmYears(await makeRes.text());
  if (!years.includes(year)) {
    const span = years.length ? `${Math.min(...years)}-${Math.max(...years)}` : "1982-2013";
    return {
      ok: false,
      reason: "year_not_available",
      detail: `charm.li covers ${span} for ${charmMake.label}; ${year} is not available`,
    };
  }

  const yearUrl = CHARM_BASE + "/" + charmMake.href.replace(/\/$/, "") + "/" + year + "/";
  const yearRes = await politeFetchRetry(yearUrl);
  if (!yearRes.ok) return { ok: false, reason: "year_not_available", detail: `charm.li year page returned HTTP ${yearRes.status}` };
  const models = parseYearModels(await yearRes.text());
  const matched = matchCharmModel(model, models);
  if (!matched) {
    return { ok: false, reason: "model_not_found", detail: `No charm.li manual matches ${make} ${model} ${year}` };
  }

  const mapping = {
    make_norm: makeNorm,
    model_norm: modelNorm,
    year,
    charm_make: charmMake.label,
    charm_make_href: charmMake.href,
    charm_model_path: matched.path,
    charm_model_label: matched.label,
    score: matched.score,
  };
  const { error: mapErr } = await supabase
    .from("charm_vehicle_map")
    .upsert({ ...mapping, updated_at: new Date().toISOString() }, { onConflict: "make_norm,model_norm,year" });
  if (isMissingTable(mapErr)) return { ok: false, reason: "migration_required", detail: String(mapErr?.message || "") };
  return { ok: true, ...mapping };
}

// --- Image caching ----------------------------------------------------------
async function cacheImages(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  html: string,
  originals: string[],
) {
  const startedAt = Date.now();
  const records: Record<string, unknown>[] = [];
  const replaced = new Map<string, string>();
  let budgetHit = false;

  for (const original of originals) {
    if (records.length >= MAX_IMAGES || Date.now() - startedAt > TIME_BUDGET_MS) {
      budgetHit = true;
      break;
    }
    const absUrl = /^https?:\/\//i.test(original)
      ? original
      : CHARM_BASE + (original.startsWith("/") ? "" : "/") + original;
    if (!absUrl.startsWith(CHARM_BASE + "/images/")) continue;
    try {
      const res = await politeFetchRetry(absUrl, IMAGE_GAP_MS);
      if (!res.ok) {
        replaced.set(original, absUrl);
        records.push({ original, url: absUrl, stored: null, bytes: 0, contentType: "", error: `HTTP ${res.status}` });
        continue;
      }
      const contentType = (res.headers.get("content-type") || "image/jpeg").split(";")[0].trim().toLowerCase();
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength > MAX_IMAGE_BYTES) {
        replaced.set(original, absUrl);
        records.push({ original, url: absUrl, stored: null, bytes: bytes.byteLength, contentType, error: "too_large" });
        continue;
      }
      const digest = await crypto.subtle.digest("SHA-1", bytes);
      const hash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
      const ext = contentType.includes("png") ? "png"
        : contentType.includes("webp") ? "webp"
        : contentType.includes("gif") ? "gif"
        : contentType.includes("svg") ? "svg"
        : "jpg";
      const storedPath = `charm/${hash.slice(0, 24)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(storedPath, bytes, { contentType, upsert: true });
      if (upErr) {
        replaced.set(original, absUrl);
        records.push({ original, url: absUrl, stored: null, bytes: bytes.byteLength, contentType, error: upErr.message });
        continue;
      }
      const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(storedPath);
      const publicUrl = pub?.publicUrl || `${Deno.env.get("SUPABASE_URL")}/storage/v1/object/public/${BUCKET}/${storedPath}`;
      replaced.set(original, publicUrl);
      records.push({ original, stored: storedPath, url: publicUrl, contentType, bytes: bytes.byteLength });
    } catch (err) {
      replaced.set(original, absUrl);
      records.push({ original, url: absUrl, stored: null, error: err instanceof Error ? err.message : String(err) });
    }
  }

  let outHtml = html;
  for (const [original, url] of replaced) {
    if (url && url !== original) outHtml = outHtml.split(original).join(url);
  }
  return { html: outHtml, images: records, imagesSkipped: budgetHit };
}

// --- AutoTools fallback -----------------------------------------------------
const AT_BRAND_ALIASES: Record<string, string> = {
  vw: "Volkswagen",
  volkswagen: "Volkswagen",
  mercedesbenz: "Mercedes-Benz",
  mercedes: "Mercedes-Benz",
  vauxhall: "Opel",
  opel: "Opel",
  chevy: "Chevrolet",
  chevrolet: "Chevrolet",
};

function autoToolsBrand(make: string): string {
  const key = normKey(make);
  return AT_BRAND_ALIASES[key] || cleanSpaces(make);
}

function modelTokens(value: string): string[] {
  return String(value ?? "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((t) => t.length >= 2);
}

function rowMatchesModel(model: string, rowModel: string | null | undefined): boolean {
  const req = modelTokens(model);
  if (!req.length) return false;
  const row = modelTokens(String(rowModel ?? ""));
  if (!row.length) return false;
  return req.some((t) => row.includes(t)) || row.some((t) => req.includes(t));
}

async function buildFallback(make: string, model: string, year: number) {
  const brand = autoToolsBrand(make);
  const brandKey = normKey(brand);
  const oil: Record<string, unknown>[] = [];
  const torque: Record<string, unknown>[] = [];
  const parts: Record<string, unknown>[] = [];
  let vehicle: Record<string, unknown> | null = null;
  const notes: string[] = [];

  // Oil capacities / oil filter
  const oilRaw = await fetchJson(`${AUTOTOOLS_BASE}/api/oil-specs?brand=${encodeURIComponent(brand)}`);
  if (Array.isArray(oilRaw)) {
    const brandRows = oilRaw.filter((r) => normKey(r?.brand) === brandKey);
    const matched = brandRows.filter((r) => rowMatchesModel(model, r?.model));
    for (const r of (matched.length ? matched : brandRows.slice(0, 6))) {
      oil.push({
        engine: r.engine || "",
        model: r.model || "",
        oilCapacityL: r.oil_qty_l ?? null,
        viscosity: r.viscosity ?? null,
        oilFilter: r.oil_filter ?? null,
        intervalKm: r.interval_km ?? null,
        note: r.note ?? null,
        modelMatch: matched.length > 0,
      });
    }
  } else notes.push("AutoTools oil-specs unavailable");

  // Torque specs
  const torqueRaw = await fetchJson(`${AUTOTOOLS_BASE}/api/torque-specs?brand=${encodeURIComponent(brand)}`);
  const torqueSpecs = Array.isArray((torqueRaw as { specs?: unknown[] })?.specs)
    ? ((torqueRaw as { specs: Record<string, unknown>[] }).specs)
    : [];
  if (torqueSpecs.length) {
    const matched = torqueSpecs.filter((r) => rowMatchesModel(model, String(r?.model ?? "")));
    const chosen = (matched.length ? matched : torqueSpecs.filter((r) => normKey(r?.brand) === brandKey)).slice(0, 16);
    for (const r of chosen) {
      torque.push({
        component: r.component_label || r.component || "",
        model: r.model || "",
        engine: r.engine ?? null,
        torqueNm: r.torque_nm ?? null,
        torqueLbFt: r.torque_lbft ?? null,
        note: r.note ?? null,
        modelMatch: matched.length > 0,
      });
    }
  } else notes.push("AutoTools torque-specs unavailable");

  // Consumable part numbers via vehicle search (try without the year first: the
  // AutoTools search index matches make/model names best, e.g. "volkswagen golf")
  let candidates: Record<string, unknown>[] = [];
  for (const q of [`${make} ${model}`, `${make} ${model} ${year}`]) {
    const searchRaw = await fetchJson(
      `${AUTOTOOLS_BASE}/api/vehicles/search?q=${encodeURIComponent(q)}&per_page=8`,
    );
    const found = Array.isArray((searchRaw as { data?: unknown[] })?.data)
      ? ((searchRaw as { data: Record<string, unknown>[] }).data)
      : [];
    if (found.length) { candidates = found; break; }
  }
  if (candidates.length) {
    const wantedBrand = normKey(make);
    let best = candidates.find((c) => normKey(c?.make) === wantedBrand && rowMatchesModel(model, String(c?.model ?? ""))) ||
      candidates.find((c) => rowMatchesModel(model, String(c?.model ?? ""))) ||
      null;
    if (best) {
      // Prefer nearest year when the search returned several years
      const sameModel = candidates.filter((c) => normKey(c?.make) === normKey(best?.make) && normKey(c?.model) === normKey(best?.model));
      sameModel.sort((a, b) => Math.abs(Number(a?.year ?? year) - year) - Math.abs(Number(b?.year ?? year) - year));
      best = sameModel[0] || best;
      const apiUrl = String(best?.api_url || "").replace(/\/+$/, "");
      vehicle = {
        id: apiUrl ? apiUrl.split("/").pop() : null,
        make: best?.make ?? null,
        model: best?.model ?? null,
        year: best?.year ?? null,
        trim: best?.trim ?? null,
        engine: best?.engine ?? null,
        fuelType: best?.fuel_type ?? null,
        apiUrl: apiUrl || null,
      };
      if (/^https:\/\/autotools\.brightcoding\.dev\/api\/vehicles\/\d+$/.test(apiUrl)) {
        const partsRaw = await fetchJson(`${apiUrl}/parts`);
        const items = (partsRaw as { data?: { items?: { items?: unknown[] } } })?.data?.items?.items;
        if (Array.isArray(items)) {
          for (const it of items.slice(0, 20)) {
            const row = it as Record<string, unknown>;
            parts.push({
              category: row.category_label || row.category || "",
              name: row.name || "",
              partNumber: row.part_number ?? null,
              notes: row.notes ?? null,
              source: row.source ?? null,
            });
          }
        }
        // Vehicle-specific oil data from AutoTools /oil (when present)
        if (!oil.some((r) => r.modelMatch)) {
          const oilV = await fetchJson(`${apiUrl}/oil`);
          const vOils = (oilV as { data?: { items?: { oils?: unknown[] } } })?.data?.items?.oils;
          if (Array.isArray(vOils)) {
            for (const o of vOils.slice(0, 3)) {
              const row = o as Record<string, unknown>;
              oil.push({
                engine: best?.engine ?? "",
                model: `${best?.make ?? ""} ${best?.model ?? ""} ${best?.year ?? ""}`.trim(),
                oilCapacityL: row.capacity_l ?? row.capacity_with_filter_l ?? row.capacity_dry_l ?? null,
                viscosity: row.viscosity ?? null,
                oilFilter: null,
                intervalKm: row.interval_km ?? row.interval ?? null,
                note: [row.manufacturer_spec, row.capacity_note].filter(Boolean).join(" \u00b7 ") || null,
                modelMatch: true,
                source: "vehicle",
              });
            }
          }
        }
      }
    }
  }

  const payload = {
    oil,
    torque,
    parts,
    vehicle,
    notes,
    source: "AutoTools",
    attribution: "Data from the free AutoTools public API",
    docs: "https://autotools.brightcoding.dev/docs",
  };
  return payload;
}

async function getFallback(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  make: string,
  model: string,
  year: number,
  reason: string,
  force: boolean,
) {
  const makeNorm = normKey(make);
  const modelNorm = normKey(model);
  const key = `${makeNorm}|${modelNorm}|${year}`;
  if (!force) {
    const { data, error } = await supabase.from("charm_fallbacks").select("*").eq("key", key).maybeSingle();
    if (isMissingTable(error)) return { ok: false, reason: "migration_required", detail: String(error?.message || "") };
    if (data) return { ok: true, cached: true, payload: data.payload, reason: data.reason || reason };
  }
  const payload = await buildFallback(make, model, year);
  const { error: saveErr } = await supabase.from("charm_fallbacks").upsert(
    {
      key,
      make,
      model,
      year,
      reason,
      payload,
      fetched_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
  if (isMissingTable(saveErr)) return { ok: false, reason: "migration_required", detail: String(saveErr?.message || "") };
  return { ok: true, cached: false, payload, reason };
}

function fallbackResponse(
  make: string,
  model: string,
  year: number,
  path: string,
  reason: string,
  detail: string,
  payload: unknown,
  cached: boolean,
  stored: boolean,
) {
  return {
    ok: true,
    cached,
    stored,
    available: false,
    fallback: true,
    make,
    model,
    year,
    path,
    reason,
    message:
      "charm.li has no repair manual for this vehicle (charm.li covers 1982-2013 only and is US-market biased). Showing available torque specs, oil capacities and consumable part numbers from the AutoTools public API instead.",
    detail,
    data: payload,
    source: "AutoTools",
  };
}

// --- Request handler --------------------------------------------------------
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      return json({ ok: false, error: "Missing Supabase env vars" }, 500);
    }
    const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const url = new URL(req.url);
    let body: Record<string, unknown> = {};
    if (req.method === "POST") body = await req.json().catch(() => ({}));
    const query = Object.fromEntries(url.searchParams.entries());
    const p = { ...query, ...body };

    const make = cleanSpaces(String(p.make ?? ""));
    const model = cleanSpaces(String(p.model ?? ""));
    const year = Number(p.year ?? 0);
    const subPathRaw = String(p.path ?? "");
    const force = p.force === true || p.force === "1" || p.force === "true";

    if (!make || !model || !Number.isInteger(year) || year < 1900 || year > 2100) {
      return json({ ok: false, error: "make, model and a 4-digit year are required" }, 400);
    }

    const path = normalizeSubPath(subPathRaw);
    const pathKey = normKey(path);
    const makeNorm = normKey(make);
    const modelNorm = normKey(model);

    // 1. Return a cached charm.li page when we have one.
    if (!force) {
      const { data, error } = await supabase
        .from("charm_guides")
        .select("*")
        .eq("make_norm", makeNorm)
        .eq("model_norm", modelNorm)
        .eq("year", year)
        .eq("path_key", pathKey)
        .maybeSingle();
      if (isMissingTable(error)) {
        return json({
          ok: false,
          error: "migration_required",
          message: "Run supabase/migrations/20261231090000_charm_repair_guides.sql in the Supabase SQL editor first.",
          detail: String(error?.message || ""),
        }, 503);
      }
      if (data && data.html) return json(rowResponse(data, true));
    }

    // 2. Resolve the charm.li directory for make/year/model (cached in charm_vehicle_map).
    const mapping = await resolveMapping(supabase, make, model, year, force);
    if (!mapping.ok) {
      if (mapping.reason === "migration_required") {
        return json({
          ok: false,
          error: "migration_required",
          message: "Run supabase/migrations/20261231090000_charm_repair_guides.sql in the Supabase SQL editor first.",
          detail: mapping.detail,
        }, 503);
      }
      // 3. Not covered by charm.li -> AutoTools fallback (cached in charm_fallbacks).
      const fb = await getFallback(supabase, make, model, year, mapping.reason, force);
      if (!fb.ok) {
        return json({ ok: false, error: fb.reason, detail: fb.detail }, 503);
      }
      return json(
        fallbackResponse(make, model, year, path, mapping.reason, mapping.detail || "", fb.payload, fb.cached, true),
      );
    }

    // 4. Fetch the requested charm.li page politely.
    const pageUrl = CHARM_BASE + "/" + encodeCharmPath(mapping.charm_model_path) + "/" +
      (path ? encodeCharmPath(path) + "/" : "");
    const pageRes = await politeFetchRetry(pageUrl);
    if (pageRes.status === 404) {
      return json({ ok: false, error: "page_not_found", message: "That sub-page does not exist on charm.li", path, url: pageUrl }, 404);
    }
    if (!pageRes.ok) {
      return json({ ok: false, error: "charm_fetch_failed", status: pageRes.status, path, url: pageUrl }, 502);
    }
    const rawHtml = await pageRes.text();

    // 5. Parse, sanitise, rewrite links and cache diagram images into Storage.
    const parsed = parseCharmPage(rawHtml, { modelPath: mapping.charm_model_path, currentPath: path });
    const cachedImgs = await cacheImages(supabase, parsed.html, parsed.images);

    const now = new Date().toISOString();
    const row = {
      make,
      model,
      year,
      path,
      path_key: pathKey,
      make_norm: makeNorm,
      model_norm: modelNorm,
      vehicle_key: `${makeNorm}|${modelNorm}|${year}`,
      charm_make: mapping.charm_make,
      charm_year: year,
      charm_model_path: mapping.charm_model_path,
      charm_model_label: mapping.charm_model_label,
      title: parsed.title,
      html: cachedImgs.html,
      sections: parsed.sections,
      images: cachedImgs.images,
      source_url: pageUrl,
      fetched_at: now,
      updated_at: now,
    };
    const { error: saveErr } = await supabase
      .from("charm_guides")
      .upsert(row, { onConflict: "make_norm,model_norm,year,path_key" });
    if (isMissingTable(saveErr)) {
      return json({
        ok: false,
        error: "migration_required",
        message: "Run supabase/migrations/20261231090000_charm_repair_guides.sql in the Supabase SQL editor first.",
        detail: String(saveErr?.message || ""),
      }, 503);
    }

    return json({
      ...rowResponse(row, false),
      stored: !saveErr,
      imagesSkipped: cachedImgs.imagesSkipped,
      ...(saveErr ? { warning: `Page fetched but not cached: ${saveErr.message}` } : {}),
    });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : "Unexpected error" }, 500);
  }
});
