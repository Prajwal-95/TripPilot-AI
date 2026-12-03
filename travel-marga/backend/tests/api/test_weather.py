"""Open-Meteo weather service tests.

Covers the provider layer (valid / invalid / timeout / failure) and the
service layer (refresh_weather, check_weather_conflicts) using an injected
mock provider so no network calls are made.
"""

from __future__ import annotations

from datetime import date
from unittest import mock

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.weather_service import (
    BaseWeatherProvider,
    InvalidDestinationError,
    OpenMeteoWeatherProvider,
    WeatherProviderError,
    refresh_weather,
    set_weather_provider,
)


class FixedWeatherProvider(BaseWeatherProvider):
    """Deterministic mock provider for service-layer tests."""

    def __init__(self, geocode_result=None, forecast_result=None, geocode_error=None):
        self.geocode_result = geocode_result or {
            "latitude": 41.9,
            "longitude": 12.5,
            "name": "Rome",
            "country": "IT",
        }
        self.forecast_result = forecast_result or {
            "latitude": 41.9,
            "longitude": 12.5,
            "daily": {},
            "hourly": {},
            "source": "open-meteo",
        }
        self.geocode_error = geocode_error

    async def geocode(self, destination: str) -> dict:
        if self.geocode_error:
            raise self.geocode_error
        return dict(self.geocode_result)

    async def forecast(
        self, latitude: float, longitude: float, start_date: date, end_date: date
    ) -> dict:
        return dict(self.forecast_result)


@pytest.fixture
def mock_provider():
    provider = FixedWeatherProvider()
    set_weather_provider(provider)
    yield provider
    set_weather_provider(None)


# --------------------------------------------------------------------------- #
# refresh_weather (service layer)
# --------------------------------------------------------------------------- #


@pytest.mark.asyncio
async def test_refresh_weather_valid_destination(session: AsyncSession, mock_provider):
    from app.models.trips import Trip

    trip = Trip(
        owner_id="u1",
        title="Rome Trip",
        destination="Rome",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 3),
    )
    session.add(trip)
    await session.commit()

    mock_provider.forecast_result = {
        "latitude": 41.9,
        "longitude": 12.5,
        "daily": {
            "2026-07-01": {
                "date": "2026-07-01",
                "temp_max": 25.0,
                "temp_min": 16.0,
                "precipitation_probability": 10,
                "condition": "Clear",
                "is_outdoor_friendly": True,
                "is_available": True,
                "source": "open-meteo",
            },
            "2026-07-02": {
                "date": "2026-07-02",
                "temp_max": 27.0,
                "temp_min": 17.0,
                "precipitation_probability": 20,
                "condition": "Partly cloudy",
                "is_outdoor_friendly": True,
                "is_available": True,
                "source": "open-meteo",
            },
            "2026-07-03": {
                "date": "2026-07-03",
                "temp_max": 26.0,
                "temp_min": 17.0,
                "precipitation_probability": 5,
                "condition": "Clear",
                "is_outdoor_friendly": True,
                "is_available": True,
                "source": "open-meteo",
            },
        },
        "hourly": {},
        "source": "open-meteo",
    }

    records = await refresh_weather(session, trip_id=trip.id)
    assert len(records) == 3
    dates = {r.date.isoformat() for r in records}
    assert dates == {"2026-07-01", "2026-07-02", "2026-07-03"}
    for r in records:
        assert r.condition != "unavailable"
        assert r.is_outdoor_friendly is True


@pytest.mark.asyncio
async def test_refresh_weather_out_of_window_marked_unavailable(
    session: AsyncSession, mock_provider
):
    from app.models.trips import Trip

    trip = Trip(
        owner_id="u1",
        title="Rome Trip",
        destination="Rome",
        start_date=date(2026, 8, 1),
        end_date=date(2026, 8, 2),
    )
    session.add(trip)
    await session.commit()

    # Provider returns no daily data for these dates -> outside forecast window.
    mock_provider.forecast_result = {
        "latitude": 41.9,
        "longitude": 12.5,
        "daily": {},
        "hourly": {},
        "source": "open-meteo",
    }

    records = await refresh_weather(session, trip_id=trip.id)
    assert len(records) == 2
    for r in records:
        assert r.condition == "unavailable"
        assert r.is_outdoor_friendly is False
        assert r.temperature_max == 0.0
        assert r.temperature_min == 0.0


@pytest.mark.asyncio
async def test_refresh_weather_invalid_destination(
    session: AsyncSession, mock_provider
):
    from app.models.trips import Trip

    trip = Trip(
        owner_id="u1",
        title="Nowhere Trip",
        destination="ThisPlaceDoesNotExistXyz",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 2),
    )
    session.add(trip)
    await session.commit()

    mock_provider.geocode_error = InvalidDestinationError("ThisPlaceDoesNotExistXyz")

    with pytest.raises(InvalidDestinationError):
        await refresh_weather(session, trip_id=trip.id)


