"""API tests for /api/v1/trips/{trip_id}/comments/* and reactions."""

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
async def comment_setup(session):
    users = {}
    tokens = {}
    for r in ["owner", "editor", "viewer", "non_member"]:
        u = User(email=f"{r}@comment.com", display_name=r.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[r] = u
        tokens[r] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Comment Trip",
        destination="Paris",
        start_date=date(2026, 8, 1),
        end_date=date(2026, 8, 5),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["editor"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))
    await session.commit()

    # Create an itinerary version with a day and activity for testing comments
    version = ItineraryVersion(
        trip_id=trip.id,
        version_number=1,
        source=ItineraryVersionSource.MANUAL,
        is_current=True,
    )
    session.add(version)
    await session.flush()

    day = Day(
        itinerary_version_id=version.id,
        date=date(2026, 8, 1),
        day_index=1,
    )
    session.add(day)
    await session.flush()

    activity = Activity(
        day_id=day.id,
        position=0,
        name="Eiffel Tower",
        category="sightseeing",
        start_time="09:00",
        duration_min=120,
    )
    session.add(activity)
    await session.commit()

    return {
        "trip_id": trip.id,
        "users": users,
        "tokens": tokens,
        "day_id": day.id,
        "activity_id": activity.id,
    }


@pytest.mark.asyncio
async def test_create_comment_requires_member(client: AsyncClient, comment_setup):
    s = comment_setup
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/comments",
        json={"target_type": "activity", "target_id": "act-1", "content": "Nice!"},
        headers={"Authorization": f"Bearer {s['tokens']['non_member']}"},
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_create_and_list_comments(client: AsyncClient, comment_setup):
    s = comment_setup
    token = s["tokens"]["owner"]

    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/comments",
        json={"target_type": "activity", "target_id": s["activity_id"], "content": "Great idea"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["content"] == "Great idea"
    assert data["target_type"] == "activity"
    assert data["target_id"] == s["activity_id"]
    comment_id = data["id"]

    # List
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/comments",
        params={"target_type": "activity", "target_id": s["activity_id"]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    comments = resp.json()
    assert len(comments) == 1
    assert comments[0]["id"] == comment_id


@pytest.mark.asyncio
async def test_delete_own_comment(client: AsyncClient, comment_setup):
    s = comment_setup
    post = await client.post(
        f"/api/v1/trips/{s['trip_id']}/comments",
        json={"target_type": "day", "target_id": s["day_id"], "content": "hi"},
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    cid = post.json()["id"]

    # editor cannot delete
    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/comments/{cid}",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 403

    # owner deletes
    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/comments/{cid}",
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 204


@pytest.mark.asyncio
async def test_toggle_reaction(client: AsyncClient, comment_setup):
    s = comment_setup
    token = s["tokens"]["viewer"]

    # Toggle on
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/reactions",
        json={"target_type": "activity", "target_id": s["activity_id"], "emoji": "👍"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    assert resp.json()["action"] == "added"

    # Toggle off
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/reactions",
        json={"target_type": "activity", "target_id": s["activity_id"], "emoji": "👍"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    assert resp.json()["action"] == "removed"


@pytest.mark.asyncio
async def test_get_reaction_agg(client: AsyncClient, comment_setup):
    s = comment_setup
    await client.post(
        f"/api/v1/trips/{s['trip_id']}/reactions",
        json={"target_type": "activity", "target_id": s["activity_id"], "emoji": "🔥"},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    await client.post(
        f"/api/v1/trips/{s['trip_id']}/reactions",
        json={"target_type": "activity", "target_id": s["activity_id"], "emoji": "🔥"},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/reactions",
        params={"target_type": "activity", "target_id": s["activity_id"]},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["target_type"] == "activity"
    assert len(data["reactions"]) == 1
    assert data["reactions"][0]["emoji"] == "🔥"
    assert data["reactions"][0]["count"] == 2