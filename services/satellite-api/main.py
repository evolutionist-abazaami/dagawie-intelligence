import base64
import hmac
import os
import re

# Serverless hosts such as Vercel run Amazon Linux with a read-only file
# system. GDAL's bundled curl looks for Debian's CA bundle, and PROJ wants a
# writable user directory, so point both at paths that exist there. On the
# Codespace or in Docker these defaults are already right and nothing changes.
if not os.path.exists("/etc/ssl/certs/ca-certificates.crt"):
    for _bundle in ("/etc/pki/tls/certs/ca-bundle.crt", "/etc/ssl/cert.pem"):
        if os.path.exists(_bundle):
            os.environ.setdefault("CURL_CA_BUNDLE", _bundle)
            break
if os.environ.get("VERCEL"):
    os.environ.setdefault("PROJ_USER_WRITABLE_DIRECTORY", "/tmp/proj")
    os.environ.setdefault("XDG_CACHE_HOME", "/tmp")

# rasterio's GDAL needs libexpat, which Vercel's runtime image lacks. Load the
# vendored copy before rasterio is imported, only if the system has none.
try:
    import ctypes

    ctypes.CDLL("libexpat.so.1")
except OSError:
    _expat = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vendor", "lib", "libexpat.so.1")
    if os.path.exists(_expat):
        ctypes.CDLL(_expat, mode=ctypes.RTLD_GLOBAL)
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal

import numpy as np
import planetary_computer
import rasterio
import rasterio.io
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, model_validator
from pyproj import Geod, Transformer
from pystac import Item
from pystac_client import Client
from rasterio.enums import Resampling
from rasterio.features import geometry_mask, geometry_window
from rasterio.warp import reproject, transform_geom
from rasterio.windows import Window, transform as window_transform
from shapely.geometry import shape
from shapely.ops import transform as transform_shape

app = FastAPI(title="Dagawie Satellite Analysis API", version="1.0.0")

EARTH_SEARCH_URL = "https://earth-search.aws.element84.com/v1"
PLANETARY_COMPUTER_URL = "https://planetarycomputer.microsoft.com/api/stac/v1"
CATALOGS = (
    ("element84-earth-search", EARTH_SEARCH_URL, False),
    ("microsoft-planetary-computer", PLANETARY_COMPUTER_URL, True),
)
SENSORS = {
    "sentinel-2": {
        "collection": "sentinel-2-l2a",
        "assets": {
            "red": ("red", "B04"),
            "green": ("green", "B03"),
            "nir": ("nir", "B08"),
            "swir16": ("swir16", "B11"),
            "swir22": ("swir22", "B12"),
            "qa": ("scl", "SCL"),
        },
        "qa_kind": "scl",
        "resolution_label": "10 m native; indices using SWIR are resampled to the red-band grid",
    },
    "landsat": {
        "collection": "landsat-c2-l2",
        "assets": {
            "red": ("red", "red"),
            "green": ("green", "green"),
            "nir": ("nir08", "nir08"),
            "swir16": ("swir16", "swir16"),
            "swir22": ("swir22", "swir22"),
            "qa": ("qa_pixel", "qa"),
        },
        "qa_kind": "landsat",
        "resolution_label": "30 m",
    },
}
INDEX_FORMULAS = {
    "ndvi": ("nir", "red"),
    "ndwi": ("green", "nir"),
    "ndmi": ("nir", "swir16"),
    "nbr": ("nir", "swir22"),
    "ndbi": ("swir16", "nir"),
}
MAX_AOI_AREA_KM2 = 50
MAX_PIXELS = 5_000_000
SCENE_WINDOW_DAYS = 30
MIN_COMPARISON_DAYS = 120
MIN_VALID_FRACTION = 0.1
MAX_SCENE_CANDIDATES = 2
GEOD = Geod(ellps="WGS84")
FOCUS_INDICES = {
    "vegetation": "ndvi",
    "water": "ndwi",
    "moisture": "ndmi",
    "burn": "nbr",
    "built_up": "ndbi",
}
PREVIEW_MAX_SIDE = 640
# Display ranges and colour ramps (low -> mid -> high) for map previews.
PREVIEW_STYLES = {
    "ndvi": ((-0.1, 0.8), ((165, 0, 38), (255, 255, 191), (0, 104, 55))),
    "ndwi": ((-0.6, 0.4), ((140, 81, 10), (245, 245, 245), (1, 102, 204))),
    "ndmi": ((-0.4, 0.5), ((140, 81, 10), (245, 245, 245), (1, 102, 94))),
    "nbr": ((-0.3, 0.7), ((127, 39, 4), (255, 255, 191), (0, 104, 55))),
    "ndbi": ((-0.5, 0.3), ((26, 152, 80), (245, 245, 245), (165, 0, 38))),
}


