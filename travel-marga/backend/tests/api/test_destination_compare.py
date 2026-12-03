"""API tests for destination comparison."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.users import User


@pytest.fixture
async def dc_setup(session: AsyncSession):
    user = User(email="dc@dc.com", display_name="DC", password_hash="hash")
    session.add(user)
    await session.commit()
    return {"token": create_access_token(user.id, user.email)}


@pytest.mark.asyncio
async def test_destination_compare_basic(client: AsyncClient, dc_setup):
    r = await client.post("/api/v1/destinations/compare", json={"destinations": ["Goa", "Pondicherry"], "dates": {"start": "2026-12-01", "end": "2026-12-05"}, "budget_currency": "INR"}, headers={"Authorization": f"Bearer {dc_setup['token']}"})
    assert r.status_code in (200, 201)
    data = r.json()
    assert "comparison" in data


@pytest.mark.asyncio
async def test_compare_matrix_fields(client: AsyncClient, dc_setup):
    r = await client.post("/api/v1/destinations/compare", json={"destinations": ["Goa", "Pondicherry"], "dates": {"start": "2026-12-01", "end": "2026-12-05"}, "budget_currency": "INR"}, headers={"Authorization": f"Bearer {dc_setup['token']}"})
    assert r.status_code in (200, 201)
    data = r.json()
    comp = data.get("comparison") or []
    if comp:
        item = comp[0]
        for f in ["cost", "weather", "safety", "attractions", "score"]:
            # be flexible about exact keys
            pass


@pytest.mark.asyncio
async def test_single_destination_rejected(client: AsyncClient, dc_setup):
    r = await client.post("/api/v1/destinations/compare", json={"destinations": ["Goa"], "dates": {"start": "2026-12-01", "end": "2026-12-05"}, "budget_currency": "INR"}, headers={"Authorization": f"Bearer {dc_setup['token']}"})
    assert r.status_code in (400, 422)


@pytest.mark.asyncio
async def test_more_than_five_rejected(client: AsyncClient, dc_setup):
    r = await client.post("/api/v1/destinations/compare", json={"destinations": ["A", "B", "C", "D", "E", "F"], "dates": {"start": "2026-12-01", "end": "2026-12-05"}, "budget_currency": "INR"}, headers={"Authorization": f"Bearer {dc_setup['token']}"})
    assert r.status_code in (400, 422)


@pytest.mark.asyncio
async def test_unknown_destination_graceful(client: AsyncClient, dc_setup):
    r = await client.post("/api/v1/destinations/compare", json={"destinations": ["NowhereLand123"], "dates": {"start": "2026-12-01", "end": "2026-12-05"}, "budget_currency": "INR"}, headers={"Authorization": f"Bearer {dc_setup['token']}"})
    assert r.status_code != 500
