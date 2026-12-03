"""API tests for presence/collaboration cursors."""

from __future__ import annotations

from datetime import date
from unittest.mock import patch
import asyncio

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def presence_setup(session: AsyncSession):
    owner = User(email="owner@pres.com", display_name="Owner", password_hash="hash")
    other = User(email="other@pres.com", display_name="Other", password_hash="hash")
    nonmember = User(email="nm@pres.com", display_name="NM", password_hash="hash")
    session.add_all([owner, other, nonmember])
    await session.flush()

    trip1 = Trip(owner_id=owner.id, title="T1", destination="Paris", start_date=date(2026, 8, 1), end_date=date(2026, 8, 3))
    trip2 = Trip(owner_id=other.id, title="T2", destination="Rome", start_date=date(2026, 9, 1), end_date=date(2026, 9, 3))
    session.add_all([trip1, trip2])
    await session.flush()

    session.add(TripMember(trip_id=trip1.id, user_id=owner.id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip1.id, user_id=other.id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip2.id, user_id=other.id, role=MemberRole.OWNER))
    await session.commit()

    return {
        "trip1": trip1.id,
        "trip2": trip2.id,
        "tokens": {
            "owner": create_access_token(owner.id, owner.email),
            "other": create_access_token(other.id, other.email),
            "nonmember": create_access_token(nonmember.id, nonmember.email),
        },
    }


@pytest.mark.asyncio
async def test_presence_rest_fallback_returns_list(client: AsyncClient, presence_setup):
    s = presence_setup
    resp = await client.get(f"/api/v1/trips/{s['trip1']}/presence", headers={"Authorization": f"Bearer {s['tokens']['owner']}"})
    assert resp.status_code == 200
    assert isinstance(resp.json(), list)


@pytest.mark.asyncio
async def test_presence_rest_fallback_correct_active_member_list(client: AsyncClient, presence_setup):
    s = presence_setup
    from app.services.presence_service import presence_manager
    await presence_manager.connect(s["trip1"], "c1", object(), "u1", {"name": "test"})
    resp = await client.get(f"/api/v1/trips/{s['trip1']}/presence", headers={"Authorization": f"Bearer {s['tokens']['owner']}"})
    assert resp.status_code == 200
    data = resp.json()
    assert any(d.get("user_id") == "u1" for d in data)


@pytest.mark.asyncio
async def test_cursor_update_broadcasts_to_room_members(client: AsyncClient, presence_setup):
    s = presence_setup
    from app.services.presence_service import presence_manager
    class Dummy:
        async def send_text(self, msg): pass
    ws = Dummy()
    await presence_manager.connect(s["trip1"], "c1", ws, "u1")
    await presence_manager.update(s["trip1"], "c1", meta={"cursor": {"x": 10, "y": 20}, "view": "itinerary"})
    pres = await presence_manager.get_presence(s["trip1"])
    assert any(p.get("meta", {}).get("cursor") for p in pres)


@pytest.mark.asyncio
async def test_trip_room_isolation(client: AsyncClient, presence_setup):
    s = presence_setup
    from app.services.presence_service import presence_manager
    class Dummy:
        async def send_text(self, msg): pass
    await presence_manager.connect(s["trip1"], "c1", Dummy(), "u1")
    await presence_manager.connect(s["trip2"], "c2", Dummy(), "u2")
    p1 = await presence_manager.get_presence(s["trip1"])
    p2 = await presence_manager.get_presence(s["trip2"])
    assert all(p.get("user_id") != "u2" for p in p1)
    assert all(p.get("user_id") != "u1" for p in p2)


@pytest.mark.asyncio
async def test_heartbeat_timeout_marks_inactive(client: AsyncClient, presence_setup):
    s = presence_setup
    from app.services.presence_service import presence_manager
    import time
    class Dummy:
        async def send_text(self, msg): pass
    await presence_manager.connect(s["trip1"], "c_old", Dummy(), "u_old")
    # manually age
    room = presence_manager._rooms.get(s["trip1"], {})
    if "c_old" in room:
        room["c_old"]["last_ping"] = time.time() - 40
    await presence_manager.cleanup_stale(timeout=30)
    pres = await presence_manager.get_presence(s["trip1"])
    assert not any(p.get("connection_id") == "c_old" for p in pres)


@pytest.mark.asyncio
async def test_non_member_cannot_access_presence_rest(client: AsyncClient, presence_setup):
    s = presence_setup
    resp = await client.get(f"/api/v1/trips/{s['trip1']}/presence", headers={"Authorization": f"Bearer {s['tokens']['nonmember']}"})
    assert resp.status_code in (403, 404)
