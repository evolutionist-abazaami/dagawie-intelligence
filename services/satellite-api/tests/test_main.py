from datetime import datetime, timezone

import numpy as np
import pytest
from fastapi.testclient import TestClient
from pystac import Asset, Item, Link

from main import AnalysisRequest, Scene, app, compute_index_statistics, scene_metadata, validate_aoi


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_health_check(client):
    response = client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_validate_aoi_accepts_small_polygon_in_ghana():
    geometry, area = validate_aoi({
        "type": "Polygon",
        "coordinates": [[
            [-0.20, 5.60],
            [-0.19, 5.60],
            [-0.19, 5.61],
            [-0.20, 5.61],
            [-0.20, 5.60],
        ]],
    })

    assert geometry["type"] == "Polygon"
    assert 0 < area < 2


def test_validate_aoi_rejects_out_of_africa_and_oversized_areas():
    with pytest.raises(ValueError, match="within Africa"):
        validate_aoi({
            "type": "Polygon",
            "coordinates": [[[120, 10], [121, 10], [121, 11], [120, 11], [120, 10]]],
        })

    with pytest.raises(ValueError, match="at most"):
        validate_aoi({
            "type": "Polygon",
            "coordinates": [[[-1, 5], [1, 5], [1, 7], [-1, 7], [-1, 5]]],
        })


def test_analysis_request_requires_separated_historical_dates():
    with pytest.raises(ValueError, match="at least 120 days"):
        AnalysisRequest(
            region="Accra",
            geometry={"type": "Polygon", "coordinates": []},
            start_date="2024-01-01",
            end_date="2024-02-01",
        )


def test_scene_metadata_exposes_stac_provenance_without_asset_urls():
    item = Item(
        id="sentinel-test-scene",
        geometry={"type": "Polygon", "coordinates": [[[-1, 5], [0, 5], [0, 6], [-1, 6], [-1, 5]]]},
        bbox=[-1, 5, 0, 6],
        datetime=datetime(2024, 1, 1, tzinfo=timezone.utc),
        properties={
            "platform": "sentinel-2a",
            "constellation": "sentinel-2",
            "instruments": ["msi"],
            "eo:cloud_cover": 8.5,
            "s2:product_type": "S2MSI2A",
            "s2:processing_baseline": "05.09",
            "mgrs:utm_zone": 30,
            "mgrs:latitude_band": "N",
            "mgrs:grid_square": "YM",
            "view:sun_elevation": 62.3,
            "view:sun_azimuth": 121.4,
            "proj:epsg": 32630,
            "created": "2024-01-02T00:00:00Z",
        },
    )
    for asset_key in ("red", "green", "nir", "swir16", "swir22", "scl"):
        item.add_asset(asset_key, Asset(
            href=f"https://example.com/{asset_key}.tif?signature=do-not-expose",
            media_type="image/tiff",
            roles=["data"],
            title=f"{asset_key} band",
            extra_fields={"gsd": 20},
        ))
    item.add_link(Link(
        rel="license",
        target="https://example.com/license",
        media_type="text/html",
    ))
    item.add_link(Link(
        rel="collection",
        target="https://example.com/collection",
        media_type="application/json",
    ))

    scene = Scene(
        item=item,
        provider="element84-earth-search",
        is_planetary_computer=False,
        sensor="sentinel-2",
    )
    metadata = scene_metadata(scene)

    assert metadata["platform"] == "sentinel-2a"
    assert metadata["instruments"] == ["msi"]
    assert metadata["product_type"] == "S2MSI2A"
    assert metadata["tile_id"] == "30NYM"
    assert metadata["projection_epsg"] == 32630
    assert metadata["scene_bbox"] == [-1, 5, 0, 6]
    assert metadata["record_created_at"] == "2024-01-02T00:00:00Z"
    assert [asset["key"] for asset in metadata["assets_used"]] == [
        "red", "green", "nir", "swir16", "swir22", "scl",
    ]
    assert all("href" not in asset for asset in metadata["assets_used"])
    assert all("signature" not in str(asset) for asset in metadata["assets_used"])
    assert metadata["license_url"] == "https://example.com/license"
    assert metadata["collection_url"] == "https://example.com/collection"

    item.properties["s2:mgrs_tile"] = "30NZM"
    assert scene_metadata(scene)["tile_id"] == "30NZM"
    item.properties.pop("s2:mgrs_tile")
    item.properties["s2:product_uri"] = "S2A_MSIL2A_20240101_N0509_R065_T30NZM_20240101T155751.SAFE"
    for key in ("mgrs:utm_zone", "mgrs:latitude_band", "mgrs:grid_square"):
        item.properties.pop(key)
    assert scene_metadata(scene)["tile_id"] == "30NZM"


