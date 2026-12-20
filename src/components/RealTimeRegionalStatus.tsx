import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, MapPin, Thermometer, CloudRain, Droplets, Wind, Activity, Zap, RefreshCw, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import SimpleMarkdown from "@/components/SimpleMarkdown";

interface RealTimeRegionalStatusProps {
  regionName?: string;
  lat?: number;
  lng?: number;
}

interface WeatherObservation {
  region_name: string;
  temperature_c?: number | null;
  rainfall_mm?: number | null;
  soil_moisture?: number | null;
  wind_speed_kmh?: number | null;
  humidity_percent?: number | null;
  observation_date: string;
}

const RealTimeRegionalStatus = ({ regionName, lat, lng }: RealTimeRegionalStatusProps) => {
  const [status, setStatus] = useState<WeatherObservation | null>(null);
  const [narrative, setNarrative] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isGeneratingNarrative, setIsGeneratingNarrative] = useState(false);
  const narratedObservationRef = useRef<string | null>(null);

  const generateNarrative = useCallback(async (observation: WeatherObservation) => {
    // Refresh and the realtime insert can both report the same observation; summarise it once.
    const observationKey = `${observation.region_name}|${observation.observation_date}`;
    if (narratedObservationRef.current === observationKey) return;
    narratedObservationRef.current = observationKey;
    setIsGeneratingNarrative(true);
    try {
      const { data, error } = await supabase.functions.invoke("ai-assistant", {
        body: {
          stream: false,
          messages: [{
            role: "user",
            content: `Summarize only these latest Open-Meteo weather readings for ${observation.region_name} in plain language. Do not infer a hazard, forecast, trend, or official warning from a single observation. State that context is limited.

Temperature: ${observation.temperature_c ?? "unavailable"} °C
Rainfall: ${observation.rainfall_mm ?? "unavailable"} mm
Soil moisture: ${observation.soil_moisture ?? "unavailable"}
Wind speed: ${observation.wind_speed_kmh ?? "unavailable"} km/h
Humidity: ${observation.humidity_percent ?? "unavailable"}%
Observation ingested: ${observation.observation_date}`,
          }],
        },
      });

      if (error) throw error;
      setNarrative(data?.response || data?.choices?.[0]?.message?.content || "AI summary unavailable.");
    } catch (error) {
      console.error("Weather narrative generation failed:", error);
      setNarrative("AI summary unavailable. These readings are not a risk assessment.");
    } finally {
      setIsGeneratingNarrative(false);
    }
  }, []);

  const fetchLatestStatus = useCallback(async () => {
    if (!regionName) {
      setStatus(null);
      setNarrative("");
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from("weather_observations")
        .select("*")
        .eq("region_name", regionName)
        .order("observation_date", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      const observation = data as WeatherObservation | null;
      setStatus(observation);
      if (observation) {
        // Show the readings immediately; the AI summary fills in when ready.
        void generateNarrative(observation);
      } else {
        setNarrative("");
      }
    } catch (error) {
      console.error("Failed to fetch weather observation:", error);
      toast.error("Could not load the latest weather observation.");
    } finally {
      setIsLoading(false);
    }
  }, [generateNarrative, regionName]);

  useEffect(() => {
    void fetchLatestStatus();
  }, [fetchLatestStatus]);

  useEffect(() => {
    if (!regionName) return;

    const channel = supabase
      .channel(`weather-updates-${regionName}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "weather_observations",
      }, (payload) => {
        const observation = payload.new as WeatherObservation;
        if (observation.region_name !== regionName) return;
        setStatus(observation);
        void generateNarrative(observation);
        toast.info(`New weather observation for ${regionName}`);
      })
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, [generateNarrative, regionName]);

  const handleRefresh = async () => {
    if (!regionName || lat === undefined || lng === undefined) {
      toast.error("Select a geocoded location before refreshing weather.");
      return;
    }

    try {
      toast.info("Requesting a weather update...");
      const { data, error } = await supabase.functions.invoke("ingest-weather", {
        body: { locations: [{ name: regionName, lat, lng }] },
      });
      if (error) throw error;
      await fetchLatestStatus();
      if (data?.failed > 0) {
        toast.error(`Weather refresh failed for ${regionName}: ${data.errors?.[0]?.error || "provider error"}`);
      } else {
        toast.success(`Weather observation refreshed for ${regionName}`);
      }
    } catch (error) {
      console.error("Weather refresh failed:", error);
      toast.error(error instanceof Error ? error.message : "Failed to refresh weather data.");
    }
  };

  if (!regionName) {
    return (
      <Card className="p-4 text-center">
        <MapPin className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Select a geocoded location to view weather observations.</p>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <Card className="flex items-center justify-center p-4">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary" />
        <span className="text-sm">Loading latest weather observation...</span>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-primary" />
          <span className="text-sm font-medium">Latest Weather Observation</span>
        </div>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleRefresh}>
          <RefreshCw className="h-3 w-3" />
          <span className="sr-only">Refresh weather observation</span>
        </Button>
      </div>

      {!status && (
        <Card className="p-3 text-sm text-muted-foreground">
          No weather observation is stored for this location yet. Use refresh to request current Open-Meteo data.
        </Card>
      )}

      {(narrative || isGeneratingNarrative) && (
        <Card className="border-primary/20 bg-primary/5 p-3">
          <div className="flex items-start gap-2">
            {isGeneratingNarrative
              ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" />
              : <Zap className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}
            <div>
              <p className="mb-1 text-xs font-medium text-primary">AI summary — not a hazard warning</p>
              {isGeneratingNarrative ? (
                <p className="text-xs leading-relaxed text-muted-foreground">Summarizing the recorded weather values...</p>
              ) : (
                <SimpleMarkdown content={narrative} className="text-xs leading-relaxed text-muted-foreground" />
              )}
            </div>
          </div>
        </Card>
      )}

      {status && (
        <div className="grid grid-cols-2 gap-2">
          <Card className="p-2.5">
            <div className="flex items-center gap-1.5">
              <Thermometer className="h-3.5 w-3.5 text-orange-500" />
              <div><p className="text-[10px] text-muted-foreground">Temperature</p><p className="text-sm font-bold">{status.temperature_c?.toFixed(1) ?? "—"}°C</p></div>
            </div>
          </Card>
          <Card className="p-2.5">
            <div className="flex items-center gap-1.5">
              <CloudRain className="h-3.5 w-3.5 text-blue-500" />
              <div><p className="text-[10px] text-muted-foreground">Rainfall</p><p className="text-sm font-bold">{status.rainfall_mm?.toFixed(1) ?? "—"} mm</p></div>
            </div>
          </Card>
          <Card className="p-2.5">
            <div className="flex items-center gap-1.5">
              <Droplets className="h-3.5 w-3.5 text-cyan-500" />
              <div><p className="text-[10px] text-muted-foreground">Soil Moisture</p><p className="text-sm font-bold">{status.soil_moisture?.toFixed(3) ?? "—"}</p></div>
            </div>
          </Card>
          <Card className="p-2.5">
            <div className="flex items-center gap-1.5">
              <Wind className="h-3.5 w-3.5 text-purple-500" />
              <div><p className="text-[10px] text-muted-foreground">Wind Speed</p><p className="text-sm font-bold">{status.wind_speed_kmh?.toFixed(1) ?? "—"} km/h</p></div>
            </div>
          </Card>
        </div>
      )}

      {status && (
        <p className="text-center text-[10px] text-muted-foreground">
          Ingested: {new Date(status.observation_date).toLocaleString()} • Source: Open-Meteo
        </p>
      )}

      <div className="flex items-start gap-2 rounded-md bg-muted/40 p-2 text-[10px] text-muted-foreground">
        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
        Weather refresh is manual. These readings and threshold notifications are not official warnings or validated risk forecasts.
      </div>
    </div>
  );
};

export default RealTimeRegionalStatus;
