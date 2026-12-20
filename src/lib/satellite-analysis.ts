export type AnalysisFocus = "vegetation" | "water" | "moisture" | "burn" | "built_up";

export interface SelectedPoint {
  lat: number;
  lng: number;
  name: string;
}

export interface AnalysisGeometry {
  type: "Polygon";
  coordinates: [number, number][][];
}

export interface SpectralIndexStatistics {
  min: number;
  max: number;
  mean: number;
  std: number;
  valid_pixel_count: number;
  valid_area_percent: number;
}

export interface SatelliteAssetMetadata {
  key: string;
  title: string | null;
  media_type: string | null;
  gsd_m: number | null;
  roles: string[];
}

export interface SatelliteSceneMetadata {
  platform: string | null;
  constellation: string | null;
  instruments: string[];
  processing_level: string | null;
  product_type: string | null;
  processing_baseline: string | null;
  tile_id: string | null;
  wrs_path: number | string | null;
  wrs_row: number | string | null;
  orbit_state: string | null;
  relative_orbit: number | string | null;
  absolute_orbit: number | string | null;
  sun_azimuth_deg: number | null;
  sun_elevation_deg: number | null;
  projection_epsg: number | string | null;
  scene_bbox: [number, number, number, number] | null;
  record_created_at: string | null;
  record_updated_at: string | null;
  license: string | null;
  license_url: string | null;
  collection_url: string | null;
  assets_used: SatelliteAssetMetadata[];
}

export interface SatelliteIndexPreview {
  index: string;
  /** Transparent PNG data URL of the cloud-masked index values. */
  image: string;
  /** [lng, lat] corners: top-left, top-right, bottom-right, bottom-left. */
  coordinates: [number, number][];
  display_range: [number, number];
  /** Colour ramp for low, middle and high values. */
  colors: [string, string, string];
}

export interface SatelliteSceneResult {
  scene_id: string;
  catalog: string;
  collection: string | null;
  acquired_at: string | null;
  catalog_cloud_cover_percent: number | null;
  native_resolution_m: number;
  item_url: string | null;
  metadata: SatelliteSceneMetadata;
  indices: Record<string, SpectralIndexStatistics>;
  /** Present on fresh results only; not stored with saved analyses. */
  preview?: SatelliteIndexPreview | null;
}

export interface SatelliteAnalysisResult {
  id: string;
  analysis_type: string;
  region: string;
  focus: AnalysisFocus;
  aoi_area_km2: number;
  requested_period: {
    start_date: string;
    end_date: string;
  };
  sensor: string;
  resolution_note: string;
  baseline: SatelliteSceneResult;
  comparison: SatelliteSceneResult;
  index_differences: Record<string, number>;
  summary: string;
  processing: {
    method: string;
    mask: string;
    processed_at: string;
    limitations: string[];
  };
  saved_at: string;
}

export function createAnalysisGeometry(
  points: SelectedPoint[],
  selectedLocation: SelectedPoint | null,
): AnalysisGeometry | null {
  if (points.length >= 3) {
    const ring: [number, number][] = [];
    points.forEach(({ lat, lng }) => ring.push([lng, lat]));
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);
    return { type: "Polygon", coordinates: [ring] };
  }

  if (!selectedLocation) return null;

  const halfSideMeters = 1_000;
  const latitudeDelta = halfSideMeters / 111_320;
  const longitudeDelta = halfSideMeters / (111_320 * Math.cos(selectedLocation.lat * Math.PI / 180));
  const west = selectedLocation.lng - longitudeDelta;
  const east = selectedLocation.lng + longitudeDelta;
  const south = selectedLocation.lat - latitudeDelta;
  const north = selectedLocation.lat + latitudeDelta;

  return {
    type: "Polygon",
    coordinates: [[
      [west, south],
      [east, south],
      [east, north],
      [west, north],
      [west, south],
    ]],
  };
}