class AnalysisRequest(BaseModel):
    region: str = Field(min_length=1, max_length=160)
    geometry: dict[str, Any]
    start_date: date
    end_date: date
    focus: Literal["vegetation", "water", "moisture", "burn", "built_up"] = "vegetation"

    @model_validator(mode="after")
    def validate_period(self):
        today = datetime.now(timezone.utc).date()
        if self.end_date <= self.start_date:
            raise ValueError("End date must be after start date")
        if (self.end_date - self.start_date).days < MIN_COMPARISON_DAYS:
            raise ValueError(f"Choose dates at least {MIN_COMPARISON_DAYS} days apart")
        if self.start_date < date(1982, 8, 22):
            raise ValueError("Landsat archive coverage begins on 1982-08-22")
        if self.end_date > today:
            raise ValueError("End date cannot be in the future")
        return self


@dataclass
class Scene:
    item: Item
    provider: str
    is_planetary_computer: bool
    sensor: str


class StacCatalogUnavailableError(Exception):
    pass


def validate_aoi(geometry: dict[str, Any]) -> tuple[dict[str, Any], float]:
    try:
        geom = shape(geometry)
    except Exception as exc:
        raise ValueError("Area of interest must be a valid GeoJSON polygon") from exc

    if geom.geom_type not in {"Polygon", "MultiPolygon"} or geom.is_empty or not geom.is_valid:
        raise ValueError("Area of interest must be a valid Polygon or MultiPolygon")
    polygon_count = len(geom.geoms) if geom.geom_type == "MultiPolygon" else 1
    boundary_points = sum(
        len(polygon.exterior.coords) + sum(len(ring.coords) for ring in polygon.interiors)
        for polygon in (geom.geoms if geom.geom_type == "MultiPolygon" else [geom])
    )
    if polygon_count > 100 or boundary_points > 500:
        raise ValueError("Area of interest is limited to 100 polygons and 500 boundary points")

    min_x, min_y, max_x, max_y = geom.bounds
    if min_x < -30 or max_x > 65 or min_y < -40 or max_y > 45:
        raise ValueError("Area of interest must be within Africa and nearby islands")

    area_m2, _ = GEOD.geometry_area_perimeter(geom)
    area_km2 = abs(area_m2) / 1_000_000
    if area_km2 <= 0 or area_km2 > MAX_AOI_AREA_KM2:
        raise ValueError(f"Area of interest must be greater than zero and at most {MAX_AOI_AREA_KM2} km²")
    return geom.__geo_interface__, area_km2


def _scene_window(anchor: date) -> tuple[datetime, datetime]:
    start = datetime.combine(anchor - timedelta(days=SCENE_WINDOW_DAYS), datetime.min.time(), timezone.utc)
    latest = min(anchor + timedelta(days=SCENE_WINDOW_DAYS), datetime.now(timezone.utc).date())
    end = datetime.combine(latest, datetime.max.time(), timezone.utc)
    return start, end


def _coverage_ratio(item: Item, aoi_geojson: dict[str, Any]) -> float:
    if not item.geometry:
        return 0
    item_geometry = shape(item.geometry)
    aoi = shape(aoi_geojson)
    equal_area = Transformer.from_crs("EPSG:4326", "EPSG:6933", always_xy=True).transform
    projected_item = transform_shape(equal_area, item_geometry)
    projected_aoi = transform_shape(equal_area, aoi)
    if projected_aoi.area == 0:
        return 0
    return projected_item.intersection(projected_aoi).area / projected_aoi.area


