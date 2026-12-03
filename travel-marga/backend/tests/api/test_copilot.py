"""API tests for /api/v1/trips/{trip_id}/optimize, /copilot/chat,
/weather/forecast and /weather/swap.
"""

from __future__ import annotations

from datetime import date
from unittest import mock

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User
from app.services.weather_service import BaseWeatherProvider, set_weather_provider


class _MockWeatherProvider(BaseWeatherProvider):
    async def geocode(self, destination: str):
        return {"latitude": 41.9, "longitude": 12.5, "name": "Rome", "country": "IT"}

    async def forecast(self, latitude, longitude, start_date, end_date):
        return {
            "latitude": latitude,
            "longitude": longitude,
            "daily": {},
            "hourly": {},
            "source": "open-meteo",
        }


@pytest.fixture
def mock_weather_provider():
    set_weather_provider(_MockWeatherProvider())
    yield
    set_weather_provider(None)


@pytest.fixture
async def copilot_setup(session: AsyncSession):
    users = {}
    tokens = {}
    for r in ["owner", "editor", "viewer"]:
        u = User(email=f"{r}@copilot.com", display_name=r.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[r] = u
        tokens[r] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Copilot Trip",
        destination="Rome",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 10),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["editor"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))
    await session.commit()

    # Build a version + two days with activities for optimize/swap tests.
    from app.services.itinerary_service import ItineraryService

    it_svc = ItineraryService(session)
    version = await it_svc.create_version(trip.id)
    day = await it_svc.add_day(version.id, "2026-07-02", "Day 1")
    day2 = await it_svc.add_day(version.id, "2026-07-03", "Day 2")
    await it_svc.add_activity(trip.id, day.id, {"name": "Museum", "lat": 41.9, "lng": 12.5})
    await it_svc.add_activity(trip.id, day.id, {"name": "Colosseum", "lat": 41.89, "lng": 12.49})
    await it_svc.add_activity(trip.id, day2.id, {"name": "Vatican", "lat": 41.90, "lng": 12.45})
    await session.commit()

    return {
        "trip_id": trip.id,
        "day_id": day.id,
        "day2_id": day2.id,
        "version_id": version.id,
        "users": users,
        "tokens": tokens,
    }


# --------------------------------------------------------------------------- POST /optimize
@pytest.mark.asyncio
async def test_optimize_preview(client: AsyncClient, copilot_setup):
    s = copilot_setup
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/optimize",
        json={"day_id": s["day_id"], "apply": False},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["day_id"] == s["day_id"]
    assert data["applied"] is False
    assert isinstance(data["optimized_order"], list)
    assert len(data["optimized_order"]) == 2


@pytest.mark.asyncio
async def test_optimize_apply_requires_editor(client: AsyncClient, copilot_setup):
    s = copilot_setup
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/optimize",
        json={"day_id": s["day_id"], "apply": True},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403

    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/optimize",
        json={"day_id": s["day_id"], "apply": True},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200
    assert resp.json()["applied"] is True


# --------------------------------------------------------------------------- POST /copilot/chat
@pytest.mark.asyncio
async def test_copilot_chat(client: AsyncClient, copilot_setup):
    s = copilot_setup
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/copilot/chat",
        json={"user_question": "What should I do today?"},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "summary" in data
    assert "suggested_actions" in data


# --------------------------------------------------------------------------- GET /weather/forecast
@pytest.mark.asyncio
async def test_weather_forecast(client: AsyncClient, copilot_setup, mock_weather_provider):
    s = copilot_setup
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/weather/forecast",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["trip_id"] == s["trip_id"]
    assert "forecasts" in data
    assert "conflicts" in data
    assert "total_conflicts" in data


# --------------------------------------------------------------------------- POST /weather/swap
@pytest.mark.asyncio
async def test_weather_swap(client: AsyncClient, copilot_setup, session: AsyncSession):
    s = copilot_setup
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/weather/swap",
        json={"from_day_id": s["day_id"], "to_day_id": s["day2_id"]},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["swapped"] == [s["day_id"], s["day2_id"]]

    # Verify dates were actually swapped.
    a = await session.get(Day, s["day_id"])
    b = await session.get(Day, s["day2_id"])
    assert a.date.isoformat() == "2026-07-03"
    assert b.date.isoformat() == "2026-07-02"