export const ANALYSIS_FOCUS_OPTIONS: Array<{
  value: AnalysisFocus;
  label: string;
  index: string;
}> = [
  { value: "vegetation", label: "Vegetation condition", index: "NDVI" },
  { value: "water", label: "Surface water signal", index: "NDWI" },
  { value: "moisture", label: "Vegetation moisture", index: "NDMI" },
  { value: "burn", label: "Burn-scar signal", index: "NBR" },
  { value: "built_up", label: "Built-up surface signal", index: "NDBI" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSceneResult(value: unknown): value is SatelliteSceneResult {
  if (!isRecord(value) || !isRecord(value.indices) || !isRecord(value.metadata)) return false;
  const metadata = value.metadata;
  const nullableTextFields = [
    "platform", "constellation", "processing_level", "product_type",
    "processing_baseline", "tile_id", "orbit_state", "record_created_at",
    "record_updated_at", "license", "license_url", "collection_url",
  ];
  const nullableNumericFields = ["sun_azimuth_deg", "sun_elevation_deg"];
  const nullableScalarFields = [
    "wrs_path", "wrs_row", "relative_orbit", "absolute_orbit", "projection_epsg",
  ];
  return typeof value.scene_id === "string"
    && typeof value.catalog === "string"
    && (typeof value.collection === "string" || value.collection === null)
    && (typeof value.acquired_at === "string" || value.acquired_at === null)
    && (typeof value.catalog_cloud_cover_percent === "number" || value.catalog_cloud_cover_percent === null)
    && typeof value.native_resolution_m === "number"
    && (typeof value.item_url === "string" || value.item_url === null)
    && nullableTextFields.every((key) => typeof metadata[key] === "string" || metadata[key] === null)
    && nullableNumericFields.every((key) => typeof metadata[key] === "number" || metadata[key] === null)
    && nullableScalarFields.every((key) =>
      typeof metadata[key] === "number" || typeof metadata[key] === "string" || metadata[key] === null
    )
    && (metadata.scene_bbox === null
      || (Array.isArray(metadata.scene_bbox)
        && metadata.scene_bbox.length === 4
        && metadata.scene_bbox.every((coordinate) => typeof coordinate === "number")))
    && Array.isArray(metadata.instruments)
    && metadata.instruments.every((instrument) => typeof instrument === "string")
    && Array.isArray(metadata.assets_used)
    && metadata.assets_used.every((asset) =>
      isRecord(asset)
      && typeof asset.key === "string"
      && (typeof asset.title === "string" || asset.title === null)
      && (typeof asset.media_type === "string" || asset.media_type === null)
      && (typeof asset.gsd_m === "number" || asset.gsd_m === null)
      && Array.isArray(asset.roles)
      && asset.roles.every((role) => typeof role === "string")
    )
    && Object.values(value.indices).every((statistics) => {
      if (!isRecord(statistics)) return false;
      return ["min", "max", "mean", "std", "valid_pixel_count", "valid_area_percent"]
        .every((key) => typeof statistics[key] === "number");
    });
}

export function isSatelliteAnalysisResult(value: unknown): value is SatelliteAnalysisResult {
  if (!isRecord(value)
    || !isRecord(value.requested_period)
    || !isRecord(value.index_differences)
    || !isRecord(value.processing)) return false;

  return typeof value.id === "string"
    && value.analysis_type === "two_scene_spectral_index_comparison"
    && typeof value.region === "string"
    && ANALYSIS_FOCUS_OPTIONS.some((option) => option.value === value.focus)
    && typeof value.aoi_area_km2 === "number"
    && typeof value.requested_period.start_date === "string"
    && typeof value.requested_period.end_date === "string"
    && (value.sensor === "sentinel-2" || value.sensor === "landsat")
    && typeof value.resolution_note === "string"
    && isSceneResult(value.baseline)
    && isSceneResult(value.comparison)
    && Object.values(value.index_differences).every((difference) => typeof difference === "number")
    && typeof value.summary === "string"
    && typeof value.processing.method === "string"
    && typeof value.processing.mask === "string"
    && typeof value.processing.processed_at === "string"
    && Array.isArray(value.processing.limitations)
    && value.processing.limitations.every((limitation) => typeof limitation === "string")
    && typeof value.saved_at === "string";
}