def find_scenes(anchor: date, aoi_geojson: dict[str, Any], sensor: str) -> list[Scene]:
    start, end = _scene_window(anchor)
    collection = SENSORS[sensor]["collection"]
    candidates: list[tuple[float, int, Scene]] = []
    provider_failures = 0

    for provider, catalog_url, is_planetary in CATALOGS:
        try:
            catalog = Client.open(catalog_url)
            search = catalog.search(
                collections=[collection],
                intersects=aoi_geojson,
                datetime=f"{start.isoformat()}/{end.isoformat()}",
                max_items=30,
            )
            for item in search.items():
                if _coverage_ratio(item, aoi_geojson) < 0.95:
                    continue
                cloud = item.properties.get("eo:cloud_cover")
                cloud_score = float(cloud) if cloud is not None else 100.0
                acquired = item.datetime.date() if item.datetime else anchor
                distance = abs((acquired - anchor).days)
                candidates.append((cloud_score, distance, Scene(item, provider, is_planetary, sensor)))
        except Exception as exc:
            provider_failures += 1
            print(f"STAC search failed for {provider}/{collection}: {type(exc).__name__}")

    if not candidates:
        if provider_failures == len(CATALOGS):
            raise StacCatalogUnavailableError
        return []
    candidates.sort(key=lambda result: (result[0], result[1]))
    unique_scenes: list[Scene] = []
    seen_scene_ids: set[str] = set()
    for _, _, scene in candidates:
        if scene.item.id not in seen_scene_ids:
            unique_scenes.append(scene)
            seen_scene_ids.add(scene.item.id)
        if len(unique_scenes) >= MAX_SCENE_CANDIDATES:
            break
    return unique_scenes


def _asset_href(scene: Scene, logical_name: str) -> str:
    asset_key = _asset_key(scene, logical_name)
    item = planetary_computer.sign(scene.item) if scene.is_planetary_computer else scene.item
    asset = item.assets.get(asset_key)
    if asset and asset.href:
        return asset.href
    raise ValueError(f"Scene {scene.item.id} is missing the {logical_name} band")


def _asset_key(scene: Scene, logical_name: str) -> str:
    for alias in SENSORS[scene.sensor]["assets"][logical_name]:
        asset = scene.item.assets.get(alias)
        if asset and asset.href:
            return alias
    raise ValueError(f"Scene {scene.item.id} is missing the {logical_name} band")


def _metadata_value(properties: dict[str, Any], *keys: str) -> Any:
    return next((properties[key] for key in keys if properties.get(key) is not None), None)


