"""Photo API tests: upload for /api/v1/trips/{trip_id}/photos."""

from __future__ import annotations

from datetime import date
from io import BytesIO
import uuid

import pytest
from fastapi import UploadFile
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trip_photos import TripPhoto
from app.models.trips import Trip
from app.models.users import User


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    suffix = uuid.uuid4().hex[:8]
    for role_name, role in roles.items():
        u = User(email=f"{role_name}-{suffix}@photos.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Photos Trip",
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
async def test_upload_photo(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    file = UploadFile(filename="vacation.jpg", file=BytesIO(b"\xff\xd8\xfffake image data"))
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/photos",
        files={"file": ("vacation.jpg", b"\xff\xd8\xfffake image data", "image/jpeg")},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["id"]
    assert data["trip_id"] == s["trip_id"]
    assert data["caption"] == "vacation.jpg"
    assert "cdn.travel-marga.ai" in data["photo_url"]


@pytest.mark.asyncio
async def test_upload_photo_forbidden_for_viewer(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/photos",
        files={"file": ("vacation.jpg", b"\xff\xd8\xfffake image data", "image/jpeg")},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_upload_photo_no_file(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/photos",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 422, resp.text
