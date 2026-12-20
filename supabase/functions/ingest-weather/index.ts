import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const DEFAULT_MONITORING_LOCATIONS = [
  { name: "Accra, Ghana", lat: 5.6037, lng: -0.1870 },
  { name: "Lagos, Nigeria", lat: 6.5244, lng: 3.3792 },
  { name: "Nairobi, Kenya", lat: -1.2921, lng: 36.8219 },
  { name: "Kumasi, Ghana", lat: 6.6885, lng: -1.6244 },
  { name: "Addis Ababa, Ethiopia", lat: 9.0192, lng: 38.7525 },
  { name: "Dar es Salaam, Tanzania", lat: -6.7924, lng: 39.2083 },
  { name: "Kampala, Uganda", lat: 0.3476, lng: 32.5825 },
  { name: "Lusaka, Zambia", lat: -15.3875, lng: 28.3228 },
];

const MIN_INGEST_INTERVAL_MS = 30 * 60 * 1000;
const MAX_LOCATIONS_PER_REQUEST = 10;

type MonitoringLocation = (typeof DEFAULT_MONITORING_LOCATIONS)[number];

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function getMonitoringLocations(req: Request): Promise<MonitoringLocation[]> {
  const bodyText = await req.text();
  if (!bodyText) return DEFAULT_MONITORING_LOCATIONS;

  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    throw new Error("Request body must be valid JSON");
  }

  if (!body || typeof body !== "object" || !("locations" in body)) {
    return DEFAULT_MONITORING_LOCATIONS;
  }

  const locations = (body as { locations?: unknown }).locations;
  if (!Array.isArray(locations) || locations.length === 0 || locations.length > MAX_LOCATIONS_PER_REQUEST) {
    throw new Error(`Provide between 1 and ${MAX_LOCATIONS_PER_REQUEST} locations`);
  }

  const validatedLocations: MonitoringLocation[] = [];
  const names = new Set<string>();
  for (const location of locations) {
    if (!location || typeof location !== "object") {
      throw new Error("Each location must include a name, latitude, and longitude");
    }

    const candidate = location as { name?: unknown; lat?: unknown; lng?: unknown };
    const name = typeof candidate.name === "string" ? candidate.name.trim() : "";
    const lat = candidate.lat;
    const lng = candidate.lng;
    if (!name || name.length > 100 || typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90 ||
      typeof lng !== "number" || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      throw new Error("Each location must have a name up to 100 characters and valid coordinates");
    }
    if (names.has(name)) continue;
    names.add(name);
    validatedLocations.push({ name, lat, lng });
  }

  return validatedLocations;
}

async function fetchWeatherData(lat: number, lng: number) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,rain,wind_speed_10m,soil_moisture_0_to_7cm&daily=temperature_2m_max,temperature_2m_min,rain_sum,wind_speed_10m_max&timezone=auto&past_days=7&forecast_days=3`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    throw new Error(`Open-Meteo API error: ${response.status}`);
  }
  return await response.json();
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
    return jsonResponse(500, { error: "Weather ingestion service is not configured." });
  }

  const authClient = createClient(supabaseUrl, supabaseAnonKey);
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) {
    return jsonResponse(401, { error: "Invalid or expired authentication token. Please sign in again." });
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);
  let locations: MonitoringLocation[];
  try {
    locations = await getMonitoringLocations(req);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return jsonResponse(400, { error: message });
  }

  const results: Array<{ location: string; status: string }> = [];
  const errors: Array<{ location: string; error: string }> = [];

  for (const location of locations) {
    try {
      const { data: latest, error: latestError } = await supabase
        .from("weather_observations")
        .select("observation_date")
        .eq("region_name", location.name)
        .order("observation_date", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (latestError) throw latestError;

      const lastIngestedAt = latest?.observation_date
        ? Date.parse(latest.observation_date)
        : Number.NaN;
      if (Number.isFinite(lastIngestedAt) && Date.now() - lastIngestedAt < MIN_INGEST_INTERVAL_MS) {
        results.push({ location: location.name, status: "skipped_recently_ingested" });
        continue;
      }

      const weatherData = await fetchWeatherData(location.lat, location.lng);
      const current = weatherData.current;
      if (!current) {
        throw new Error("Open-Meteo response did not contain current conditions");
      }

      const observation = {
        region_name: location.name,
        lat: location.lat,
        lng: location.lng,
        observation_date: new Date().toISOString(),
        temperature_c: current.temperature_2m ?? null,
        rainfall_mm: current.rain ?? null,
        soil_moisture: current.soil_moisture_0_to_7cm ?? null,
        wind_speed_kmh: current.wind_speed_10m ?? null,
        humidity_percent: current.relative_humidity_2m ?? null,
        data_source: "open-meteo",
        raw_data: weatherData,
      };

      const { error: insertError } = await supabase
        .from("weather_observations")
        .insert(observation);
      if (insertError) throw insertError;

      results.push({ location: location.name, status: "ingested" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push({ location: location.name, error: message });
    }
  }

  return jsonResponse(200, {
    success: errors.length === 0,
    ingested: results.filter((result) => result.status === "ingested").length,
    skipped: results.filter((result) => result.status === "skipped_recently_ingested").length,
    failed: errors.length,
    results,
    errors,
  });
});
