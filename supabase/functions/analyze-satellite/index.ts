import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

  const serviceUrl = Deno.env.get("DAGAWIE_ANALYSIS_SERVICE_URL")?.replace(/\/+$/, "");
  const serviceKey = Deno.env.get("DAGAWIE_ANALYSIS_SERVICE_KEY");
  if (!serviceUrl || !serviceKey) {
    console.error("Satellite analysis service configuration is missing");
    return jsonResponse(503, { error: "Satellite analysis service is not configured." });
  }
  let parsedServiceUrl: URL;
  try {
    parsedServiceUrl = new URL(serviceUrl);
  } catch {
    console.error("Satellite analysis service URL is invalid");
    return jsonResponse(503, { error: "Satellite analysis service is not configured." });
  }
  if (parsedServiceUrl.protocol !== "https:") {
    console.error("Satellite analysis service URL must use HTTPS");
    return jsonResponse(503, { error: "Satellite analysis service is not configured." });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 105_000);
  let analysisResponse: Response;
  try {
    analysisResponse = await fetch(`${serviceUrl}/v1/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dagawie-analysis-key": serviceKey,
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });
  } catch (fetchError) {
    if (fetchError instanceof DOMException && fetchError.name === "AbortError") {
      return jsonResponse(504, { error: "Satellite analysis exceeded the request time limit. Try a smaller area." });
    }
    console.error("Satellite analysis service request failed:", fetchError);
    return jsonResponse(502, { error: "Could not reach the satellite analysis service." });
  } finally {
    clearTimeout(timeout);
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