def scene_metadata(scene: Scene) -> dict[str, Any]:
    properties = scene.item.properties
    instruments = properties.get("instruments")
    if isinstance(instruments, str):
        instruments = [instruments]
    if not isinstance(instruments, list):
        instruments = []
    tile_id = _metadata_value(properties, "s2:tile_id", "s2:mgrs_tile")
    if not tile_id:
        mgrs_parts = (
            properties.get("mgrs:utm_zone"),
            properties.get("mgrs:latitude_band"),
            properties.get("mgrs:grid_square"),
        )
        if all(part is not None for part in mgrs_parts):
            tile_id = "".join(str(part) for part in mgrs_parts)
    if not tile_id:
        product_id = properties.get("s2:product_uri") or scene.item.id
        tile_match = re.search(
            r"(?:^|[_-])T?(\d{1,2}[C-HJ-NP-X][A-HJ-NP-Z]{2})(?=[_.-]|$)",
            str(product_id),
        )
        if tile_match:
            tile_id = tile_match.group(1)
    bbox = scene.item.bbox
    if bbox and len(bbox) == 6:
        scene_bbox = [bbox[0], bbox[1], bbox[3], bbox[4]]
    elif bbox and len(bbox) >= 4:
        scene_bbox = bbox[:4]
    else:
        scene_bbox = None

    license_links = scene.item.get_links("license")
    collection_links = scene.item.get_links("collection")
    used_assets = []
    for logical_name in ("red", "green", "nir", "swir16", "swir22", "qa"):
        asset_key = _asset_key(scene, logical_name)
        asset = scene.item.assets[asset_key]
        used_assets.append({
            "key": asset_key,
            "title": asset.title,
            "media_type": asset.media_type,
            "gsd_m": asset.extra_fields.get("gsd"),
            "roles": asset.roles or [],
        })

    return {
        "platform": properties.get("platform"),
        "constellation": properties.get("constellation"),
        "instruments": instruments,
        "processing_level": _metadata_value(
            properties,
            "landsat:processing_level",
            "processing:level",
        ),
        "product_type": properties.get("s2:product_type"),
        "processing_baseline": properties.get("s2:processing_baseline"),
        "tile_id": tile_id,
        "wrs_path": properties.get("landsat:wrs_path"),
        "wrs_row": properties.get("landsat:wrs_row"),
        "orbit_state": properties.get("sat:orbit_state"),
        "relative_orbit": properties.get("sat:relative_orbit"),
        "absolute_orbit": properties.get("sat:absolute_orbit"),
        "sun_azimuth_deg": properties.get("view:sun_azimuth"),
        "sun_elevation_deg": properties.get("view:sun_elevation"),
        "projection_epsg": properties.get("proj:epsg"),
        "scene_bbox": scene_bbox,
        "record_created_at": properties.get("created"),
        "record_updated_at": properties.get("updated"),
        "license": properties.get("license"),
        "license_url": license_links[0].href if license_links else None,
        "collection_url": collection_links[0].href if collection_links else None,
        "assets_used": used_assets,
    }


def _read_band(
    href: str,
    destination_transform,
    destination_crs,
    width: int,
    height: int,
    *,
    sensor: str,
    categorical: bool = False,
) -> np.ndarray:
    with rasterio.open(href) as source:
        dtype = "uint16" if categorical else "float32"
        fill_value = 0 if categorical else np.nan
        destination = np.full((height, width), fill_value, dtype=dtype)
        resampling = Resampling.nearest if categorical else Resampling.bilinear
        reproject(
            source=rasterio.band(source, 1),
            destination=destination,
            src_transform=source.transform,
            src_crs=source.crs,
            src_nodata=source.nodata,
            dst_transform=destination_transform,
            dst_crs=destination_crs,
            dst_nodata=fill_value,
            resampling=resampling,
            init_dest_nodata=True,
        )
        if categorical:
            return destination

        scale = source.scales[0] if source.scales and source.scales[0] not in (None, 1.0) else None
        offset = source.offsets[0] if source.offsets and source.offsets[0] not in (None, 0.0) else None
        if scale is None:
            scale = 0.0000275 if sensor == "landsat" else 0.0001
        if offset is None:
            offset = -0.2 if sensor == "landsat" else -0.1
        destination *= float(scale)
        destination += float(offset)
        return destination


