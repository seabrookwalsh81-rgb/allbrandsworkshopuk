// Online OEM part-number lookup for the vehicle Parts tab.
//
// GET/POST params:
//   make    (required) e.g. "Audi"
//   model   (required) e.g. "A1"
//   year    (optional) e.g. 2019
//   engine  (optional) e.g. "1.0L 25 TFSI 5MT FWD (95 HP)"
//   fuel    (optional) e.g. "Petrol"
//   force   (optional) "1"/true to bypass the cache
//
// Resolves make -> model series -> engine type in the Catcar.info aftermarket
// catalogue and returns OE numbers for common service-part groups. Successful
// and settled lookups are cached in public.oem_part_cache.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CHECKED_DATE, lookupOemParts, SOURCE_NAME, SOURCE_URL } from "./catcar.ts";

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

function clean(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function norm(value: unknown): string {
  return clean(value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return json({ ok: false, error: "Missing Supabase env vars" }, 500);
    const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const url = new URL(req.url);
    let body: Record<string, unknown> = {};
    if (req.method === "POST") body = await req.json().catch(() => ({}));
    const query = Object.fromEntries(url.searchParams.entries());
    const p = { ...query, ...body };

    const make = clean(p.make);
    const model = clean(p.model);
    const yearRaw = clean(p.year);
    const year = yearRaw ? Number(yearRaw) : 0;
    const engine = clean(p.engine);
    const fuel = clean(p.fuel);
    const force = p.force === true || p.force === "1" || p.force === "true";

    if (!make || !model) return json({ ok: false, error: "make and model are required" }, 400);
    if (yearRaw && (!Number.isInteger(year) || year < 1900 || year > 2100)) {
      return json({ ok: false, error: "year must be a 4-digit year" }, 400);
    }

    const cacheKey = [norm(make), norm(model), year || "", norm(engine)].join("|");

    type Cached = {
      ok: boolean;
      available: boolean;
      reason?: string;
      rows: unknown[];
      match?: unknown;
      source: string;
      sourceUrl: string;
      checked: string;
    };

    if (!force) {
      const { data, error } = await supabase
        .from("oem_part_cache")
        .select("payload")
        .eq("cache_key", cacheKey)
        .maybeSingle();
      if (!error && data?.payload) {
        const payload = data.payload as Cached;
        return json({ ...payload, cached: true });
      }
    }

    const result = await lookupOemParts(make, model, year, engine, fuel);
    const payload: Cached = {
      ok: true,
      available: result.available,
      reason: result.reason,
      rows: result.rows,
      match: result.match || null,
      source: SOURCE_NAME,
      sourceUrl: SOURCE_URL,
      checked: CHECKED_DATE,
    };

    // Cache settled answers (including "no catalogue match"), but not temporary
    // network errors, so a later visit can retry the online source.
    const settled = !String(result.reason || "").startsWith("source_error");
    let stored = false;
    let storeError = "";
    if (settled) {
      const { error: saveErr } = await supabase
        .from("oem_part_cache")
        .upsert({ cache_key: cacheKey, payload }, { onConflict: "cache_key" });
      stored = !saveErr;
      if (saveErr) storeError = String(saveErr.message || saveErr.code || "cache write failed").slice(0, 180);
    }

    return json({ ...payload, cached: false, stored, ...(storeError ? { storeError } : {}) });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : "Unexpected error" }, 500);
  }
});
