"""Transit API tests: PNR lookup for /api/v1/trips/{trip_id}/transit/pnr."""

from __future__ import annotations

from datetime import date
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    suffix = uuid.uuid4().hex[:8]
    for role_name, role in roles.items():
        u = User(email=f"{role_name}-{suffix}@transit.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Transit Trip",
        destination="Rome",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 5),
    )
    session.add(trip)
    await session.flush()

    for role_name, role in roles.items():
        session.add(TripMember(trip_id=trip.id, user_id=users[role_name].id, role=role))
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


@pytest.mark.asyncio
async def test_lookup_pnr_confirmed(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/transit/pnr",
        json={"pnr": "ABC123"},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["pnr"] == "ABC123"
    assert data["status"] == "CONFIRMED"
    assert data["train_or_flight"] == "AI-101"
    assert data["departure"] == "DEL"
    assert data["arrival"] == "BOM"


@pytest.mark.asyncio
async def test_lookup_pnr_waitlisted(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/transit/pnr",
        json={"pnr": "WL456"},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["pnr"] == "WL456"
    assert data["status"] == "WAITLISTED"


@pytest.mark.asyncio
async def test_lookup_pnr_cancelled(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/transit/pnr",
        json={"pnr": "CAN789"},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["pnr"] == "CAN789"
    assert data["status"] == "CANCELLED"


@pytest.mark.asyncio
async def test_lookup_pnr_empty(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/transit/pnr",
        json={"pnr": ""},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["pnr"] == ""
    assert data["status"] == "CONFIRMED"
