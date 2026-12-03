"""Marketplace API tests: list public itineraries + fork."""

from __future__ import annotations

from datetime import date
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.itinerary_versions import ItineraryVersion, ItineraryVersionSource
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole], is_public: bool = False):
    users = {}
    tokens = {}
    suffix = uuid.uuid4().hex[:8]
    for role_name, role in roles.items():
        u = User(email=f"{role_name}-{suffix}@marketplace.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Public Trip" if is_public else "Private Trip",
        destination="Rome",
        is_public=is_public,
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
async def test_list_public_itineraries(client: AsyncClient, session: AsyncSession):
    # Create a public trip
    s1 = await _setup_trip(session, {"owner": MemberRole.OWNER}, is_public=True)
    # Create a private trip (should not appear)
    await _setup_trip(session, {"owner": MemberRole.OWNER}, is_public=False)

    resp = await client.get("/api/v1/marketplace/itineraries")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert isinstance(data, list)
    public_titles = [t["title"] for t in data]
    assert "Public Trip" in public_titles
    assert "Private Trip" not in public_titles


@pytest.mark.asyncio
async def test_list_public_itineraries_by_tag(client: AsyncClient, session: AsyncSession):
    s1 = await _setup_trip(session, {"owner": MemberRole.OWNER}, is_public=True)
    # Add a tag to the public trip directly
    from app.models.trips import Trip
    trip = await session.get(Trip, s1["trip_id"])
    trip.tags = ["rome", "summer"]
    await session.commit()

    resp = await client.get("/api/v1/marketplace/itineraries?tag=rome")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert len(data) >= 1
    assert all("rome" in (t.get("tags") or []) for t in data)


@pytest.mark.asyncio
async def test_fork_trip(client: AsyncClient, session: AsyncSession):
    # Owner creates a public trip with an itinerary version + day + activity
    s1 = await _setup_trip(session, {"owner": MemberRole.OWNER}, is_public=True)
    trip_id = s1["trip_id"]

    version = ItineraryVersion(trip_id=trip_id, version_number=1, source=ItineraryVersionSource.MANUAL, generation_meta={})
    session.add(version)
    await session.flush()

    from app.models.days import Day
    from app.models.activities import Activity

    day = Day(itinerary_version_id=version.id, day_index=1, date=date(2026, 7, 1), theme="Day 1")
    session.add(day)
    await session.flush()
    session.add(Activity(day_id=day.id, name="Colosseum", position=1, category="sightseeing"))
    await session.commit()

    # Fork as the owner of the public trip (they are EDITOR+ on their own trip)
    resp = await client.post(
        f"/api/v1/trips/{trip_id}/fork",
        json={"new_title": "My Forked Rome Trip"},
        headers={"Authorization": f"Bearer {s1['tokens']['owner']}"},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["id"]
    assert data["title"] == "My Forked Rome Trip"
    assert data["forked_from_id"] == trip_id


@pytest.mark.asyncio
async def test_fork_trip_not_public(client: AsyncClient, session: AsyncSession):
    s1 = await _setup_trip(session, {"owner": MemberRole.OWNER}, is_public=False)
    s2 = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    resp = await client.post(
        f"/api/v1/trips/{s1['trip_id']}/fork",
        json={"new_title": "Fork"},
        headers={"Authorization": f"Bearer {s2['tokens']['editor']}"},
    )
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_fork_trip_trip_not_found(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    resp = await client.post(
        "/api/v1/trips/00000000-0000-0000-0000-000000000000/fork",
        json={"new_title": "Fork"},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 404, resp.text