def _scene_arrays(
    scene: Scene, aoi_geojson: dict[str, Any]
) -> tuple[dict[str, np.ndarray], np.ndarray, int, float, Any, Any]:
    red_href = _asset_href(scene, "red")

    with rasterio.Env(
        GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
        GDAL_HTTP_MULTIRANGE="YES",
        GDAL_HTTP_MAX_RETRY="3",
        GDAL_HTTP_RETRY_DELAY="1",
    ):
        with rasterio.open(red_href) as reference:
            projected_geometry = transform_geom("EPSG:4326", reference.crs, aoi_geojson)
            try:
                window = geometry_window(reference, [projected_geometry]).round_offsets().round_lengths()
            except Exception as exc:
                raise ValueError("Selected scene does not cover the chosen area") from exc
            full_window = Window(0, 0, reference.width, reference.height)
            window = window.intersection(full_window)
            if window.width <= 0 or window.height <= 0:
                raise ValueError("Selected scene does not cover the chosen area")
            width, height = int(window.width), int(window.height)
            if width * height > MAX_PIXELS:
                raise ValueError("Area is too large at the selected scene resolution")
            destination_transform = window_transform(window, reference.transform)
            destination_crs = reference.crs
            resolution = float(max(abs(reference.transform.a), abs(reference.transform.e)))

        inside_aoi = geometry_mask(
            [projected_geometry],
            out_shape=(height, width),
            transform=destination_transform,
            invert=True,
        )

        bands = {
            name: _read_band(
                _asset_href(scene, name),
                destination_transform,
                destination_crs,
                width,
                height,
                sensor=scene.sensor,
            )
            for name in ("red", "green", "nir", "swir16", "swir22")
        }
        qa = _read_band(
            _asset_href(scene, "qa"),
            destination_transform,
            destination_crs,
            width,
            height,
            sensor=scene.sensor,
            categorical=True,
        )

    if SENSORS[scene.sensor]["qa_kind"] == "scl":
        clear_pixels = ~np.isin(qa, [0, 1, 3, 8, 9, 10, 11])
    else:
        qa_bits = qa.astype(np.uint32)
        invalid_bits = sum(1 << bit for bit in (0, 1, 2, 3, 4, 5))
        clear_pixels = (qa_bits & invalid_bits) == 0

    valid_mask = inside_aoi & clear_pixels
    return (
        bands,
        valid_mask,
        int(np.count_nonzero(inside_aoi)),
        resolution,
        destination_transform,
        destination_crs,
    )


def _index_values(bands: dict[str, np.ndarray], valid_mask: np.ndarray, index_name: str) -> np.ndarray:
    positive_band, negative_band = INDEX_FORMULAS[index_name]
    positive = bands[positive_band]
    negative = bands[negative_band]
    denominator = positive + negative
    valid = valid_mask & np.isfinite(positive) & np.isfinite(negative) & (np.abs(denominator) > 1e-6)
    values = np.full(positive.shape, np.nan, dtype=np.float32)
    np.divide(positive - negative, denominator, out=values, where=valid)
    values[~valid | (values < -1) | (values > 1)] = np.nan
    return values


def render_index_preview(values: np.ndarray, index_name: str, transform, crs) -> dict[str, Any] | None:
    """Colour an index grid into a small transparent PNG with lon/lat corner coordinates."""
    height, width = values.shape
    if height == 0 or width == 0 or not np.isfinite(values).any():
        return None
    step = max(1, int(np.ceil(max(height, width) / PREVIEW_MAX_SIDE)))
    sampled = values[::step, ::step]
    (low, high), (low_rgb, mid_rgb, high_rgb) = PREVIEW_STYLES[index_name]
    position = np.clip((sampled - low) / (high - low), 0, 1)
    position = np.nan_to_num(position, nan=0.0)
    lower_half = position < 0.5
    t = np.where(lower_half, position * 2, (position - 0.5) * 2)
    rgba = np.zeros((4, *sampled.shape), dtype=np.uint8)
    for channel in range(3):
        start = np.where(lower_half, low_rgb[channel], mid_rgb[channel])
        end = np.where(lower_half, mid_rgb[channel], high_rgb[channel])
        rgba[channel] = np.round(start + (end - start) * t).astype(np.uint8)
    rgba[3] = np.where(np.isfinite(sampled), 230, 0).astype(np.uint8)

    with rasterio.io.MemoryFile() as memory_file:
        with memory_file.open(
            driver="PNG", width=sampled.shape[1], height=sampled.shape[0], count=4, dtype="uint8"
        ) as png:
            png.write(rgba)
        encoded = base64.b64encode(memory_file.read()).decode("ascii")

    to_lon_lat = Transformer.from_crs(crs, "EPSG:4326", always_xy=True).transform
    corners = []
    for column, row in ((0, 0), (width, 0), (width, height), (0, height)):
        x, y = transform * (column, row)
        lon, lat = to_lon_lat(x, y)
        corners.append([round(lon, 7), round(lat, 7)])
    return {
        "index": index_name,
        "image": f"data:image/png;base64,{encoded}",
        "coordinates": corners,
        "display_range": [low, high],
        "colors": [f"rgb{low_rgb}", f"rgb{mid_rgb}", f"rgb{high_rgb}"],
    }


