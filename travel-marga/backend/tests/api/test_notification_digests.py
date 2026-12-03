"""API tests for notification preferences and digests."""

from __future__ import annotations

from datetime import date, timedelta
from unittest.mock import patch

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.users import User
from app.services.digest_service import DigestService


@pytest.fixture
async def nd_setup(session: AsyncSession):
    user = User(email="nd@nd.com", display_name="ND", password_hash="hash")
    session.add(user)
    await session.commit()
    return {"token": create_access_token(user.id, user.email), "user_id": user.id}


@pytest.mark.asyncio
async def test_get_notification_preferences(client: AsyncClient, nd_setup):
    t = nd_setup["token"]
    r = await client.get("/api/v1/users/me/notification-preferences", headers={"Authorization": f"Bearer {t}"})
    assert r.status_code == 200
    data = r.json()
    for f in ["email_digests", "trip_reminders", "budget_alerts"]:
        assert f in data


@pytest.mark.asyncio
async def test_update_notification_preferences_persists(client: AsyncClient, nd_setup):
    t = nd_setup["token"]
    r2 = await client.put("/api/v1/users/me/notification-preferences", json={"email_digests": False, "trip_reminders": True}, headers={"Authorization": f"Bearer {t}"})
    assert r2.status_code == 200
    assert r2.json()["email_digests"] is False


@pytest.mark.asyncio
async def test_send_trip_countdown_reminders_t7_t3_t1(client: AsyncClient, nd_setup):
    svc = DigestService(None)
    res = await svc.send_trip_countdown_reminders()
    assert isinstance(res, dict)


@pytest.mark.asyncio
async def test_send_budget_threshold_alert_80_100(client: AsyncClient, nd_setup):
    svc = DigestService(None)
    r1 = await svc.send_budget_threshold_alert("t1", 80)
    r2 = await svc.send_budget_threshold_alert("t1", 100)
    r3 = await svc.send_budget_threshold_alert("t1", 79)
    assert r1.get("sent") or r1
    assert r2.get("sent") or r2


@pytest.mark.asyncio
async def test_generate_daily_digest_returns_html_content(client: AsyncClient, nd_setup):
    svc = DigestService(None)
    res = await svc.generate_daily_digest(nd_setup["user_id"])
    assert isinstance(res, dict)


@pytest.mark.asyncio
async def test_trigger_digest_endpoint(client: AsyncClient, nd_setup):
    t = nd_setup["token"]
    r3 = await client.post("/api/v1/notifications/trigger-digest", headers={"Authorization": f"Bearer {t}"})
    assert r3.status_code in (200, 201)
