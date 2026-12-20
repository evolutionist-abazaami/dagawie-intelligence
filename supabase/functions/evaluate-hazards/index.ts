import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { aiConfigured, chatCompletions, getAiConfig } from "../_shared/ai.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_METRICS = new Set([
  "temperature_c",
  "rainfall_mm",
  "soil_moisture",
  "wind_speed_kmh",
  "humidity_percent",
]);
const MAX_OBSERVATION_AGE_MS = 36 * 60 * 60 * 1000;

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function evaluateOperator(value: number, operator: string, threshold: number): boolean {
  switch (operator) {
    case ">": return value > threshold;
    case "<": return value < threshold;
    case ">=": return value >= threshold;
    case "<=": return value <= threshold;
    default: return false;
  }
}

function determineSeverity(value: number, threshold: number): string {
  const ratio = Math.abs(value - threshold) / Math.max(Math.abs(threshold), 1);
  if (ratio > 1.5) return "critical";
  if (ratio > 0.75) return "high";
  if (ratio > 0.3) return "moderate";
  return "low";
}

async function getAIAnalysis(
  hazardType: string,
  metricName: string,
  metricValue: number,
  thresholdValue: number,
  regionName: string,
) {
  if (!aiConfigured()) return null;

  try {
    const response = await chatCompletions({
      messages: [
        {
          role: "system",
          content: "You provide concise, non-authoritative context for a weather threshold alert. Do not describe this as an official warning or forecast.",
        },
        {
          role: "user",
          content: `A ${hazardType} threshold was triggered in ${regionName}. The ${metricName} reading is ${metricValue} (threshold: ${thresholdValue}). In at most four sentences, give brief context and cautious next steps.`,
        },
      ],
      max_tokens: 300,
    });

    if (!response.ok) {
      console.error("Optional alert narrative request failed:", response.status);
      return null;
    }

    const data = await response.json();
    return {
      assessment: data.choices?.[0]?.message?.content || null,
      model: getAiConfig().model,
      generated_at: new Date().toISOString(),
    };
  } catch (error) {
    console.error("Optional alert narrative generation failed:", error);
    return null;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" });
  }

  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    return jsonResponse(401, { error: "Authentication required. Please sign in." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    console.error("Supabase configuration is missing");
    return jsonResponse(500, { error: "Hazard evaluation service is not configured." });
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey);
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) {
    return jsonResponse(401, { error: "Invalid or expired authentication token. Please sign in again." });
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);
  const { data: thresholds, error: thresholdError } = await supabase
    .from("monitoring_thresholds")
    .select("*")
    .eq("user_id", authData.user.id)
    .eq("is_active", true);

  if (thresholdError) {
    console.error("Failed to load monitoring thresholds:", thresholdError);
    return jsonResponse(500, { error: "Could not load your monitoring thresholds." });
  }
  if (!thresholds || thresholds.length === 0) {
    return jsonResponse(200, {
      success: true,
      message: "No active thresholds to evaluate",
      alerts_created: 0,
      thresholds_evaluated: 0,
    });
  }

  const alertsCreated: Array<Record<string, unknown>> = [];
  const now = Date.now();

  for (const threshold of thresholds) {
    if (
      !ALLOWED_METRICS.has(threshold.metric) ||
      !["<", "<=", ">", ">="].includes(threshold.operator) ||
      !Number.isFinite(Number(threshold.threshold_value))
    ) {
      console.error("Skipping invalid threshold:", threshold.id);
      continue;
    }

    const { data: observation, error: observationError } = await supabase
      .from("weather_observations")
      .select("*")
      .eq("region_name", threshold.region_name)
      .order("observation_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (observationError) {
      console.error("Failed to load weather observation:", observationError);
      return jsonResponse(500, { error: "Could not load the latest weather observations." });
    }
    if (!observation) continue;

    const observationTime = Date.parse(observation.observation_date);
    if (
      !Number.isFinite(observationTime) ||
      now - observationTime < 0 ||
      now - observationTime > MAX_OBSERVATION_AGE_MS
    ) {
      continue;
    }

    const metricValue = observation[threshold.metric];
    const thresholdValue = Number(threshold.threshold_value);
    if (typeof metricValue !== "number" || !Number.isFinite(metricValue)) continue;
    if (!evaluateOperator(metricValue, threshold.operator, thresholdValue)) continue;

    const { data: existingAlert, error: existingAlertError } = await supabase
      .from("hazard_alerts")
      .select("id")
      .eq("user_id", authData.user.id)
      .eq("threshold_id", threshold.id)
      .eq("is_resolved", false)
      .limit(1)
      .maybeSingle();

    if (existingAlertError) {
      console.error("Failed to check existing alerts:", existingAlertError);
      return jsonResponse(500, { error: "Could not check for existing alerts." });
    }
    if (existingAlert) continue;

    const aiAnalysis = await getAIAnalysis(
      threshold.hazard_type,
      threshold.metric,
      metricValue,
      thresholdValue,
      threshold.region_name,
    );
    const alert = {
      user_id: authData.user.id,
      threshold_id: threshold.id,
      region_name: threshold.region_name,
      lat: threshold.lat,
      lng: threshold.lng,
      hazard_type: threshold.hazard_type,
      severity: determineSeverity(metricValue, thresholdValue),
      title: `${threshold.hazard_type.charAt(0).toUpperCase()}${threshold.hazard_type.slice(1)} Threshold: ${threshold.region_name}`,
      description: `${threshold.metric} reading of ${metricValue} crossed your threshold of ${thresholdValue} (${threshold.operator}). This is a threshold notification, not an official warning.`,
      metric_name: threshold.metric,
      metric_value: metricValue,
      threshold_value: thresholdValue,
      ai_analysis: aiAnalysis,
    };

    const { error: insertError } = await supabase.from("hazard_alerts").insert(alert);
    if (insertError) {
      console.error("Failed to create threshold alert:", insertError);
      return jsonResponse(500, { error: "Could not create an alert for a triggered threshold." });
    }
    alertsCreated.push(alert);
  }

  return jsonResponse(200, {
    success: true,
    thresholds_evaluated: thresholds.length,
    alerts_created: alertsCreated.length,
    alerts: alertsCreated,
    note: "Threshold checks use the latest weather observation no older than 36 hours. These are not official hazard warnings.",
  });
});
