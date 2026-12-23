import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import DataProvenancePanel from "@/components/DataProvenancePanel";
import RealTimeRegionalStatus from "@/components/RealTimeRegionalStatus";
import MapLibreMap, { HeatmapLayerType, BaseMapType, MapImageOverlay } from "@/components/MapLibreMap";
import MapLayerControls from "@/components/MapLayerControls";
import LocationSearch from "@/components/LocationSearch";
import ReportGenerator from "@/components/ReportGenerator";
import FileUploadAnalysis from "@/components/FileUploadAnalysis";
import SavedLocations from "@/components/SavedLocations";
import GISExportButton from "@/components/GISExportButton";
import ShapefileImport from "@/components/ShapefileImport";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Play, AlertTriangle, Loader2, MousePointer, ImageIcon, ChevronDown, Star, FileType, Satellite, Layers } from "lucide-react";
import { toast } from "sonner";
import { AnalysisFeature } from "@/lib/gis-export";
import { supabase } from "@/integrations/supabase/client";
import {
  ANALYSIS_FOCUS_OPTIONS,
  AnalysisFocus,
  createAnalysisGeometry,
  isSatelliteAnalysisResult,
  SatelliteAnalysisResult,
} from "@/lib/satellite-analysis";

interface MapMarker {
  lat: number;
  lng: number;
  label: string;
  color: string;
}

interface MapPolygon {
  coordinates: [number, number][];
  label: string;
  color: string;
  fillOpacity: number;
}

function getAnalysisAreaPolygon(location: { lat: number; lng: number; name: string }): MapPolygon[] {
  const geometry = createAnalysisGeometry([], location);
  if (!geometry) return [];
  return [{
    coordinates: geometry.coordinates[0],
    label: "2 km analysis area",
    color: "#0891b2",
    fillOpacity: 0.2,
  }];
}