def compute_index_statistics(
    bands: dict[str, np.ndarray],
    valid_mask: np.ndarray,
    aoi_pixel_count: int,
) -> dict[str, dict[str, float | int]]:
    statistics: dict[str, dict[str, float | int]] = {}
    for index_name, (positive_band, negative_band) in INDEX_FORMULAS.items():
        positive = bands[positive_band]
        negative = bands[negative_band]
        denominator = positive + negative
        valid = valid_mask & np.isfinite(positive) & np.isfinite(negative) & (np.abs(denominator) > 1e-6)
        values = np.full(positive.shape, np.nan, dtype=np.float32)
        np.divide(positive - negative, denominator, out=values, where=valid)
        valid &= np.isfinite(values) & (values >= -1) & (values <= 1)
        values = values[valid]
        if values.size == 0:
            continue
        statistics[index_name] = {
            "min": round(float(np.min(values)), 6),
            "max": round(float(np.max(values)), 6),
            "mean": round(float(np.mean(values)), 6),
            "std": round(float(np.std(values)), 6),
            "valid_pixel_count": int(values.size),
            "valid_area_percent": round(100 * values.size / max(aoi_pixel_count, 1), 2),
        }
    return statistics


def analyze_scene(scene: Scene, aoi_geojson: dict[str, Any], focus_index: str = "ndvi") -> dict[str, Any]:
    try:
        bands, valid_mask, aoi_pixel_count, resolution, grid_transform, grid_crs = _scene_arrays(
            scene, aoi_geojson
        )
    except rasterio.errors.RasterioError as exc:
        raise ValueError(f"Could not read scene {scene.item.id}: {exc}") from exc

    indices = compute_index_statistics(bands, valid_mask, aoi_pixel_count)
    if not indices or max(value["valid_area_percent"] for value in indices.values()) < MIN_VALID_FRACTION * 100:
        raise ValueError(f"Scene {scene.item.id} has too little cloud-free coverage for the selected area")

    acquired = scene.item.datetime.isoformat() if scene.item.datetime else None
    return {
        "scene_id": scene.item.id,
        "catalog": scene.provider,
        "collection": scene.item.collection_id,
        "acquired_at": acquired,
        "catalog_cloud_cover_percent": scene.item.properties.get("eo:cloud_cover"),
        "native_resolution_m": resolution,
        "item_url": scene.item.get_self_href(),
        "metadata": scene_metadata(scene),
        "indices": indices,
        "preview": _safe_preview(bands, valid_mask, focus_index, grid_transform, grid_crs),
    }


def _safe_preview(bands, valid_mask, focus_index, grid_transform, grid_crs) -> dict[str, Any] | None:
    try:
        return render_index_preview(
            _index_values(bands, valid_mask, focus_index), focus_index, grid_transform, grid_crs
        )
    except Exception as exc:  # A preview must never break the measured result.
        print(f"Preview rendering failed: {exc}")
        return None


def build_summary(baseline: dict[str, Any], comparison: dict[str, Any], focus: str) -> str:
    index_name = FOCUS_INDICES[focus]
    first = baseline["indices"].get(index_name)
    second = comparison["indices"].get(index_name)
    if not first or not second:
        return f"The selected imagery did not provide enough valid pixels to calculate {index_name.upper()} for both dates."
    delta = second["mean"] - first["mean"]
    direction = "increased" if delta > 0 else "decreased" if delta < 0 else "was unchanged"
    return (
        f"Mean {index_name.upper()} {direction} by {abs(delta):.3f} between the two selected acquisitions. "
        "This is a spectral-index difference, not a confirmed environmental cause, hazard assessment, or official LDN indicator."
    )


