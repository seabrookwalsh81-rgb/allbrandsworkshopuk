import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function normalizeVrm(input: string): string {
  return (input || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function parseYear(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const match = dateStr.match(/^(\d{4})/);
  return match ? Number(match[1]) : null;
}

// DVLA Vehicle Enquiry Service does not return the model name.
// IsItAGoodCar's free anonymous API reads the model from the DVSA MOT record.
// This is optional: if the call fails or is rate limited, the DVLA result still works.
async function lookupModelFromMot(vrm: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(
      `https://api.isitagoodcar.com/api/v1/vehicles/${encodeURIComponent(vrm)}/`,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "allbrandsworkshopuk-vrm/1.0",
        },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const vehicle = data?.vehicle || {};
    const model = String(vehicle.model || "").trim();
    if (!model) return null;
    return {
      make: String(vehicle.make || "").trim(),
      model,
      source: "IsItAGoodCar anonymous API (model from DVSA MOT record)",
      sourceUrl: "https://isitagoodcar.com/developers",
      checked: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    // Keys copied from an email can carry spaces, quotes or a newline.
    const dvlaApiKey = (Deno.env.get("DVLA_API_KEY") || "")
      .trim()
      .replace(/^["']|["']$/g, "")
      .trim();

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: "Missing Supabase env vars" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const vrmNormalized = normalizeVrm(body?.vrm ?? "");
    const forceRefresh = Boolean(body?.forceRefresh);
    const mockMode =
      Deno.env.get("DVLA_MOCK_MODE") === "true" || Boolean(body?.mockDvla);

    if (!vrmNormalized) {
      return new Response(JSON.stringify({ error: "Valid vrm is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    let dvlaPayload: Record<string, unknown> | null = null;
    let cacheHit = false;

    if (!forceRefresh) {
      const { data: cached, error: cacheErr } = await supabase
        .from("vrm_vehicles")
        .select("vrm_normalized, dvla_payload, updated_at")
        .eq("vrm_normalized", vrmNormalized)
        .maybeSingle();

      if (cacheErr) throw cacheErr;

      if (cached?.dvla_payload) {
        const cachedPayload = cached.dvla_payload as Record<string, unknown>;
        // Demo/mock rows must never answer a real lookup.
        if (mockMode || cachedPayload._source === "dvla") {
          dvlaPayload = cachedPayload;
          cacheHit = true;
        }
      }
    }

    if (!dvlaPayload) {
      if (mockMode) {
        dvlaPayload = {
          registrationNumber: vrmNormalized,
          make: body?.mockMake ?? "MERCEDES-BENZ",
          fuelType: body?.mockFuelType ?? "PETROL",
          engineCapacity: body?.mockEngineCc ?? 2143,
          yearOfManufacture: body?.mockYear ?? 2016,
          monthOfFirstRegistration: body?.mockFirstReg ?? "2016-03",
          _source: "demo",
        };
      } else {
        if (!dvlaApiKey) {
          return new Response(JSON.stringify({ error: "Missing DVLA_API_KEY secret" }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const dvlaRes = await fetch(
          "https://driver-vehicle-licensing.api.gov.uk/vehicle-enquiry/v1/vehicles",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": dvlaApiKey,
            },
            body: JSON.stringify({ registrationNumber: vrmNormalized }),
          },
        );

        if (!dvlaRes.ok) {
          const text = await dvlaRes.text();
          let keyKind: string | undefined;
          if (dvlaRes.status === 401 || dvlaRes.status === 403) {
            // DVLA sends a test key and a live key. Probe the DVLA test service
            // to find out whether the saved key is the test key.
            try {
              const uatRes = await fetch(
                "https://uat.driver-vehicle-licensing.api.gov.uk/vehicle-enquiry/v1/vehicles",
                {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    "x-api-key": dvlaApiKey,
                  },
                  body: JSON.stringify({ registrationNumber: "AA19AAA" }),
                },
              );
              keyKind = uatRes.status === 401 || uatRes.status === 403
                ? "not_authorised"
                : "test";
            } catch {
              keyKind = undefined;
            }
          }
          return new Response(
            JSON.stringify({
              error: "DVLA lookup failed",
              status: dvlaRes.status,
              keyKind,
              details: text,
            }),
            {
              status: dvlaRes.status,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            },
          );
        }

        dvlaPayload = {
          ...((await dvlaRes.json()) as Record<string, unknown>),
          _source: "dvla",
        };
      }

    }

    let vehicleModel = (dvlaPayload?._third_party_model as Record<string, unknown> | undefined) ?? null;
    let modelChanged = false;
    if (!vehicleModel && !mockMode) {
      const found = await lookupModelFromMot(vrmNormalized);
      if (found) {
        vehicleModel = found;
        dvlaPayload = { ...(dvlaPayload || {}), _third_party_model: found };
        modelChanged = true;
      }
    }

    if (!cacheHit || modelChanged) {
      const { error: upsertErr } = await supabase
        .from("vrm_vehicles")
        .upsert(
          {
            vrm_normalized: vrmNormalized,
            dvla_payload: dvlaPayload,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "vrm_normalized" },
        );

      if (upsertErr) throw upsertErr;
    }

    const dvlaOut = Object.fromEntries(
      Object.entries(dvlaPayload || {}).filter(([k]) => !k.startsWith("_")),
    );
    const rawMake = String(dvlaOut?.make ?? "");
    const fuelType = (dvlaOut?.fuelType as string | null) ?? null;
    const engineCc =
      typeof dvlaOut?.engineCapacity === "number"
        ? dvlaOut.engineCapacity
        : null;
    const year =
      parseYear(dvlaOut?.monthOfFirstRegistration as string | null) ??
      parseYear(dvlaOut?.yearOfManufacture?.toString() ?? null);

    const { data: catalogue, error: rpcErr } = await supabase.rpc(
      "resolve_vrm_catalogue",
      {
        p_vrm: vrmNormalized,
        p_raw_make: rawMake,
        p_fuel_type: fuelType,
        p_engine_cc: engineCc,
        p_year: year,
      },
    );

    if (rpcErr) throw rpcErr;

    return new Response(
      JSON.stringify({
        vrm: vrmNormalized,
        cacheHit,
        mot: null,
        dvla: dvlaOut,
        vehicleModel,
        catalogue,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Unexpected error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
