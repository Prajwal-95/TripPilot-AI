"""API tests for activity reactions and ratings."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.activities import Activity
from app.models.activity_reaction import ActivityRating, ActivityReaction
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def reactions_setup(session: AsyncSession):
    owner = User(email="r_owner@r.com", display_name="O", password_hash="hash")
    viewer = User(email="r_view@r.com", display_name="V", password_hash="hash")
    nm = User(email="r_nm@r.com", display_name="N", password_hash="hash")
    session.add_all([owner, viewer, nm])
    await session.flush()

    trip = Trip(owner_id=owner.id, title="RT", destination="Goa", start_date=date(2026, 11, 1), end_date=date(2026, 11, 3))
    session.add(trip)
    await session.flush()
    session.add_all([
        TripMember(trip_id=trip.id, user_id=owner.id, role=MemberRole.OWNER),
        TripMember(trip_id=trip.id, user_id=viewer.id, role=MemberRole.VIEWER),
    ])
    await session.flush()

    ver = ItineraryVersion(trip_id=trip.id, version_number=1, source="manual", is_current=True, generation_meta={})
    session.add(ver)
    await session.flush()
    day = Day(itinerary_version_id=ver.id, date=date(2026, 11, 1), day_index=0, theme="")
    session.add(day)
    await session.flush()
    act = Activity(day_id=day.id, position=0, name="Beach", category="sightseeing", start_time="10:00", duration_min=60)
    act2 = Activity(day_id=day.id, position=1, name="Snorkel", category="water", start_time="14:00", duration_min=90)
    session.add_all([act, act2])
    await session.commit()

    return {
        "trip_id": trip.id,
        "activity_id": act.id,
        "activity_id2": act2.id,
        "tokens": {
            "owner": create_access_token(owner.id, owner.email),
            "viewer": create_access_token(viewer.id, viewer.email),
            "nm": create_access_token(nm.id, nm.email),
        },
    }


@pytest.mark.asyncio
async def test_toggle_reaction_add_remove(client: AsyncClient, reactions_setup):
    s = reactions_setup
    token = s["tokens"]["viewer"]
    r1 = await client.post(f"/api/v1/activities/{s['activity_id']}/reactions", json={"reaction": "fire"}, headers={"Authorization": f"Bearer {token}"})
    assert r1.status_code in (200, 201)
    r2 = await client.post(f"/api/v1/activities/{s['activity_id']}/reactions", json={"reaction": "fire"}, headers={"Authorization": f"Bearer {token}"})
    assert r2.status_code in (200, 201)


@pytest.mark.asyncio
async def test_toggle_reaction_replace_different(client: AsyncClient, reactions_setup):
    s = reactions_setup
    token = s["tokens"]["viewer"]
    await client.post(f"/api/v1/activities/{s['activity_id']}/reactions", json={"reaction": "fire"}, headers={"Authorization": f"Bearer {token}"})
    r = await client.post(f"/api/v1/activities/{s['activity_id']}/reactions", json={"reaction": "heart"}, headers={"Authorization": f"Bearer {token}"})
    assert r.status_code in (200, 201)


@pytest.mark.asyncio
async def test_rating_valid_range_and_invalid(client: AsyncClient, reactions_setup):
    s = reactions_setup
    token = s["tokens"]["viewer"]
    ok = await client.post(f"/api/v1/activities/{s['activity_id']}/ratings", json={"rating": 4}, headers={"Authorization": f"Bearer {token}"})
    assert ok.status_code in (200, 201)
    bad1 = await client.post(f"/api/v1/activities/{s['activity_id']}/ratings", json={"rating": 0}, headers={"Authorization": f"Bearer {token}"})
    assert bad1.status_code == 422
    bad2 = await client.post(f"/api/v1/activities/{s['activity_id']}/ratings", json={"rating": 6}, headers={"Authorization": f"Bearer {token}"})
    assert bad2.status_code == 422


@pytest.mark.asyncio
async def test_rerating_updates_existing(client: AsyncClient, reactions_setup, session: AsyncSession):
    s = reactions_setup
    token = s["tokens"]["viewer"]
    await client.post(f"/api/v1/activities/{s['activity_id']}/ratings", json={"rating": 3}, headers={"Authorization": f"Bearer {token}"})
    await client.post(f"/api/v1/activities/{s['activity_id']}/ratings", json={"rating": 5}, headers={"Authorization": f"Bearer {token}"})
    res = await session.execute(select(ActivityRating).where(ActivityRating.activity_id == s["activity_id"]))
    ratings = res.scalars().all()
    assert len(ratings) == 1
    assert ratings[0].rating == 5


@pytest.mark.asyncio
async def test_highlights_aggregate(client: AsyncClient, reactions_setup):
    s = reactions_setup
    t = s["tokens"]["owner"]
    await client.post(f"/api/v1/activities/{s['activity_id']}/ratings", json={"rating": 5}, headers={"Authorization": f"Bearer {t}"})
    await client.post(f"/api/v1/activities/{s['activity_id']}/reactions", json={"reaction": "fire"}, headers={"Authorization": f"Bearer {t}"})
    await client.post(f"/api/v1/activities/{s['activity_id2']}/ratings", json={"rating": 4}, headers={"Authorization": f"Bearer {t}"})
    hl = await client.get(f"/api/v1/trips/{s['trip_id']}/highlights", headers={"Authorization": f"Bearer {t}"})
    assert hl.status_code == 200
    data = hl.json()
    assert "top_rated" in data or "most_reacted" in data


@pytest.mark.asyncio
async def test_non_member_cannot_react_or_rate(client: AsyncClient, reactions_setup):
    s = reactions_setup
    tnm = s["tokens"]["nm"]
    r = await client.post(f"/api/v1/activities/{s['activity_id']}/reactions", json={"reaction": "fire"}, headers={"Authorization": f"Bearer {tnm}"})
    assert r.status_code in (403, 404)
    rr = await client.post(f"/api/v1/activities/{s['activity_id']}/ratings", json={"rating": 5}, headers={"Authorization": f"Bearer {tnm}"})
    assert rr.status_code in (403, 404)
