"""Booking API tests: CRUD + parse for /api/v1/trips/{trip_id}/bookings/*."""

from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from io import BytesIO
from unittest import mock
import uuid

import pytest
from fastapi import UploadFile
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.security import create_access_token
from app.models.booking import Booking, BookingStatus, BookingType
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    suffix = uuid.uuid4().hex[:8]
    for role_name, role in roles.items():
        u = User(email=f"{role_name}-{suffix}@bookings.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Booking Trip",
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
async def test_create_booking(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/bookings",
        json={
            "booking_type": "flight",
            "provider_name": "Air India",
            "confirmation_code": "AI123",
            "status": "confirmed",
            "title": "Delhi to Rome",
            "start_time": "2026-07-01T08:00:00Z",
            "end_time": "2026-07-01T12:00:00Z",
            "location_start": "DEL",
            "location_end": "FCO",
            "currency": "INR",
            "notes": "Business class",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["id"]
    assert data["provider_name"] == "Air India"
    assert data["status"] == "confirmed"


@pytest.mark.asyncio
async def test_create_booking_forbidden_for_viewer(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/bookings",
        json={
            "booking_type": "flight",
            "provider_name": "Air India",
            "confirmation_code": "AI123",
            "status": "confirmed",
            "title": "Delhi to Rome",
            "start_time": "2026-07-01T08:00:00Z",
        },
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_create_booking_unauthorized(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/bookings",
        json={
            "booking_type": "flight",
            "provider_name": "Air India",
            "confirmation_code": "AI123",
            "status": "confirmed",
            "title": "Delhi to Rome",
            "start_time": "2026-07-01T08:00:00Z",
        },
    )
    assert resp.status_code == 401, resp.text


@pytest.mark.asyncio
async def test_create_booking_invalid_type(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/bookings",
        json={
            "booking_type": "spaceship",
            "provider_name": "Air India",
            "confirmation_code": "AI123",
            "status": "confirmed",
            "title": "Delhi to Rome",
            "start_time": "2026-07-01T08:00:00Z",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 400, resp.text


@pytest.mark.asyncio
async def test_list_bookings(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    await client.post(
        f"/api/v1/trips/{s['trip_id']}/bookings",
        json={
            "booking_type": "flight",
            "provider_name": "Air India",
            "confirmation_code": "AI123",
            "status": "confirmed",
            "title": "Delhi to Rome",
            "start_time": "2026-07-01T08:00:00Z",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/bookings",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["count"] == 1
    assert len(data["items"]) == 1


@pytest.mark.asyncio
async def test_list_bookings_trip_not_found(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.get(
        "/api/v1/trips/00000000-0000-0000-0000-000000000000/bookings",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_get_booking(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/bookings",
        json={
            "booking_type": "flight",
            "provider_name": "Air India",
            "confirmation_code": "AI123",
            "status": "confirmed",
            "title": "Delhi to Rome",
            "start_time": "2026-07-01T08:00:00Z",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    booking_id = create.json()["id"]

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/bookings/{booking_id}",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["id"] == booking_id
    assert data["title"] == "Delhi to Rome"


@pytest.mark.asyncio
async def test_get_booking_not_found(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/bookings/00000000-0000-0000-0000-000000000000",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_update_booking(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/bookings",
        json={
            "booking_type": "flight",
            "provider_name": "Air India",
            "confirmation_code": "AI123",
            "status": "confirmed",
            "title": "Delhi to Rome",
            "start_time": "2026-07-01T08:00:00Z",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    booking_id = create.json()["id"]

    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/bookings/{booking_id}",
        json={"title": "Updated Flight", "status": "waitlisted"},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["title"] == "Updated Flight"
    assert data["status"] == "waitlisted"


@pytest.mark.asyncio
async def test_delete_booking_soft(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/bookings",
        json={
            "booking_type": "flight",
            "provider_name": "Air India",
            "confirmation_code": "AI123",
            "status": "confirmed",
            "title": "Delhi to Rome",
            "start_time": "2026-07-01T08:00:00Z",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    booking_id = create.json()["id"]

    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/bookings/{booking_id}",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["ok"] is True
    assert data["hard"] is False


@pytest.mark.asyncio
async def test_delete_booking_hard(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/bookings",
        json={
            "booking_type": "flight",
            "provider_name": "Air India",
            "confirmation_code": "AI123",
            "status": "confirmed",
            "title": "Delhi to Rome",
            "start_time": "2026-07-01T08:00:00Z",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    booking_id = create.json()["id"]

    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/bookings/{booking_id}?hard=true",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["hard"] is True


@pytest.mark.asyncio
async def test_parse_booking(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    mock_preview = mock.MagicMock()
    mock_preview.model_dump.return_value = {
        "booking_type": "flight",
        "provider_name": "Air India",
        "confirmation_code": "AI123",
        "title": "Delhi to Rome",
        "start_time": "2026-07-01T08:00:00Z",
    }

    async def _async_parse(*args, **kwargs):
        return mock_preview

    with mock.patch("app.api.v1.bookings.BookingParserService") as mock_cls:
        mock_cls.return_value.parse = _async_parse
        resp = await client.post(
            f"/api/v1/trips/{s['trip_id']}/bookings/parse",
            json={"raw_text": "Flight AI123 Delhi to Rome on July 1"},
            headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
        )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "preview" in data


@pytest.mark.asyncio
async def test_parse_booking_validation_error(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})

    async def _async_raise(*args, **kwargs):
        raise ValueError("bad input")

    with mock.patch("app.api.v1.bookings.BookingParserService") as mock_cls:
        mock_cls.return_value.parse = _async_raise
        resp = await client.post(
            f"/api/v1/trips/{s['trip_id']}/bookings/parse",
            json={"raw_text": "valid text"},
            headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
        )
    assert resp.status_code in (400, 422, 500), resp.text