def run_analysis(request: AnalysisRequest) -> dict[str, Any]:
    aoi_geojson, area_km2 = validate_aoi(request.geometry)
    catalogs_unavailable = False
    with rasterio.Env(
        GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
        GDAL_HTTP_MULTIRANGE="YES",
        GDAL_HTTP_MAX_RETRY="3",
        GDAL_HTTP_RETRY_DELAY="1",
    ):
        focus_index = FOCUS_INDICES[request.focus]
        for sensor in SENSORS:
            try:
                baseline_scenes = find_scenes(request.start_date, aoi_geojson, sensor)
                comparison_scenes = find_scenes(request.end_date, aoi_geojson, sensor)
            except StacCatalogUnavailableError:
                catalogs_unavailable = True
                continue
            if not baseline_scenes or not comparison_scenes:
                continue
            analyzed_scenes: dict[str, dict[str, Any]] = {}
            failed_scenes: set[str] = set()
            for baseline_scene in baseline_scenes:
                for comparison_scene in comparison_scenes:
                    pair: list[dict[str, Any]] = []
                    pair_failed = False
                    for scene in (baseline_scene, comparison_scene):
                        scene_key = f"{scene.provider}:{scene.item.id}"
                        if scene_key in failed_scenes:
                            pair_failed = True
                            break
                        if scene_key not in analyzed_scenes:
                            try:
                                analyzed_scenes[scene_key] = analyze_scene(scene, aoi_geojson, focus_index)
                            except ValueError as exc:
                                print(f"Skipping {sensor} scene {scene.item.id}: {exc}")
                                failed_scenes.add(scene_key)
                                pair_failed = True
                                break
                        pair.append(analyzed_scenes[scene_key])
                    if pair_failed:
                        continue

                    baseline, comparison = pair
                    if focus_index not in baseline["indices"] or focus_index not in comparison["indices"]:
                        continue
                    return {
                        "analysis_type": "two_scene_spectral_index_comparison",
                        "region": request.region,
                        "focus": request.focus,
                        "aoi_area_km2": round(area_km2, 3),
                        "requested_period": {
                            "start_date": request.start_date.isoformat(),
                            "end_date": request.end_date.isoformat(),
                        },
                        "sensor": sensor,
                        "resolution_note": SENSORS[sensor]["resolution_label"],
                        "baseline": baseline,
                        "comparison": comparison,
                        "index_differences": {
                            index: round(
                                comparison["indices"][index]["mean"] - baseline["indices"][index]["mean"],
                                6,
                            )
                            for index in baseline["indices"].keys() & comparison["indices"].keys()
                        },
                        "summary": build_summary(baseline, comparison, request.focus),
                        "processing": {
                            "method": "Cloud-masked surface-reflectance band ratios; valid-pixel min/max/mean/std",
                            "mask": "Sentinel-2 Scene Classification Layer or Landsat Collection 2 QA_PIXEL",
                            "processed_at": datetime.now(timezone.utc).isoformat(),
                            "limitations": [
                                "Uses one selected acquisition near each requested date, not a seasonal composite or validated time series.",
                                "Differences are descriptive spectral changes and do not establish cause.",
                                "Not an official UNCCD/LDN indicator or a substitute for field validation.",
                            ],
                        },
                    }

    if catalogs_unavailable:
        raise HTTPException(status_code=503, detail="Open satellite data catalogs are temporarily unavailable")
    raise HTTPException(
        status_code=404,
        detail="No usable cloud-masked Sentinel-2 or Landsat scene pair was found for this area and date range.",
    )


@app.get("/healthz")
def health_check():
    return {"status": "ok"}


@app.post("/v1/analyze")
def analyze(
    request: AnalysisRequest,
    analysis_key: str | None = Header(default=None, alias="x-dagawie-analysis-key"),
):
    expected_key = os.getenv("DAGAWIE_ANALYSIS_API_KEY")
    if not expected_key or not analysis_key or not hmac.compare_digest(analysis_key, expected_key):
        raise HTTPException(status_code=401, detail="Invalid service credentials")

    try:
        validate_aoi(request.geometry)
        return run_analysis(request)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
