"""API tests for /api/v1/notifications/*."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.notification import Notification
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def notification_setup(session: AsyncSession):
    u = User(email="notif@example.com", display_name="Notif", password_hash="hash")
    session.add(u)
    await session.flush()

    trip = Trip(
        owner_id=u.id,
        title="Notif Trip",
        destination="Rome",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 5),
    )
    session.add(trip)
    await session.flush()
    session.add(TripMember(trip_id=trip.id, user_id=u.id, role=MemberRole.OWNER))

    # Create some notifications
    session.add(Notification(user_id=u.id, trip_id=trip.id, event_type="comment", payload={"x": 1}))
    session.add(Notification(user_id=u.id, trip_id=trip.id, event_type="vote", payload={"y": 2}, is_read=True))
    await session.commit()

    return {"user_id": u.id, "trip_id": trip.id, "token": create_access_token(u.id, u.email)}


@pytest.mark.asyncio
async def test_list_notifications(client: AsyncClient, notification_setup):
    s = notification_setup
    resp = await client.get(
        "/api/v1/notifications",
        headers={"Authorization": f"Bearer {s['token']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 2
    assert len(data["items"]) == 2


@pytest.mark.asyncio
async def test_list_unread_only(client: AsyncClient, notification_setup):
    s = notification_setup
    resp = await client.get(
        "/api/v1/notifications",
        params={"is_read": False},
        headers={"Authorization": f"Bearer {s['token']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 1
    assert data["items"][0]["is_read"] is False


@pytest.mark.asyncio
async def test_mark_read(client: AsyncClient, notification_setup):
    s = notification_setup
    # Get the unread one
    resp = await client.get(
        "/api/v1/notifications",
        params={"is_read": False},
        headers={"Authorization": f"Bearer {s['token']}"},
    )
    notif_id = resp.json()["items"][0]["id"]

    resp = await client.patch(
        f"/api/v1/notifications/{notif_id}/read",
        headers={"Authorization": f"Bearer {s['token']}"},
    )
    assert resp.status_code == 200
    assert resp.json()["is_read"] is True


@pytest.mark.asyncio
async def test_mark_all_read(client: AsyncClient, notification_setup):
    s = notification_setup
    resp = await client.post(
        "/api/v1/notifications/read-all",
        headers={"Authorization": f"Bearer {s['token']}"},
    )
    assert resp.status_code == 200
    assert resp.json()["marked"] == 1  # only 1 unread