const DagaWitness = () => {
  const location = useLocation();
  const [focus, setFocus] = useState<AnalysisFocus>("vegetation");
  const [region, setRegion] = useState("");
  const [startDate, setStartDate] = useState("2022-01-01");
  const [endDate, setEndDate] = useState("2024-01-01");
  const [results, setResults] = useState<SatelliteAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [mapCenter, setMapCenter] = useState<[number, number]>([5.5, 20.0]);
  const [mapZoom, setMapZoom] = useState(4);
  const [mapMarkers, setMapMarkers] = useState<MapMarker[]>([]);
  const [mapPolygons, setMapPolygons] = useState<MapPolygon[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState<{ lat: number; lng: number; name: string } | null>(null);
  const [selectedPoints, setSelectedPoints] = useState<{ lat: number; lng: number; name: string }[]>([]);
  const [activeTab, setActiveTab] = useState("search");
  const [is3DEnabled, setIs3DEnabled] = useState(false);
  const [activeHeatmapLayer, setActiveHeatmapLayer] = useState<HeatmapLayerType>("none");
  const [baseMap, setBaseMap] = useState<BaseMapType>("satellite");
  const [showBuildings, setShowBuildings] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [importedFeatures, setImportedFeatures] = useState<AnalysisFeature[]>([]);
  const [overlayScene, setOverlayScene] = useState<"baseline" | "comparison" | "off">("comparison");

  const activePreview = results && overlayScene !== "off" ? results[overlayScene].preview ?? null : null;
  const imageOverlay = useMemo<MapImageOverlay | null>(
    () => (activePreview ? { url: activePreview.image, coordinates: activePreview.coordinates } : null),
    [activePreview],
  );
  const displayedPolygons = useMemo(
    () => (imageOverlay ? mapPolygons.map((polygon) => ({ ...polygon, fillOpacity: 0 })) : mapPolygons),
    [imageOverlay, mapPolygons],
  );

  const handleLocationSelect = (location: { name: string; lat: number; lng: number; bounds?: [[number, number], [number, number]] }) => {
    setRegion(location.name);
    setSelectedLocation({ lat: location.lat, lng: location.lng, name: location.name });
    setMapCenter([location.lat, location.lng]);
    setMapZoom(10);
    setSelectionMode(false);
    setSelectedPoints([]);
    setMapMarkers([]);
    setMapPolygons(getAnalysisAreaPolygon(location));
    setResults(null);
  };

  useEffect(() => {
    const state = location.state as { selectedLocation?: { name: string; lat: number; lng: number; bounds?: [[number, number], [number, number]] } } | null;
    if (!state?.selectedLocation) return;
    setRegion(state.selectedLocation.name);
    setSelectedLocation({
      lat: state.selectedLocation.lat,
      lng: state.selectedLocation.lng,
      name: state.selectedLocation.name,
    });
    setMapCenter([state.selectedLocation.lat, state.selectedLocation.lng]);
    setMapZoom(10);
    setSelectionMode(false);
    setSelectedPoints([]);
    setMapMarkers([]);
    setMapPolygons(getAnalysisAreaPolygon(state.selectedLocation));
  }, [location.state]);

  const handleMapClick = (location: { lat: number; lng: number; name: string }) => {
    // Add to selected points array for polygon drawing
    const newPoints = [...selectedPoints, location];
    setSelectedPoints(newPoints);
    setSelectedLocation(location);
    setRegion(location.name);
    setResults(null);
    
    // Create markers for all selected points
    const markers = newPoints.map((pt, index) => ({
      lat: pt.lat,
      lng: pt.lng,
      label: `Point ${index + 1}: ${pt.name}`,
      color: index === newPoints.length - 1 ? "#0891b2" : "#6366f1"
    }));
    setMapMarkers(markers);
    
    const analysisGeometry = createAnalysisGeometry(newPoints, location);
    if (analysisGeometry) {
      setMapPolygons([{
        coordinates: analysisGeometry.coordinates[0],
        label: newPoints.length >= 3 ? `Selection Area (${newPoints.length} points)` : "2 km analysis area",
        color: "#0891b2",
        fillOpacity: 0.2,
      }]);
    }
    
    toast.success(`Point ${newPoints.length} selected: ${location.name}`);
  };

  const handleShapefileImport = (features: AnalysisFeature[], bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number }) => {
    setImportedFeatures(features);
    
    // Add markers for all imported features
    const markers = features.map((f, i) => ({
      lat: f.coordinates.lat,
      lng: f.coordinates.lng,
      label: f.name,
      color: "#3b82f6"
    }));
    setMapMarkers(markers);
    
    // Fit map to bounds
    const centerLat = (bounds.minLat + bounds.maxLat) / 2;
    const centerLng = (bounds.minLng + bounds.maxLng) / 2;
    setMapCenter([centerLat, centerLng]);
    setMapZoom(8);
    
    toast.success(`Loaded ${features.length} features from GIS file`);
  };

  const runAnalysis = async () => {
    if (!region && !selectedLocation) {
      toast.error("Please select a location first");
      return;
    }

    if (startDate < "1982-08-22" || endDate > new Date().toISOString().slice(0, 10)) {
      toast.error("Choose dates between 1982-08-22 and today.");
      return;
    }
    const daysBetween = (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`))
      / (24 * 60 * 60 * 1000);
    if (!Number.isFinite(daysBetween) || daysBetween < 120) {
      toast.error("Choose comparison dates at least 120 days apart.");
      return;
    }

    setResults(null);
    const geometry = createAnalysisGeometry(selectedPoints, selectedLocation);
    if (!geometry) {
      toast.error("Select a location or draw an area with at least three map points.");
      return;
    }

    setIsAnalyzing(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("Please sign in before requesting satellite analysis.");

      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/analyze-satellite`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          "Authorization": `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          region: region || selectedLocation?.name || "Selected area",
          geometry,
          start_date: startDate,
          end_date: endDate,
          focus,
        }),
      });

      const responseData: unknown = await response.json();
      if (!response.ok) {
        const message = typeof responseData === "object" && responseData !== null && "error" in responseData
          && typeof responseData.error === "string"
          ? responseData.error
          : `Satellite analysis failed (${response.status}).`;
        throw new Error(message);
      }
      if (!isSatelliteAnalysisResult(responseData)) {
        throw new Error("Satellite analysis returned incomplete or invalid results.");
      }

      setResults(responseData);
      setOverlayScene(responseData.comparison.preview ? "comparison" : "off");
      const previewCorners = responseData.comparison.preview?.coordinates ?? responseData.baseline.preview?.coordinates;
      if (previewCorners?.length === 4) {
        const lng = previewCorners.reduce((sum, corner) => sum + corner[0], 0) / 4;
        const lat = previewCorners.reduce((sum, corner) => sum + corner[1], 0) / 4;
        const widthKm = Math.abs(previewCorners[1][0] - previewCorners[0][0]) * 111 * Math.cos((lat * Math.PI) / 180);
        setMapCenter([lat, lng]);
        setMapZoom(widthKm > 6 ? 12 : widthKm > 3 ? 13 : 14);
      }
      toast.success("Satellite index comparison completed and saved.");
    } catch (error) {
      console.error("Satellite analysis failed:", error);
      toast.error(error instanceof Error ? error.message : "Satellite analysis failed.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const sceneEntries = results
    ? [
        { label: "Earlier scene", scene: results.baseline },
        { label: "Later scene", scene: results.comparison },
      ]
    : [];

  return (
    <div className="h-full min-h-0 flex flex-col bg-background">
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Map Container - Larger on mobile for better interaction */}
      <div className="flex-1 relative h-[50vh] sm:h-[55vh] lg:h-full order-2 lg:order-1 min-h-[300px]">
        <MapLibreMap 
          center={mapCenter} 
          zoom={mapZoom} 
          className="h-full w-full"
          markers={mapMarkers}
          polygons={displayedPolygons}
          imageOverlay={imageOverlay}
          selectionMode={selectionMode}
          onLocationSelect={handleMapClick}
          selectedArea={selectedLocation}
          is3DEnabled={is3DEnabled}
          activeHeatmapLayer={activeHeatmapLayer}
          showFullscreenControl={true}
          showGeolocateControl={true}
          baseMap={baseMap}
          showBuildings={showBuildings}
          showLabels={showLabels}
        />

        {/* Layer Controls - Responsive positioning */}
        <div className="absolute top-2 left-2 sm:top-4 sm:left-4 z-10">
          <MapLayerControls
            is3DEnabled={is3DEnabled}
            onToggle3D={setIs3DEnabled}
            activeHeatmapLayer={activeHeatmapLayer}
            onHeatmapLayerChange={setActiveHeatmapLayer}
            baseMap={baseMap}
            onBaseMapChange={setBaseMap}
            showBuildings={showBuildings}
            onToggleBuildings={setShowBuildings}
            showLabels={showLabels}
            onToggleLabels={setShowLabels}
          />
        </div>

        {/* Index preview legend */}
        {activePreview && results && (
          <div className="absolute bottom-16 left-2 sm:bottom-20 sm:left-4 z-10">
            <Card className="p-3 w-60 shadow-lg space-y-2">
              <p className="text-xs font-semibold">
                {activePreview.index.toUpperCase()} · {overlayScene === "baseline" ? "earlier" : "later"} scene{" "}
                {results[overlayScene === "baseline" ? "baseline" : "comparison"].acquired_at?.slice(0, 10)}
              </p>
              <div
                className="h-2.5 rounded"
                style={{ background: `linear-gradient(to right, ${activePreview.colors.join(", ")})` }}
              />
              <div className="flex justify-between text-[10px] text-muted-foreground">
                <span>{activePreview.display_range[0]}</span>
                <span>{activePreview.display_range[1]}</span>
              </div>
              <p className="text-[10px] text-muted-foreground">Cloud-masked pixels only; gaps are clouds, shadow or no data.</p>
            </Card>
          </div>
        )}

        {/* Zoom to Selection Button */}
        {selectedLocation && (
          <div className="absolute bottom-16 right-2 sm:bottom-20 sm:right-4 z-10">
            <Button
              size="sm"
              variant="secondary"
              className="shadow-lg"
              onClick={() => {
                setMapCenter([selectedLocation.lat, selectedLocation.lng]);
                setMapZoom(12);
              }}
            >
              Zoom to Selection
            </Button>
          </div>
        )}

        {/* Selection Mode Indicator */}
        {selectionMode && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[1000] sm:top-4">
            <Card className="px-3 py-2 sm:px-4 sm:py-2 bg-primary text-primary-foreground flex items-center gap-2 flex-wrap justify-center">
              <MousePointer className="h-4 w-4" />
              <span className="text-xs sm:text-sm font-medium">
                Click to select points {selectedPoints.length > 0 && `(${selectedPoints.length} selected)`}
              </span>
              {selectedPoints.length > 0 && (
                <Button 
                  size="sm" 
                  variant="outline" 
                  className="h-6 sm:h-7 text-xs bg-white/20 hover:bg-white/30"
                  onClick={() => {
                    setSelectedPoints([]);
                    setMapMarkers([]);
                    setMapPolygons([]);
                    setSelectedLocation(null);
                    toast.info("Selection cleared");
                  }}
                >
                  Clear
                </Button>
              )}
              <Button 
                size="sm" 
                variant="secondary" 
                className="h-6 sm:h-7 text-xs"
                onClick={() => {
                  setSelectionMode(false);
                  setSelectedPoints([]);
                  // Reset to Africa overview when cancelling selection
                  setMapCenter([5.5, 20.0]);
                  setMapZoom(4);
                  setMapMarkers([]);
                  setMapPolygons([]);
                  setSelectedLocation(null);
                }}
              >
                Cancel
              </Button>
              {selectedPoints.length >= 3 && (
                <Button 
                  size="sm" 
                  variant="secondary" 
                  className="h-6 sm:h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={() => {
                    setSelectionMode(false);
                    toast.success(`Polygon with ${selectedPoints.length} points confirmed`);
                  }}
                >
                  Done
                </Button>
              )}
            </Card>
          </div>
        )}
      </div>

      {/* Controls Panel */}
      <div className="w-full lg:w-[420px] bg-card lg:border-l border-b lg:border-b-0 border-border overflow-y-auto order-1 lg:order-2">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="h-full flex flex-col">
          <TabsList className="w-full justify-start rounded-none border-b border-border p-0 h-auto bg-transparent overflow-x-auto whitespace-nowrap">
            <TabsTrigger 
              value="search" 
              className="flex-none min-w-[80px] rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent py-2 px-2 text-xs sm:text-sm whitespace-nowrap"
            >
              <Play className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
              Analysis
            </TabsTrigger>
            <TabsTrigger 
              value="import" 
              className="flex-none min-w-[80px] rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent py-2 px-2 text-xs sm:text-sm whitespace-nowrap"
            >
              <FileType className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
              GIS Import
            </TabsTrigger>
            <TabsTrigger 
              value="upload" 
              className="flex-none min-w-[80px] rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent py-2 px-2 text-xs sm:text-sm whitespace-nowrap"
            >
              <ImageIcon className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
              AI Image Description
            </TabsTrigger>
          </TabsList>

          <TabsContent value="search" className="flex-1 p-4 pb-36 md:p-6 md:pb-36 space-y-4 mt-0 overflow-y-auto">
            <div>
              <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
                <Play className="h-5 w-5 text-primary" />
                Satellite Index Comparison
              </h3>
              
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium mb-2 block">Indicator focus</label>
                  <Select value={focus} onValueChange={(value) => setFocus(value as AnalysisFocus)}>
                    <SelectTrigger className="bg-card">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ANALYSIS_FOCUS_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label} ({option.index})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-sm font-medium mb-2 block">Search Location</label>
                  <LocationSearch 
                    onLocationSelect={handleLocationSelect}
                    placeholder="Search any place in Africa..."
                    defaultValue={region}
                  />
                  <p className="text-xs text-muted-foreground mt-2">
                    Search for an African location. A 2 km square is analyzed unless you draw a polygon with three or more map points.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="h-px flex-1 bg-border" />
                  <span className="text-xs text-muted-foreground">or</span>
                  <div className="h-px flex-1 bg-border" />
                </div>

                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => setSelectionMode(!selectionMode)}
                >
                  <MousePointer className="h-4 w-4 mr-2" />
                  {selectionMode ? "Cancel Selection" : "Select on Map"}
                </Button>

                {selectedLocation && (
                  <div className="p-3 bg-primary/5 border border-primary/20 rounded-lg">
                    <p className="text-sm font-medium text-primary">Selected Location:</p>
                    <p className="text-sm truncate">{selectedLocation.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {selectedLocation.lat.toFixed(4)}, {selectedLocation.lng.toFixed(4)}
                    </p>
                    {selectedPoints.length >= 3 && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Analysis boundary: {selectedPoints.length} map points
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-sm font-medium mb-2 block">Start Date</label>
                    <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-2 block">End Date</label>
                    <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                  </div>
                </div>

                <Card className="p-3 border-amber-500/30 bg-amber-500/5">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <p className="text-xs text-muted-foreground">
                      Requests use public Sentinel-2 or Landsat surface-reflectance scenes with cloud masking.
                      Dates must be at least 120 days apart; the area is limited to 50 km² and uses one scene
                      near each date. It is not an official hazard
                      assessment or UNCCD LDN report. The satellite basemap itself is visual context only.
                    </p>
                  </div>
                </Card>

                <Button 
                  className="w-full bg-gradient-ocean hover:opacity-90"
                  onClick={runAnalysis}
                  disabled={(!region && !selectedLocation) || isAnalyzing}
                >
                  {isAnalyzing ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Satellite className="h-4 w-4 mr-2" />
                  )}
                  {isAnalyzing ? "Processing imagery..." : "Run Satellite Index Comparison"}
                </Button>
              </div>
            </div>

            {/* Saved Locations */}
            <Collapsible defaultOpen={false}>
              <CollapsibleTrigger asChild>
                <Button variant="ghost" className="w-full justify-between px-0 hover:bg-transparent">
                  <span className="flex items-center gap-2 font-bold text-lg">
                    <Star className="h-5 w-5 text-primary" />
                    Watchlist
                  </span>
                  <ChevronDown className="h-4 w-4 transition-transform duration-200" />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-2">
                <SavedLocations 
                  onLocationSelect={handleLocationSelect}
                  currentLocation={selectedLocation}
                />
              </CollapsibleContent>
            </Collapsible>

            {/* Real-Time Regional Status */}
            {selectedLocation && (
              <RealTimeRegionalStatus
                regionName={selectedLocation.name}
                lat={selectedLocation.lat}
                lng={selectedLocation.lng}
              />
            )}

            {/* Results */}
            {results && (
              <div className="space-y-4 pt-4 border-t border-border">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-lg">Measured Index Comparison</h4>
                  <Badge variant="outline">{results.sensor.replace("-", " ")}</Badge>
                </div>

                {(results.baseline.preview || results.comparison.preview) && (
                  <Card className="p-3 space-y-2">
                    <p className="text-sm font-medium flex items-center gap-2">
                      <Layers className="h-4 w-4 text-primary" />
                      Map layer: measured {results.comparison.preview?.index.toUpperCase() ?? results.baseline.preview?.index.toUpperCase()}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        ["baseline", "Earlier"],
                        ["comparison", "Later"],
                        ["off", "Off"],
                      ] as const).map(([value, label]) => (
                        <Button
                          key={value}
                          size="sm"
                          variant={overlayScene === value ? "default" : "outline"}
                          disabled={value !== "off" && !results[value].preview}
                          onClick={() => setOverlayScene(value)}
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Switch between the two scenes to see where the index changed inside the analysis area.
                    </p>
                  </Card>
                )}

                <DataProvenancePanel results={results} />

                <Card className="p-4 space-y-2">
                  <p className="font-medium">
                    {ANALYSIS_FOCUS_OPTIONS.find((option) => option.value === results.focus)?.label}
                  </p>
                  <p className="text-sm leading-relaxed">{results.summary}</p>
                  <p className="text-xs text-muted-foreground">
                    Area: {results.aoi_area_km2.toFixed(2)} km² · Resolution: {results.resolution_note}
                  </p>
                </Card>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {Object.entries(results.index_differences).map(([index, difference]) => {
                    const baseline = results.baseline.indices[index];
                    const comparison = results.comparison.indices[index];
                    if (!baseline || !comparison) return null;
                    return (
                      <Card key={index} className="p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold uppercase">{index}</span>
                          <Badge variant="outline">
                            {difference > 0 ? "+" : ""}{difference.toFixed(3)}
                          </Badge>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <p className="text-muted-foreground">Earlier scene mean</p>
                            <p className="font-medium">{baseline.mean.toFixed(3)}</p>
                            <p className="text-muted-foreground">{baseline.valid_area_percent}% valid area</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Later scene mean</p>
                            <p className="font-medium">{comparison.mean.toFixed(3)}</p>
                            <p className="text-muted-foreground">{comparison.valid_area_percent}% valid area</p>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {sceneEntries.map(({ label, scene }) => (
                    <Card key={label} className="p-3 space-y-1">
                      <p className="text-sm font-medium">{label}</p>
                      <p className="text-xs">{scene.acquired_at?.slice(0, 10) || "Date unavailable"}</p>
                      <p className="text-xs text-muted-foreground">{scene.scene_id}</p>
                      <p className="text-xs text-muted-foreground">
                        Catalog cloud cover: {scene.catalog_cloud_cover_percent == null
                            ? "not reported"
                            : `${scene.catalog_cloud_cover_percent.toFixed(1)}%`}
                      </p>
                    </Card>
                  ))}
                </div>

                <Card className="p-3 border-amber-500/30 bg-amber-500/5">
                  <p className="text-xs font-medium mb-1">Interpretation limits</p>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-muted-foreground">
                    {results.processing.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
                  </ul>
                </Card>

                <ReportGenerator
                  analysisData={results}
                  region={results.region}
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="import" className="flex-1 p-4 pb-36 md:p-6 md:pb-36 mt-0 overflow-y-auto">
            <div className="space-y-4">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <FileType className="h-5 w-5 text-primary" />
                Import GIS Data
              </h3>
              <p className="text-sm text-muted-foreground">
                Import Shapefiles (.shp) or GeoJSON files for analysis. 
                Compatible with QGIS, ArcGIS, and other GIS applications.
              </p>
              <ShapefileImport onImport={handleShapefileImport} />
              
              {importedFeatures.length > 0 && (
                <div className="p-3 bg-primary/5 border border-primary/20 rounded-lg">
                  <p className="text-sm font-medium text-primary mb-2">
                    {importedFeatures.length} features loaded
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <GISExportButton
                      features={importedFeatures}
                      filename="dagawie-imported"
                    />
                  </div>
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="upload" className="flex-1 p-4 pb-36 md:p-6 md:pb-36 mt-0 overflow-y-auto">
            <div className="mb-4 p-3 bg-primary/5 border border-primary/20 rounded-lg">
              <p className="text-sm text-muted-foreground">
                <strong className="text-foreground">AI image description</strong> — upload up to three JPG, PNG or WebP
                images (for example field photos or map screenshots) and get a plain-language description of what is
                visible. Descriptions are qualitative and are not satellite measurements.
              </p>
            </div>
            <FileUploadAnalysis />
          </TabsContent>
        </Tabs>
        </div>
      </div>
    </div>
  );
};

export default DagaWitness;
