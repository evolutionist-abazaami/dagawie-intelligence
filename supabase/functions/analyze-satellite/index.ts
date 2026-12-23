import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const DEFAULT_DAILY_LIMIT = 20;
// Supabase stops a function after 150 s; leave room to save the result.
const TOTAL_SERVICE_BUDGET_MS = 130_000;
const MIN_ATTEMPT_MS = 15_000;
// An attempt with a backup after it gets at most this long, so the backup still has time.
const ATTEMPT_WITH_BACKUP_MS = 95_000;

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" });
  }

  const authorization = req.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return jsonResponse(401, { error: "Authentication required. Please sign in." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !supabaseAnonKey) {
    console.error("Supabase authentication configuration is missing");
    return jsonResponse(500, { error: "Satellite analysis service is not configured." });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return jsonResponse(401, { error: "Invalid or expired authentication token. Please sign in again." });
  }

  let requestBody: Record<string, unknown>;
  try {
    requestBody = await req.json();
  } catch {
    return jsonResponse(400, { error: "Request body must be valid JSON." });
  }

  // Keep usage inside the free hosting allowance: cap successful analyses per user per day.
  const dailyLimit = Number(Deno.env.get("DAGAWIE_DAILY_ANALYSIS_LIMIT") ?? DEFAULT_DAILY_LIMIT);
  if (Number.isFinite(dailyLimit) && dailyLimit > 0) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count, error: countError } = await supabase
      .from("analysis_results")
      .select("id", { count: "exact", head: true })
      .eq("user_id", data.user.id)
      .eq("event_type", "satellite_index_comparison")
      .gte("created_at", since);
    if (countError) {
      console.error("Could not check the daily analysis limit:", countError);
    } else if ((count ?? 0) >= dailyLimit) {
      return jsonResponse(429, {
        error: `You have reached today's limit of ${dailyLimit} satellite analyses. Please try again tomorrow.`,
      });
    }
  }

  // DAGAWIE_ANALYSIS_SERVICE_URL may list several services, comma-separated, in order of
  // preference. A later one is tried only if an earlier one is unreachable or fails on its side.
  const serviceUrls = (Deno.env.get("DAGAWIE_ANALYSIS_SERVICE_URL") ?? "")
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter((url) => {
      try {
        return new URL(url).protocol === "https:";
      } catch {
        return false;
      }
    });
  const serviceKey = Deno.env.get("DAGAWIE_ANALYSIS_SERVICE_KEY");
  if (serviceUrls.length === 0 || !serviceKey) {
    console.error("Satellite analysis service configuration is missing or not HTTPS");
    return jsonResponse(503, { error: "Satellite analysis service is not configured." });
  }

  const deadline = Date.now() + TOTAL_SERVICE_BUDGET_MS;
  let analysisResponse: Response | null = null;
  let lastFailure: "timeout" | "unreachable" | null = null;
  for (const [index, serviceUrl] of serviceUrls.entries()) {
    const remaining = deadline - Date.now();
    if (remaining < MIN_ATTEMPT_MS) break;
    const controller = new AbortController();
    const hasBackup = index < serviceUrls.length - 1;
    const timeout = setTimeout(() => controller.abort(), hasBackup ? Math.min(remaining, ATTEMPT_WITH_BACKUP_MS) : remaining);
    try {
      const response = await fetch(`${serviceUrl}/v1/analyze`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-dagawie-analysis-key": serviceKey,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
      const isJson = response.headers.get("content-type")?.includes("application/json") ?? false;
      // A sleeping or broken service answers with an HTML page or a 5xx: move on to the next one.
      if ((response.status >= 500 || !isJson) && hasBackup) {
        console.error(`Satellite service ${index + 1} failed with status ${response.status}; trying the next one`);
        await response.body?.cancel();
        lastFailure = "unreachable";
        continue;
      }
      analysisResponse = response;
      break;
    } catch (fetchError) {
      const timedOut = fetchError instanceof DOMException && fetchError.name === "AbortError";
      console.error(`Satellite service ${index + 1} ${timedOut ? "timed out" : "was unreachable"}:`, fetchError);
      lastFailure = timedOut ? "timeout" : "unreachable";
    } finally {
      clearTimeout(timeout);
    }
  }

  if (!analysisResponse) {
    return lastFailure === "timeout"
      ? jsonResponse(504, { error: "Satellite analysis exceeded the request time limit. Try a smaller area." })
      : jsonResponse(502, { error: "Could not reach the satellite analysis service." });
  }

  let analysis: Record<string, unknown>;
  try {
    const responseBody: unknown = await analysisResponse.json();
    if (typeof responseBody !== "object" || responseBody === null || Array.isArray(responseBody)) {
      throw new Error("Unexpected response format");
    }
    analysis = responseBody as Record<string, unknown>;
  } catch (parseError) {
    console.error("Satellite analysis service returned invalid JSON:", parseError);
    return jsonResponse(502, { error: "Satellite analysis service returned an invalid response." });
  }

  if (!analysisResponse.ok) {
    const detail = typeof analysis.detail === "string"
      ? analysis.detail
      : Array.isArray(analysis.detail)
        ? analysis.detail
          .map((entry) => {
            if (typeof entry !== "object" || entry === null || !("msg" in entry)) return null;
            return typeof entry.msg === "string" ? entry.msg : null;
          })
          .filter((message): message is string => message !== null)
          .join("; ") || "Satellite analysis failed."
        : "Satellite analysis failed.";
    return jsonResponse(analysisResponse.status, { error: detail });
  }

  const requiredFields = ["region", "focus", "aoi_area_km2", "requested_period", "baseline", "comparison", "summary"];
  if (requiredFields.some((field) => !(field in analysis))) {
    console.error("Satellite analysis service omitted required result fields");
    return jsonResponse(502, { error: "Satellite analysis service returned incomplete results." });
  }

  // Map previews are large base64 images meant for immediate display; store only the measurements.
  const storedAnalysis = withoutPreviews(analysis);

  const { data: savedResult, error: saveError } = await supabase
    .from("analysis_results")
    .insert({
      user_id: data.user.id,
      event_type: "satellite_index_comparison",
      region: String(requestBody.region),
      start_date: String(requestBody.start_date),
      end_date: String(requestBody.end_date),
      area_analyzed: `${analysis.aoi_area_km2} km²`,
      change_percent: null,
      summary: String(analysis.summary),
      ai_analysis: storedAnalysis,
      coordinates: requestBody.geometry,
    })
    .select("id")
    .single();

  if (saveError || !savedResult) {
    console.error("Failed to persist satellite analysis:", saveError);
    return jsonResponse(500, { error: "Analysis finished, but saving its results failed. Please retry." });
  }

  return jsonResponse(200, {
    ...analysis,
    id: savedResult.id,
    saved_at: new Date().toISOString(),
  });
});

function withoutPreviews(analysis: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...analysis };
  for (const key of ["baseline", "comparison"]) {
    const scene = copy[key];
    if (typeof scene === "object" && scene !== null && !Array.isArray(scene)) {
      const { preview: _preview, ...rest } = scene as Record<string, unknown>;
      copy[key] = rest;
    }
  }
  return copy;
}
