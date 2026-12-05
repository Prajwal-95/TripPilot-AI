"""Tests for Live Destination Weather (Open-Meteo, zero API key).

Covers:
  * Current conditions + multi-day forecast parsing and WMO code mapping
    (``rain_alert`` triggers on rain codes / high precipitation).
  * Out-of-window future trips degrade gracefully (``forecast_mode ==
    "seasonal_preview"``, current conditions only, never 500/502).
  * RBAC gating (``non-member -> 404``, ``viewer -> 403``, ``member -> 200``).

All Open-Meteo HTTP calls are mocked at the ``httpx.AsyncClient`` level so no
network access happens.
"""

from __future__ import annotations

from datetime import date, timedelta
from unittest import mock

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User
from app.services import live_weather_service
from app.services.itinerary_service import ItineraryService


# --------------------------------------------------------------------------- #
# Mock Open-Meteo transport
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
        "app.services.live_weather_service.httpx.AsyncClient",
        lambda *a, **k: fake,
    )


def _forecast_payload(day_dates: list[date]) -> dict:
    return {
        "current": {
            "temperature_2m": 24.5,
            "relative_humidity_2m": 70,
            "apparent_temperature": 26.0,
            "weather_code": 2,
            "wind_speed_10m": 12.0,
        },
        "daily": {
            "time": [d.isoformat() for d in day_dates],
            "weather_code": [0, 61, 95],
            "temperature_2m_max": [30.0, 28.0, 27.0],
            "temperature_2m_min": [20.0, 21.0, 22.0],
            "precipitation_probability_max": [10, 80, 90],
            "sunrise": [f"{d.isoformat()}T06:00" for d in day_dates],
            "sunset": [f"{d.isoformat()}T18:00" for d in day_dates],
        },
    }


def _geo_handler(day_dates: list[date]):
    def handler(url, params):
        if "geocoding-api.open-meteo.com" in url:
            return _FakeResponse(
                200,
                {
                    "results": [
                        {
                            "latitude": 12.97,
                            "longitude": 77.59,
                            "name": "Bengaluru",
                            "country": "India",
                        }
                    ]
                },
            )
        return _FakeResponse(200, _forecast_payload(day_dates))

    return handler