def test_analyze_requires_service_key(client, monkeypatch):
    monkeypatch.setenv("DAGAWIE_ANALYSIS_API_KEY", "test-service-key")
    response = client.post(
        "/v1/analyze",
        json={
            "region": "Test",
            "geometry": {"type": "Polygon", "coordinates": []},
            "start_date": "2023-01-01",
            "end_date": "2024-01-01",
        },
    )

    assert response.status_code == 401


def test_analyze_validates_area_after_authentication(client, monkeypatch):
    monkeypatch.setenv("DAGAWIE_ANALYSIS_API_KEY", "test-service-key")
    response = client.post(
        "/v1/analyze",
        headers={"x-dagawie-analysis-key": "test-service-key"},
        json={
            "region": "Outside Africa",
            "geometry": {
                "type": "Polygon",
                "coordinates": [[[120, 10], [121, 10], [121, 11], [120, 11], [120, 10]]],
            },
            "start_date": "2023-01-01",
            "end_date": "2024-01-01",
        },
    )

    assert response.status_code == 422
    assert "within Africa" in response.json()["detail"]


def test_index_statistics_excludes_invalid_and_out_of_range_pixels():
    bands = {
        "nir": np.array([[0.8, 0.2], [np.nan, 0.1]], dtype=np.float32),
        "red": np.array([[0.2, 0.2], [0.1, 0.0]], dtype=np.float32),
        "green": np.array([[0.4, 0.4], [0.2, 0.1]], dtype=np.float32),
        "swir16": np.array([[0.3, 0.3], [0.2, 0.2]], dtype=np.float32),
        "swir22": np.array([[0.3, 0.3], [0.2, 0.2]], dtype=np.float32),
    }
    results = compute_index_statistics(bands, np.array([[True, True], [True, False]]), 4)

    assert results["ndvi"]["mean"] == pytest.approx(0.3)
    assert results["ndvi"]["valid_pixel_count"] == 2
    assert results["ndvi"]["valid_area_percent"] == 50


def test_render_index_preview_returns_png_and_lon_lat_corners():
    import base64

    from rasterio.crs import CRS
    from rasterio.transform import from_origin

    from main import render_index_preview

    values = np.array([[0.1, 0.5], [np.nan, 0.8]], dtype=np.float32)
    transform = from_origin(800000, 1050000, 10, 10)  # UTM 30N, near Tamale
    preview = render_index_preview(values, "ndvi", transform, CRS.from_epsg(32630))

    assert preview is not None
    assert preview["index"] == "ndvi"
    assert preview["image"].startswith("data:image/png;base64,")
    assert base64.b64decode(preview["image"].split(",", 1)[1])[:8] == b"\x89PNG\r\n\x1a\n"
    assert len(preview["coordinates"]) == 4
    for lon, lat in preview["coordinates"]:
        assert -2 < lon < 0 and 9 < lat < 10


def test_render_index_preview_skips_empty_grids():
    from rasterio.crs import CRS
    from rasterio.transform import from_origin

    from main import render_index_preview

    values = np.full((3, 3), np.nan, dtype=np.float32)
    assert render_index_preview(values, "ndvi", from_origin(0, 0, 10, 10), CRS.from_epsg(32630)) is None
