"""Calendar API tests: token CRUD + ICS feed for /api/v1/trips/{trip_id}/calendar/* and /api/v1/cal/{token}.ics."""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.booking import Booking, BookingStatus
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    suffix = uuid.uuid4().hex[:8]
    for role_name, role in roles.items():
        u = User(email=f"{role_name}-{suffix}@calendar.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Calendar Trip",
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
async def test_get_calendar_token(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/calendar/token",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["token"]
    assert data["feed_url"] == f"/api/v1/cal/{data['token']}.ics"
    assert data["webcal_url"] == f"webcal://localhost/api/v1/cal/{data['token']}.ics"


@pytest.mark.asyncio
async def test_get_calendar_token_forbidden_for_viewer(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/calendar/token",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_revoke_calendar_token(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    # First create a token
    await client.get(
        f"/api/v1/trips/{s['trip_id']}/calendar/token",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/calendar/token",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["ok"] is True
    assert data["revoked"] is True


@pytest.mark.asyncio
async def test_get_calendar_feed_public(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    # Get a token first
    token_resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/calendar/token",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    token = token_resp.json()["token"]

    # Add a confirmed booking to the trip
    booking = Booking(
        trip_id=s["trip_id"],
        created_by=s["users"]["owner"].id,
        booking_type="flight",
        provider_name="Air India",
        confirmation_code="AI123",
        status=BookingStatus.CONFIRMED,
        title="Delhi to Rome",
        start_time=datetime(2026, 7, 1, 8, 0, tzinfo=timezone.utc),
        end_time=datetime(2026, 7, 1, 12, 0, tzinfo=timezone.utc),
        location_start="DEL",
        location_end="FCO",
        currency="INR",
    )
    session.add(booking)
    await session.commit()

    # Fetch the ICS feed (no auth required)
    resp = await client.get(f"/api/v1/cal/{token}.ics")
    assert resp.status_code == 200, resp.text
    assert "text/calendar" in resp.headers.get("content-type", "")
    assert "BEGIN:VCALENDAR" in resp.text
    assert "Delhi to Rome" in resp.text


@pytest.mark.asyncio
async def test_get_calendar_feed_invalid_token(client: AsyncClient, session: AsyncSession):
    resp = await client.get("/api/v1/cal/invalid-token-12345.ics")
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_get_calendar_feed_no_confirmed_bookings(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    token_resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/calendar/token",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    token = token_resp.json()["token"]

    resp = await client.get(f"/api/v1/cal/{token}.ics")
    assert resp.status_code == 200, resp.text
    assert "BEGIN:VCALENDAR" in resp.text
    assert "END:VCALENDAR" in resp.text