@pytest.mark.asyncio
async def test_check_weather_conflicts_detects_bad_weather(
    session: AsyncSession, mock_provider
):
    from app.models.trips import Trip
    from app.models.days import Day
    from app.models.itinerary_versions import ItineraryVersion
    from app.models.activities import Activity
    from app.models.members import MemberRole, TripMember
    from app.models.users import User

    owner = User(email="a@x.com", display_name="A", password_hash="h")
    session.add(owner)
    await session.flush()

    trip = Trip(
        owner_id=owner.id,
        title="Rome Trip",
        destination="Rome",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 2),
    )
    session.add(trip)
    await session.flush()
    session.add(TripMember(trip_id=trip.id, user_id=owner.id, role=MemberRole.OWNER))
    await session.commit()

    version = ItineraryVersion(trip_id=trip.id, version_number=1, is_current=True, source="manual")
    session.add(version)
    await session.flush()

    day_good = Day(itinerary_version_id=version.id, date=date(2026, 7, 1), day_index=1)
    day_bad = Day(itinerary_version_id=version.id, date=date(2026, 7, 2), day_index=2)
    session.add_all([day_good, day_bad])
    await session.flush()

    session.add(Activity(day_id=day_good.id, name="Walk", position=1, category="sightseeing"))
    session.add(Activity(day_id=day_bad.id, name="Cruise", position=1, category="nature"))
    await session.commit()

    # Seed weather cache directly: day 2 is not outdoor friendly.
    from app.models.weather_cache import WeatherCache

    session.add(
        WeatherCache(
            trip_id=trip.id,
            date=date(2026, 7, 1),
            temperature_max=25.0,
            temperature_min=16.0,
            precipitation_probability=10,
            condition="Clear",
            is_outdoor_friendly=True,
        )
    )
    session.add(
        WeatherCache(
            trip_id=trip.id,
            date=date(2026, 7, 2),
            temperature_max=24.0,
            temperature_min=16.0,
            precipitation_probability=80,
            condition="Heavy rain",
            is_outdoor_friendly=False,
        )
    )
    await session.commit()

    conflicts = await __import__("app.services.weather_service", fromlist=["check_weather_conflicts"]).check_weather_conflicts(
        session, trip_id=trip.id
    )
    assert len(conflicts) == 1
    assert conflicts[0]["activity_title"] == "Cruise"
    assert conflicts[0]["condition"] == "Heavy rain"


# --------------------------------------------------------------------------- #
# OpenMeteoWeatherProvider (provider layer) with mocked transport
# --------------------------------------------------------------------------- #


class _FakeResponse:
    def __init__(self, status_code, json_data):
        self.status_code = status_code
        self._json = json_data
        self.text = ""

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("boom", request=mock.MagicMock(), response=self)

    def json(self):
        return self._json


class _FakeAsyncClient:
    def __init__(self, handler):
        self.handler = handler
        self.timeout = None

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def get(self, url, params=None, timeout=None):
        return self.handler(url, params)


def _install_fake_transport(monkeypatch, handler):
    fake = _FakeAsyncClient(handler)
    monkeypatch.setattr(
        "app.services.weather_service.httpx.AsyncClient",
        lambda *a, **k: fake,
    )


@pytest.mark.asyncio
async def test_provider_geocode_valid(monkeypatch):
    def handler(url, params):
        assert "geocoding-api.open-meteo.com" in url
        return _FakeResponse(
            200,
            {"results": [{"latitude": 41.9, "longitude": 12.5, "name": "Rome", "country": "IT"}]},
        )

    _install_fake_transport(monkeypatch, handler)
    provider = OpenMeteoWeatherProvider()
    result = await provider.geocode("Rome")
    assert result["latitude"] == 41.9
    assert result["name"] == "Rome"


@pytest.mark.asyncio
async def test_provider_geocode_invalid_destination(monkeypatch):
    def handler(url, params):
        return _FakeResponse(200, {"results": []})

    _install_fake_transport(monkeypatch, handler)
    provider = OpenMeteoWeatherProvider()
    with pytest.raises(InvalidDestinationError):
        await provider.geocode("NowhereXyz")


@pytest.mark.asyncio
async def test_provider_geocode_timeout(monkeypatch):
    def handler(url, params):
        raise httpx.TimeoutException("read timeout")

    _install_fake_transport(monkeypatch, handler)
    provider = OpenMeteoWeatherProvider()
    with pytest.raises(WeatherProviderError):
        await provider.geocode("Rome")


@pytest.mark.asyncio
async def test_provider_forecast_failure(monkeypatch):
    def handler(url, params):
        return _FakeResponse(502, {})

    _install_fake_transport(monkeypatch, handler)
    provider = OpenMeteoWeatherProvider()
    with pytest.raises(WeatherProviderError):
        await provider.forecast(41.9, 12.5, date(2026, 7, 1), date(2026, 7, 2))
