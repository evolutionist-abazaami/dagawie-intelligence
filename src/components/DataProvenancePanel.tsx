import { AlertTriangle, ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { SatelliteAnalysisResult, SatelliteSceneResult } from "@/lib/satellite-analysis";

interface DataProvenancePanelProps {
  results: SatelliteAnalysisResult;
}

function SceneSource({ label, scene }: { label: string; scene: SatelliteSceneResult }) {
  const sourceUrl = scene.item_url?.startsWith("https://") ? scene.item_url : null;
  const licenseUrl = scene.metadata.license_url?.startsWith("https://")
    ? scene.metadata.license_url
    : null;
  const collectionUrl = scene.metadata.collection_url?.startsWith("https://")
    ? scene.metadata.collection_url
    : null;

  return (
    <div className="space-y-1">
      <p className="font-medium">{label}</p>
      <p>{scene.catalog} / {scene.collection ?? "collection not reported"}</p>
      <p className="break-all text-muted-foreground">Scene: {scene.scene_id}</p>
      <p className="text-muted-foreground">
        Platform: {scene.metadata.platform ?? "not reported"}
        {scene.metadata.instruments.length > 0 && ` · Instrument: ${scene.metadata.instruments.join(", ")}`}
      </p>
      {(scene.metadata.product_type || scene.metadata.processing_level || scene.metadata.processing_baseline) && (
        <p className="text-muted-foreground">
          Product: {scene.metadata.product_type ?? scene.metadata.processing_level ?? "not reported"}
          {scene.metadata.processing_baseline && ` · Baseline ${scene.metadata.processing_baseline}`}
        </p>
      )}
      {(scene.metadata.tile_id || scene.metadata.wrs_path != null || scene.metadata.wrs_row != null) && (
        <p className="text-muted-foreground">
          {scene.metadata.tile_id ? `Tile ${scene.metadata.tile_id}` : ""}
          {scene.metadata.wrs_path != null && ` · WRS path ${scene.metadata.wrs_path}`}
          {scene.metadata.wrs_row != null && ` / row ${scene.metadata.wrs_row}`}
        </p>
      )}
      {(scene.metadata.relative_orbit != null || scene.metadata.orbit_state || scene.metadata.absolute_orbit != null) && (
        <p className="text-muted-foreground">
          Orbit: {scene.metadata.relative_orbit ?? scene.metadata.absolute_orbit ?? "not reported"}
          {scene.metadata.orbit_state && ` · ${scene.metadata.orbit_state}`}
        </p>
      )}
      <p className="text-muted-foreground">
        Sun elevation: {scene.metadata.sun_elevation_deg == null
          ? "not reported"
          : `${scene.metadata.sun_elevation_deg.toFixed(1)}°`}
        {scene.metadata.sun_azimuth_deg != null
          && ` · azimuth ${scene.metadata.sun_azimuth_deg.toFixed(1)}°`}
      </p>
      {scene.metadata.projection_epsg != null && (
        <p className="text-muted-foreground">Projection: EPSG:{scene.metadata.projection_epsg}</p>
      )}
      {scene.metadata.scene_bbox && (
        <p className="text-muted-foreground">
          Scene footprint (WGS84): {scene.metadata.scene_bbox.map((coordinate) => coordinate.toFixed(3)).join(", ")}
        </p>
      )}
      {scene.metadata.record_updated_at && (
        <p className="text-muted-foreground">Catalog record updated: {scene.metadata.record_updated_at}</p>
      )}
      <div>
        <p className="text-muted-foreground">Input bands:</p>
        <p className="text-muted-foreground">
          {scene.metadata.assets_used.map((asset) =>
            `${asset.key}${asset.gsd_m ? ` (${asset.gsd_m} m)` : ""}`
          ).join(", ")}
        </p>
      </div>
      {sourceUrl && (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
        >
          View STAC record <ExternalLink className="h-3 w-3" />
        </a>
      )}
      {collectionUrl && (
        <a
          href={collectionUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
        >
          View collection details <ExternalLink className="h-3 w-3" />
        </a>
      )}
      {licenseUrl && (
        <a
          href={licenseUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
        >
          Data license <ExternalLink className="h-3 w-3" />
        </a>
      )}
      {scene.metadata.license && (
        <p className="text-muted-foreground">License identifier: {scene.metadata.license}</p>
      )}
    </div>
  );
}

const DataProvenancePanel = ({ results }: DataProvenancePanelProps) => (
  <Card className="p-3 border-amber-500/30 bg-amber-500/5" role="note">
    <div className="flex items-start gap-2">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <div className="space-y-2 text-xs">
        <p className="font-medium text-amber-700 dark:text-amber-400">
          Open satellite data, measured index statistics
        </p>
        <p className="leading-relaxed text-muted-foreground">
          Two cloud-masked surface-reflectance scenes were processed using {results.processing.method}.
          Catalog cloud-cover values describe the full scene, not only this analysis area. Results are
          descriptive and require local validation before operational decisions.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <SceneSource label="Earlier acquisition" scene={results.baseline} />
          <SceneSource label="Later acquisition" scene={results.comparison} />
        </div>
      </div>
    </div>
  </Card>
);

export default DataProvenancePanel;
