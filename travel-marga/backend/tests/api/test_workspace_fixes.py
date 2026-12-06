"""Regression tests for the live /trips/[id] console-error fixes.

Covers:
  * Activity vote toggle via ``POST /trips/{id}/activities/{aid}/vote`` — the
    endpoint that previously raised
    ``UniqueViolationError: activity_votes_activity_id_user_id_key`` because it
    queried by ``trip_id`` and blindly inserted. Same value must toggle OFF,
    a different value must UPDATE, and only a missing row may INSERT.
  * Activity reaction toggle actually inserts then deletes exactly one row.
  * Graceful ``200`` fallbacks on ``GET /meetup`` and ``GET /split`` when the
    underlying table/query raises ``SQLAlchemyError`` (patch SQL not applied).
"""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.activities import Activity
from app.models.activity_reaction import ActivityReaction
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User
from app.models.vote import Vote


async def _setup(session: AsyncSession):
    owner = User(email="wf_owner@wf.com", display_name="O", password_hash="hash")
    member = User(email="wf_member@wf.com", display_name="M", password_hash="hash")
    session.add_all([owner, member])
    await session.flush()

    trip = Trip(
        owner_id=owner.id,
        title="WF",
        destination="Goa",
        start_date=date(2026, 11, 1),
        end_date=date(2026, 11, 3),
    )
    session.add(trip)
    await session.flush()
    session.add_all([
        TripMember(trip_id=trip.id, user_id=owner.id, role=MemberRole.OWNER),
        TripMember(trip_id=trip.id, user_id=member.id, role=MemberRole.EDITOR),
    ])
    await session.flush()

    ver = ItineraryVersion(
        trip_id=trip.id, version_number=1, source="manual", is_current=True, generation_meta={}
    )
    session.add(ver)
    await session.flush()
    day = Day(itinerary_version_id=ver.id, date=date(2026, 11, 1), day_index=1, theme="")
    session.add(day)
    await session.flush()
    act = Activity(
        day_id=day.id, position=0, name="Beach", category="sightseeing",
        start_time="10:00", duration_min=60,
    )
    session.add(act)
    await session.commit()

    return {
        "trip_id": trip.id,
        "activity_id": act.id,
        "tokens": {
            "owner": create_access_token(owner.id, owner.email),
            "member": create_access_token(member.id, member.email),
        },
    }


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# --------------------------------------------------------------------------- #
# Activity vote toggle (singular /vote endpoint)
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_activity_vote_toggle_no_unique_violation(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = f"/api/v1/trips/{s['trip_id']}/activities/{s['activity_id']}/vote"
    tok = _auth(s["tokens"]["member"])

    # First cast (+1).
    r1 = await client.post(url, json={"vote": 1}, headers=tok)
    assert r1.status_code == 200, r1.text
    assert r1.json()["user_vote"] == 1
    assert r1.json()["upvotes"] == 1

    # Same value again -> toggle OFF (must NOT 500 / UniqueViolationError).
    r2 = await client.post(url, json={"vote": 1}, headers=tok)
    assert r2.status_code == 200, r2.text
    assert r2.json()["user_vote"] == 0
    assert r2.json()["upvotes"] == 0

    # Exactly zero rows persisted after toggling off.
    rows = (await session.execute(select(Vote).where(Vote.activity_id == s["activity_id"]))).scalars().all()
    assert rows == []


@pytest.mark.asyncio
async def test_activity_vote_change_value_updates(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = f"/api/v1/trips/{s['trip_id']}/activities/{s['activity_id']}/vote"
    tok = _auth(s["tokens"]["member"])

    await client.post(url, json={"vote": 1}, headers=tok)
    r = await client.post(url, json={"vote": -1}, headers=tok)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["user_vote"] == -1
    assert body["upvotes"] == 0
    assert body["downvotes"] == 1

    # Still a single row (updated in place, not duplicated).
    rows = (await session.execute(select(Vote).where(Vote.activity_id == s["activity_id"]))).scalars().all()
    assert len(rows) == 1
    assert rows[0].value == -1


@pytest.mark.asyncio
async def test_activity_vote_explicit_zero_clears(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = f"/api/v1/trips/{s['trip_id']}/activities/{s['activity_id']}/vote"
    tok = _auth(s["tokens"]["member"])

    await client.post(url, json={"vote": 1}, headers=tok)
    r = await client.post(url, json={"vote": 0}, headers=tok)
    assert r.status_code == 200, r.text
    assert r.json()["user_vote"] == 0


# --------------------------------------------------------------------------- #
# Reaction toggle inserts then deletes exactly one row
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_reaction_toggle_inserts_then_deletes(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = f"/api/v1/activities/{s['activity_id']}/reactions"
    tok = _auth(s["tokens"]["member"])

    r1 = await client.post(url, json={"reaction": "fire"}, headers=tok)
    assert r1.status_code == 200, r1.text
    assert r1.json()["toggled"] == "added"
    rows = (await session.execute(select(ActivityReaction).where(ActivityReaction.activity_id == s["activity_id"]))).scalars().all()
    assert len(rows) == 1

    r2 = await client.post(url, json={"reaction": "fire"}, headers=tok)
    assert r2.status_code == 200, r2.text
    assert r2.json()["toggled"] == "removed"
    rows = (await session.execute(select(ActivityReaction).where(ActivityReaction.activity_id == s["activity_id"]))).scalars().all()
    assert rows == []


# --------------------------------------------------------------------------- #
# Graceful 200 fallbacks when patch tables are absent
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_meetup_get_graceful_fallback(client: AsyncClient, session: AsyncSession, monkeypatch):
    s = await _setup(session)

    async def _boom(self, trip_id):
        raise SQLAlchemyError("relation \"trip_meetup_pins\" does not exist")

    from app.services.meetup_service import MeetupService

    monkeypatch.setattr(MeetupService, "get_active", _boom)

    r = await client.get(
        f"/api/v1/trips/{s['trip_id']}/meetup", headers=_auth(s["tokens"]["member"])
    )
    assert r.status_code == 200, r.text
    assert r.json() == {"active": False, "meetup": None}


@pytest.mark.asyncio
async def test_split_get_graceful_fallback(client: AsyncClient, session: AsyncSession, monkeypatch):
    s = await _setup(session)

    async def _boom(self, trip_id, member_ids):
        raise SQLAlchemyError("relation \"trip_expenses\" does not exist")

    from app.services.trip_expense_service import TripExpenseService

    monkeypatch.setattr(TripExpenseService, "compute_summary", _boom)

    r = await client.get(
        f"/api/v1/trips/{s['trip_id']}/split", headers=_auth(s["tokens"]["member"])
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["trip_id"] == s["trip_id"]
    assert body["total_spend"] == 0
    assert body["expenses"] == []
    assert body["member_balances"] == []
    assert body["settlements"] == []