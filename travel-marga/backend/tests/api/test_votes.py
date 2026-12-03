"""API tests for /api/v1/trips/{trip_id}/votes/*."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient

from app.core.security import create_access_token
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion, ItineraryVersionSource
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def vote_setup(session):
    users = {}
    tokens = {}
    for r in ["owner", "viewer", "non_member"]:
        u = User(email=f"{r}@vote.com", display_name=r.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[r] = u
        tokens[r] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Vote Trip",
        destination="Tokyo",
        start_date=date(2026, 9, 1),
        end_date=date(2026, 9, 5),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))
    await session.commit()

    # Create a real day + activities (votes FK to activities.id).
    version = ItineraryVersion(
        trip_id=trip.id,
        version_number=1,
        source=ItineraryVersionSource.MANUAL,
        is_current=True,
    )
    session.add(version)
    await session.flush()

    day = Day(itinerary_version_id=version.id, date=date(2026, 9, 1), day_index=1)
    session.add(day)
    await session.flush()

    act1 = Activity(day_id=day.id, position=0, name="Activity 1", category="sightseeing")
    act2 = Activity(day_id=day.id, position=1, name="Activity 2", category="dining")
    session.add_all([act1, act2])
    await session.commit()

    return {
        "trip_id": trip.id,
        "users": users,
        "tokens": tokens,
        "act1": act1.id,
        "act2": act2.id,
    }


@pytest.mark.asyncio
async def test_vote_requires_member(client: AsyncClient, vote_setup):
    s = vote_setup
    resp = await client.put(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act1']}/votes",
        json={"value": 1},
        headers={"Authorization": f"Bearer {s['tokens']['non_member']}"},
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_cast_and_toggle_vote(client: AsyncClient, vote_setup):
    s = vote_setup
    token = s["tokens"]["owner"]

    resp = await client.put(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act1']}/votes",
        json={"value": 1},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["value"] == 1

    # Toggle off (repeat same value)
    resp = await client.put(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act1']}/votes",
        json={"value": 1},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 404  # vote removed

    # Cast -1
    resp = await client.put(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act1']}/votes",
        json={"value": -1},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["value"] == -1


@pytest.mark.asyncio
async def test_vote_summary(client: AsyncClient, vote_setup):
    s = vote_setup
    await client.put(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act1']}/votes",
        json={"value": 1},
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    await client.put(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act1']}/votes",
        json={"value": 1},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act1']}/votes/summary",
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["upvotes"] == 2
    assert data["downvotes"] == 0
    assert data["net_score"] == 2
    assert data["current_user_vote"] == 1


@pytest.mark.asyncio
async def test_leaderboard(client: AsyncClient, vote_setup):
    s = vote_setup
    await client.put(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act1']}/votes",
        json={"value": 1},
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    await client.put(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act2']}/votes",
        json={"value": 1},
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    await client.put(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act2']}/votes",
        json={"value": 1},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    await client.put(
        f"/api/v1/trips/{s['trip_id']}/activities/{s['act2']}/votes",
        json={"value": -1},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/votes/leaderboard",
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 200
    items = resp.json()["items"]
    assert len(items) == 2
    # act1: owner +1 => net 1
    # act2: owner +1, viewer +1 then flips to -1 => owner +1, viewer -1 => net 0
    scores = {i["activity_id"]: i["net_score"] for i in items}
    assert scores[s["act1"]] == 1
    assert scores[s["act2"]] == 0