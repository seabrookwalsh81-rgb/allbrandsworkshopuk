// Cloudflare Worker: serves static assets and the online OEM lookup API.
import { CHECKED_DATE, lookupOemParts, SOURCE_NAME, SOURCE_URL } from "./supabase/functions/oem-lookup/catcar.ts";

const CACHE_ORIGIN = "https://oem-cache.allbrandsworkshopuk.internal";
const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

function clean(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function norm(value) {
  return clean(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

async function handleOem(url) {
  const make = clean(url.searchParams.get("make"));
  const model = clean(url.searchParams.get("model"));
  const yearRaw = clean(url.searchParams.get("year"));
  const year = yearRaw ? Number(yearRaw) : 0;
  const engine = clean(url.searchParams.get("engine"));
  const fuel = clean(url.searchParams.get("fuel"));
  const force = url.searchParams.get("force") === "1";

  if (!make || !model) return json({ ok: false, error: "make and model are required" }, 400);
  if (yearRaw && (!Number.isInteger(year) || year < 1900 || year > 2100)) {
    return json({ ok: false, error: "year must be a 4-digit year" }, 400);
  }

  const key = [norm(make), norm(model), year || "", norm(engine), norm(fuel)].join("|");
  const cacheKey = new Request(`${CACHE_ORIGIN}/${encodeURIComponent(key)}`, { method: "GET" });
  let cache = null;
  try {
    cache = caches.default;
    if (!force) {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const data = await hit.json().catch(() => null);
        if (data) return json({ ...data, cached: true });
      }
    }
  } catch {
    cache = null;
  }

  const result = await lookupOemParts(make, model, year, engine, fuel);
  if (String(result.reason || "").startsWith("source_error")) {
    return json({ ok: false, error: "source_error", detail: result.reason }, 502);
  }

  const payload = {
    ok: true,
    available: result.available,
    reason: result.reason,
    rows: result.rows,
    match: result.match || null,
    source: SOURCE_NAME,
    sourceUrl: SOURCE_URL,
    checked: CHECKED_DATE,
  };

  if (cache && !String(result.reason || "").startsWith("source_error")) {
    try {
      const ttl = result.available ? 604800 : 86400;
      await cache.put(cacheKey, new Response(JSON.stringify(payload), {
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${ttl}` },
      }));
    } catch {
      // Cache is an optimisation only.
    }
  }

  return json({ ...payload, cached: false });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/oem") {
      if (request.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
      if (request.method !== "GET" && request.method !== "POST") return json({ ok: false, error: "method not allowed" }, 405);
      try {
        return await handleOem(url);
      } catch (err) {
        return json({ ok: false, error: String(err && err.message || err) }, 500);
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
  },
};
