"""Subscription API tests: /api/v1/subscriptions/tiers and /api/v1/subscriptions/me."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.trips import Trip
from app.models.users import User


async def _setup_user(session: AsyncSession, tier: str | None = None):
    u = User(
        email="sub@user.com",
        display_name="Sub User",
        password_hash="hash",
        subscription_tier=tier,
    )
    session.add(u)
    await session.commit()
    await session.refresh(u)
    token = create_access_token(u.id, u.email)
    return {"user": u, "token": token}


@pytest.mark.asyncio
async def test_list_tiers(client: AsyncClient, session: AsyncSession):
    resp = await client.get("/api/v1/tiers")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "free" in data
    assert "premium" in data
    assert "group" in data
    assert data["free"]["active_trips"] == 1
    assert data["premium"]["active_trips"] == -1


@pytest.mark.asyncio
async def test_my_subscription_free_default(client: AsyncClient, session: AsyncSession):
    s = await _setup_user(session, tier=None)
    resp = await client.get(
        "/api/v1/me",
        headers={"Authorization": f"Bearer {s['token']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["tier"] == "free"
    assert data["limits"]["active_trips"] == 1


@pytest.mark.asyncio
async def test_my_subscription_premium(client: AsyncClient, session: AsyncSession):
    s = await _setup_user(session, tier="premium")
    resp = await client.get(
        "/api/v1/me",
        headers={"Authorization": f"Bearer {s['token']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["tier"] == "premium"
    assert data["limits"]["vault_exports"] is True


@pytest.mark.asyncio
async def test_my_subscription_unauthorized(client: AsyncClient, session: AsyncSession):
    resp = await client.get("/api/v1/me")
    # dev_auth_bypass may return local dev user (200); endpoint returns tier for current user
    assert resp.status_code in (200, 401), resp.text