async def _setup(session: AsyncSession, start: date, end: date):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("A", "B", "C", "non_member"):
        u = User(email=f"{key}@wx.com", display_name=f"User{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["A"].id,
        title="Weather Trip",
        destination="Bengaluru, India",
        start_date=start,
        end_date=end,
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["A"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["B"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["C"].id, role=MemberRole.VIEWER))

    it = ItineraryService(session)
    version = await it.create_version(trip.id)
    d1 = await it.add_day(version.id, date_str=start.isoformat(), theme="Day 1")
    d2 = await it.add_day(version.id, date_str=(start + timedelta(days=1)).isoformat(), theme="Day 2")
    d3 = await it.add_day(version.id, date_str=(start + timedelta(days=2)).isoformat(), theme="Day 3")
    await session.commit()
    return {"trip_id": trip.id, "users": users, "tokens": tokens, "days": [d1, d2, d3]}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


def _url(s: dict) -> str:
    return f"/api/v1/trips/{s['trip_id']}/live-weather"


# --------------------------------------------------------------------------- #
# Parsing + WMO mapping
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_live_weather_parses_current_and_forecast(
    client: AsyncClient, session: AsyncSession, monkeypatch
):
    live_weather_service._CACHE.clear()
    start = date.today() + timedelta(days=1)
    day_dates = [start, start + timedelta(days=1), start + timedelta(days=2)]
    s = await _setup(session, start, start + timedelta(days=2))
    _install_fake_transport(monkeypatch, _geo_handler(day_dates))

    resp = await client.get(_url(s), headers=_auth("A", s["tokens"]))
    assert resp.status_code == 200, resp.text
    body = resp.json()

    assert body["forecast_mode"] == "live"
    assert body["source"] == "open-meteo"
    cur = body["current"]
    assert cur["temperature_2m"] == 24.5
    assert cur["condition"] == "Partly Cloudy"
    assert cur["icon"] == "cloud-sun"
    assert cur["relative_humidity_2m"] == 70
    assert cur["wind_speed_10m"] == 12.0

    days = body["days"]
    assert len(days) == 3
    # Day 1: clear, low precip -> no rain alert.
    assert days[0]["condition"] == "Clear Sky"
    assert days[0]["icon"] == "sun"
    assert days[0]["rain_alert"] is False
    assert days[0]["day_label"] == "Day 1"
    # Day 2: rain code + high precip -> rain alert.
    assert days[1]["condition"] == "Light Rain"
    assert days[1]["icon"] == "cloud-rain"
    assert days[1]["rain_alert"] is True
    # Day 3: thunderstorm code -> rain alert + zap icon.
    assert days[2]["icon"] == "zap"
    assert days[2]["rain_alert"] is True


@pytest.mark.asyncio
async def test_rain_alert_high_precip_without_rain_code(
    client: AsyncClient, session: AsyncSession, monkeypatch
):
    live_weather_service._CACHE.clear()
    start = date.today() + timedelta(days=1)
    day_dates = [start]
    s = await _setup(session, start, start)

    # Overcast (code 3) but 70% precipitation -> rain alert via probability.
    def handler(url, params):
        if "geocoding-api.open-meteo.com" in url:
            return _FakeResponse(
                200,
                {"results": [{"latitude": 12.97, "longitude": 77.59, "name": "Bengaluru"}]},
            )
        payload = _forecast_payload(day_dates)
        payload["daily"]["weather_code"] = [3]
        payload["daily"]["precipitation_probability_max"] = [70]
        return _FakeResponse(200, payload)

    _install_fake_transport(monkeypatch, handler)

    resp = await client.get(_url(s), headers=_auth("A", s["tokens"]))
    assert resp.status_code == 200, resp.text
    day = resp.json()["days"][0]
    assert day["condition"] == "Overcast"
    assert day["rain_alert"] is True


# --------------------------------------------------------------------------- #
# Graceful out-of-window degradation
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_future_trip_seasonal_preview(
    client: AsyncClient, session: AsyncSession, monkeypatch
):
    live_weather_service._CACHE.clear()
    start = date.today() + timedelta(days=60)  # far beyond the 14-day window
    s = await _setup(session, start, start + timedelta(days=2))
    _install_fake_transport(monkeypatch, _geo_handler([start]))

    resp = await client.get(_url(s), headers=_auth("A", s["tokens"]))
    assert resp.status_code == 200, resp.text
    body = resp.json()

    assert body["forecast_mode"] == "seasonal_preview"
    assert body["current"] is not None  # current destination weather still shown
    assert body["days"] == []
    assert body["message"]


@pytest.mark.asyncio
async def test_geocode_failure_degrades_gracefully(
    client: AsyncClient, session: AsyncSession, monkeypatch
):
    live_weather_service._CACHE.clear()
    start = date.today() + timedelta(days=1)
    s = await _setup(session, start, start)

    def handler(url, params):
        # No geocoding results -> service must still return 200.
        return _FakeResponse(200, {"results": []})

    _install_fake_transport(monkeypatch, handler)

    resp = await client.get(_url(s), headers=_auth("A", s["tokens"]))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["current"] is None
    assert body["days"] == []


# --------------------------------------------------------------------------- #
# RBAC
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_live_weather_rbac(
    client: AsyncClient, session: AsyncSession, monkeypatch
):
    live_weather_service._CACHE.clear()
    start = date.today() + timedelta(days=1)
    day_dates = [start]
    s = await _setup(session, start, start)
    _install_fake_transport(monkeypatch, _geo_handler(day_dates))
    url = _url(s)

    # Non-member -> 404.
    non_member = await client.get(url, headers=_auth("non_member", s["tokens"]))
    assert non_member.status_code == 404, non_member.text

    # Viewer -> 403.
    viewer = await client.get(url, headers=_auth("C", s["tokens"]))
    assert viewer.status_code == 403, viewer.text

    # Member (editor) -> 200.
    editor = await client.get(url, headers=_auth("B", s["tokens"]))
    assert editor.status_code == 200, editor.text