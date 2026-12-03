"""Best-effort coordinate verification for generated activities."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.services import geo_enrichment
from app.services.geo_enrichment import enrich_activity_locations


class _FakeProvider:
    def __init__(self, results: dict[str, object]) -> None:
        self.results = results
        self.queries: list[str] = []

    async def geocode(self, query: str):
        self.queries.append(query)
        return self.results.get(query.lower())


def _days(activity: dict) -> list[dict]:
    return [{"day_index": 1, "activities": [activity]}]


@pytest.fixture(autouse=True)
def clear_geo_cache():
    geo_enrichment._memo.clear()
    yield
    geo_enrichment._memo.clear()


@pytest.mark.asyncio
async def test_valid_in_region_coordinates_are_kept_and_verified(monkeypatch):
    provider = _FakeProvider({"belagavi, karnataka": SimpleNamespace(
        lat=15.8497, lng=74.4977, display_name="Belagavi, Karnataka, India", verified=True
    )})
    monkeypatch.setattr(geo_enrichment, "get_maps_provider", lambda: provider)
    activity = {
        "name": "Belagavi Fort",
        "location_name": "Belagavi Fort, Fort Road, Belagavi, Karnataka",
        "lat": 15.8497,
        "lng": 74.4977,
    }

    await enrich_activity_locations(_days(activity), "Belagavi, Karnataka")

    assert activity["lat"] == 15.8497
    assert activity["lng"] == 74.4977
    assert activity["location_unverified"] is False


@pytest.mark.asyncio
async def test_missing_coordinates_are_geocoded_from_full_address(monkeypatch):
    provider = _FakeProvider({
        "belagavi fort, fort road, belagavi, karnataka": SimpleNamespace(
            lat=15.8497, lng=74.4977, display_name="Belagavi Fort, Fort Road, Belagavi", verified=True
        )
    })
    monkeypatch.setattr(geo_enrichment, "get_maps_provider", lambda: provider)
    activity = {
        "name": "Belagavi Fort",
        "location_name": "Belagavi Fort, Fort Road, Belagavi, Karnataka",
        "lat": None,
        "lng": None,
    }

    await enrich_activity_locations(_days(activity), "Belagavi, Karnataka")

    assert activity["lat"] == 15.8497
    assert activity["lng"] == 74.4977
    assert activity["location_unverified"] is False
    assert any(q.startswith("Belagavi Fort") for q in provider.queries)


@pytest.mark.asyncio
async def test_failed_lookup_uses_destination_fallback_flagged_unverified(monkeypatch):
    provider = _FakeProvider({"belagavi, karnataka": SimpleNamespace(
        lat=15.8497, lng=74.4977, display_name="Belagavi, Karnataka, India", verified=True
    )})
    monkeypatch.setattr(geo_enrichment, "get_maps_provider", lambda: provider)
    activity = {
        "name": "Unknown Rooftop",
        "location_name": "Unknown Rooftop",
        "lat": None,
        "lng": None,
    }

    await enrich_activity_locations(_days(activity), "Belagavi, Karnataka")

    assert activity["lat"] == 15.8497
    assert activity["lng"] == 74.4977
    assert activity["location_unverified"] is True
    assert provider.queries[-1] == "Unknown Rooftop, Belagavi, Karnataka"


@pytest.mark.asyncio
async def test_generic_location_is_replaced_with_geocoder_address(monkeypatch):
    provider = _FakeProvider({"belagavi, karnataka": SimpleNamespace(
        lat=15.8497,
        lng=74.4977,
        display_name="Belagavi Fort, Fort Road, Belagavi, Karnataka, India",
        verified=True,
    )})
    monkeypatch.setattr(geo_enrichment, "get_maps_provider", lambda: provider)
    activity = {"name": "Fort", "location_name": "City Tour", "lat": 91.0, "lng": 3.0}

    await enrich_activity_locations(_days(activity), "Belagavi, Karnataka")

    assert activity["location_name"] == "Belagavi Fort, Fort Road, Belagavi, Karnataka, India"
    assert activity["lat"] == 15.8497
    assert activity["location_unverified"] is False
