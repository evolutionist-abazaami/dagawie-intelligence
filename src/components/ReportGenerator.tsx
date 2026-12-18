import { AlertTriangle, Download } from "lucide-react";
import { jsPDF } from "jspdf";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ANALYSIS_FOCUS_OPTIONS,
  isSatelliteAnalysisResult,
} from "@/lib/satellite-analysis";
import type { SatelliteSceneResult } from "@/lib/satellite-analysis";

interface ReportGeneratorProps {
  analysisData: unknown;
  region?: string;
}

function downloadSatelliteReport(analysisData: unknown, region?: string) {
  if (!isSatelliteAnalysisResult(analysisData)) return;

  const report = new jsPDF();
  const pageWidth = report.internal.pageSize.getWidth();
  const pageHeight = report.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  const focusLabel = ANALYSIS_FOCUS_OPTIONS.find((option) => option.value === analysisData.focus)?.label
    ?? analysisData.focus;
  let cursorY = 20;

  const addText = (text: string, fontSize = 10, bold = false) => {
    report.setFont("helvetica", bold ? "bold" : "normal");
    report.setFontSize(fontSize);
    const lines = report.splitTextToSize(text, contentWidth);
    const lineHeight = fontSize * 0.3528 * 1.2;
    const requiredHeight = lines.length * lineHeight;
    if (cursorY + requiredHeight > pageHeight - margin) {
      report.addPage();
      cursorY = margin;
    }
    report.text(lines, margin, cursorY);
    cursorY += requiredHeight + 2;
  };

  const addScene = (label: string, scene: SatelliteSceneResult) => {
    addText(label, 11, true);
    addText(`Acquired: ${scene.acquired_at ?? "date unavailable"}`);
    addText(`Scene: ${scene.scene_id}`);
    addText(`Source: ${scene.catalog} / ${scene.collection ?? "collection not reported"}`);
    addText(`Catalog cloud cover: ${scene.catalog_cloud_cover_percent == null
      ? "not reported"
      : `${scene.catalog_cloud_cover_percent.toFixed(1)}%`}`);
    if (scene.item_url) addText(`STAC record: ${scene.item_url}`, 8);
    const metadata = scene.metadata;
    if (metadata.platform) addText(`Platform: ${metadata.platform}`);
    if (metadata.instruments.length > 0) addText(`Instrument(s): ${metadata.instruments.join(", ")}`);
    if (metadata.product_type || metadata.processing_level) {
      addText(`Product/processing level: ${metadata.product_type ?? metadata.processing_level}`);
    }
    if (metadata.processing_baseline) addText(`Processing baseline: ${metadata.processing_baseline}`);
    if (metadata.tile_id) addText(`Tile: ${metadata.tile_id}`);
    if (metadata.wrs_path != null || metadata.wrs_row != null) {
      addText(`WRS path/row: ${metadata.wrs_path ?? "?"}/${metadata.wrs_row ?? "?"}`);
    }
    if (metadata.relative_orbit != null || metadata.absolute_orbit != null) {
      addText(`Orbit (relative/absolute): ${metadata.relative_orbit ?? "?"}/${metadata.absolute_orbit ?? "?"}`);
    }
    if (metadata.sun_elevation_deg != null || metadata.sun_azimuth_deg != null) {
      addText(
        `Sun elevation/azimuth: ${metadata.sun_elevation_deg ?? "?"}°/${metadata.sun_azimuth_deg ?? "?"}°`,
      );
    }
    if (metadata.projection_epsg != null) addText(`Projection: EPSG:${metadata.projection_epsg}`);
    if (metadata.scene_bbox) {
      addText(`Scene footprint WGS84 (min lon, min lat, max lon, max lat): ${metadata.scene_bbox.join(", ")}`);
    }
    if (metadata.record_updated_at) addText(`Catalog record updated: ${metadata.record_updated_at}`);
    addText(`Input assets: ${metadata.assets_used.map((asset) =>
      `${asset.key}${asset.gsd_m ? ` (${asset.gsd_m} m)` : ""}`
    ).join(", ")}`);
    if (metadata.license) addText(`License identifier: ${metadata.license}`);
    if (metadata.license_url) addText(`License: ${metadata.license_url}`, 8);
    if (metadata.collection_url) addText(`Collection details: ${metadata.collection_url}`, 8);
  };

  report.setProperties({
    title: `Dagawie Intelligence - ${focusLabel} comparison`,
    subject: `Satellite index comparison for ${region || analysisData.region}`,
    author: "Dagawie Intelligence",
  });
  addText("Dagawie Intelligence", 16, true);
  addText("Satellite Index Comparison Report", 13, true);
  addText(`Area: ${region || analysisData.region}`);
  addText(`Focus: ${focusLabel}`);
  addText(`Requested period: ${analysisData.requested_period.start_date} to ${analysisData.requested_period.end_date}`);
  addText(`Area of interest: ${analysisData.aoi_area_km2.toFixed(3)} km²`);
  addText(`Sensor: ${analysisData.sensor}; ${analysisData.resolution_note}`);
  addText("Summary", 11, true);
  addText(analysisData.summary);
  addText("Index statistics (mean values)", 11, true);

  for (const [index, difference] of Object.entries(analysisData.index_differences)) {
    const baseline = analysisData.baseline.indices[index];
    const comparison = analysisData.comparison.indices[index];
    if (!baseline || !comparison) continue;
    const signedDifference = difference > 0 ? `+${difference.toFixed(3)}` : difference.toFixed(3);
    addText(
      `${index.toUpperCase()}: ${baseline.mean.toFixed(3)} -> ${comparison.mean.toFixed(3)} `
      + `(difference ${signedDifference}); valid area ${baseline.valid_area_percent}% / `
      + `${comparison.valid_area_percent}%`,
    );
  }

  addScene("Earlier acquisition provenance", analysisData.baseline);
  addScene("Later acquisition provenance", analysisData.comparison);
  addText("Processing", 11, true);
  addText(`Method: ${analysisData.processing.method}`);
  addText(`Cloud mask: ${analysisData.processing.mask}`);
  addText(`Processed: ${analysisData.processing.processed_at}`);
  addText("Limitations", 11, true);
  for (const limitation of analysisData.processing.limitations) addText(`- ${limitation}`);

  const filename = (region || analysisData.region)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "selected-area";
  report.save(`dagawie-satellite-comparison-${filename}.pdf`);
}

const ReportGenerator = ({ analysisData, region }: ReportGeneratorProps) => {
  if (!isSatelliteAnalysisResult(analysisData)) {
    return (
      <Card className="p-4 border-amber-500/30 bg-amber-500/5" role="status">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
          <div className="space-y-1">
            <p className="text-sm font-semibold">Measured satellite report unavailable for this result</p>
            <p className="text-sm text-muted-foreground">
              PDF evidence reports are generated only from measured satellite index comparisons, not
              model-assisted search responses.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Button
      variant="outline"
      onClick={() => downloadSatelliteReport(analysisData, region)}
    >
      <Download className="mr-2 h-4 w-4" />
      Download PDF report
    </Button>
  );
};

export default ReportGenerator;
