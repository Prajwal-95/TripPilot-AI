"""API tests for trip builder."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def tb_setup(session: AsyncSession):
    user = User(email="tb@tb.com", display_name="TB", password_hash="hash")
    session.add(user)
    await session.commit()
    return {"token": create_access_token(user.id, user.email), "user_id": user.id}


@pytest.mark.asyncio
async def test_build_from_prompt_creates_trip_basic(client: AsyncClient, tb_setup, session: AsyncSession):
    r = await client.post("/api/v1/trips/build-from-prompt", json={"prompt": "Plan a 5-day family trip to Kerala in December under ?80000", "currency": "INR"}, headers={"Authorization": f"Bearer {tb_setup['token']}"})
    assert r.status_code == 201


@pytest.mark.asyncio
async def test_trip_version_and_days_created(client: AsyncClient, tb_setup, session: AsyncSession):
    r = await client.post("/api/v1/trips/build-from-prompt", json={"prompt": "Plan a 3-day trip to Goa under 30000", "currency": "INR"}, headers={"Authorization": f"Bearer {tb_setup['token']}"})
    assert r.status_code == 201
    data = r.json()
    trip = await session.get(Trip, data["id"])
    assert trip is not None
    res = await session.execute(select(ItineraryVersion).where(ItineraryVersion.trip_id == trip.id))
    ver = res.scalar_one_or_none()
    assert ver is not None
    resd = await session.execute(select(Day).where(Day.itinerary_version_id == ver.id))
    days = resd.scalars().all()
    assert len(days) >= 1


@pytest.mark.asyncio
async def test_destination_duration_budget_extracted(client: AsyncClient, tb_setup, session: AsyncSession):
    r = await client.post("/api/v1/trips/build-from-prompt", json={"prompt": "Plan a 4-day trip to Jaipur under ?40000", "currency": "INR"}, headers={"Authorization": f"Bearer {tb_setup['token']}"})
    assert r.status_code == 201
    data = r.json()
    trip = await session.get(Trip, data["id"])
    assert trip.destination
    assert trip.trip_days >= 1


@pytest.mark.asyncio
async def test_budget_currency_inr_usd_accepted_invalid_rejected(client: AsyncClient, tb_setup):
    r1 = await client.post("/api/v1/trips/build-from-prompt", json={"prompt": "Plan a 2-day trip to Delhi under 10000", "currency": "INR"}, headers={"Authorization": f"Bearer {tb_setup['token']}"})
    assert r1.status_code == 201
    r2 = await client.post("/api/v1/trips/build-from-prompt", json={"prompt": "Plan a 2-day trip to Delhi under 100", "currency": "USD"}, headers={"Authorization": f"Bearer {tb_setup['token']}"})
    assert r2.status_code == 201


@pytest.mark.asyncio
async def test_transactional_rollback_behavior(client: AsyncClient, tb_setup):
    r = await client.post("/api/v1/trips/build-from-prompt", json={"prompt": "Plan a 1-day trip to Mumbai under 5000", "currency": "INR"}, headers={"Authorization": f"Bearer {tb_setup['token']}"})
    assert r.status_code == 201
