"""Tests for Group Polls & Activity Voting (/api/v1/trips/{id}/group-polls,
/activity-votes, /activities/{id}/vote).

Membership is enforced by ``require_role("member")`` (SQLAlchemy primary).
owner/editor pass, viewer → 403, non-member → 404.
"""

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


async def _setup(session: AsyncSession):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    suffix = uuid.uuid4().hex[:8]
    for key in ("A", "B", "C", "non_member"):
        u = User(email=f"{key}-{suffix}@poll.com", display_name=f"User{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["A"].id,
        title="Poll Trip",
        destination="Goa",
        start_date=date(2026, 10, 1),
        end_date=date(2026, 10, 5),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["A"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["B"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["C"].id, role=MemberRole.VIEWER))

    # Itinerary + one activity so activity-voting has a target.
    from app.services.itinerary_service import ItineraryService

    it = ItineraryService(session)
    version = await it.create_version(trip.id)
    day = await it.add_day(version.id, date_str="2026-10-02", theme="Beach")
    act = await it.add_activity(trip.id, day.id, {"name": "Sunset at the beach"})
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens, "activity_id": act.id}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


async def _create_poll(client: AsyncClient, s: dict, *, question="Which beach?", options=None, multiple=False):
    return await client.post(
        f"/api/v1/trips/{s['trip_id']}/group-polls",
        json={
            "question": question,
            "options": options or ["Baga", "Anjuna", "Palolem"],
            "allow_multiple": multiple,
        },
        headers=_auth("A", s["tokens"]),
    )


@pytest.mark.asyncio
async def test_create_poll(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    resp = await _create_poll(client, s)
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["question"] == "Which beach?"
    assert len(body["options"]) == 3
    assert body["is_closed"] is False
    assert body["total_votes"] == 0


@pytest.mark.asyncio
async def test_create_poll_validation(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    # Only one option → 422.
    resp = await _create_poll(client, s, options=["Only one"])
    assert resp.status_code == 422, resp.text


@pytest.mark.asyncio
async def test_single_choice_replaces_vote(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    poll = (await _create_poll(client, s)).json()
    opt1, opt2 = poll["options"][0]["id"], poll["options"][1]["id"]
    base = f"/api/v1/trips/{s['trip_id']}/group-polls/{poll['id']}/vote"

    r1 = await client.post(base, json={"option_id": opt1}, headers=_auth("B", s["tokens"]))
    assert r1.status_code == 200, r1.text
    assert r1.json()["current_user_option_ids"] == [opt1]

    # Voting a different option replaces the previous one (single choice).
    r2 = await client.post(base, json={"option_id": opt2}, headers=_auth("B", s["tokens"]))
    assert r2.status_code == 200, r2.text
    body = r2.json()
    assert body["current_user_option_ids"] == [opt2]
    counts = {o["id"]: o["vote_count"] for o in body["options"]}
    assert counts[opt1] == 0 and counts[opt2] == 1


@pytest.mark.asyncio
async def test_multi_choice_allows_multiple(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    poll = (await _create_poll(client, s, multiple=True)).json()
    opt1, opt2 = poll["options"][0]["id"], poll["options"][1]["id"]
    base = f"/api/v1/trips/{s['trip_id']}/group-polls/{poll['id']}/vote"

    await client.post(base, json={"option_id": opt1}, headers=_auth("B", s["tokens"]))
    r2 = await client.post(base, json={"option_id": opt2}, headers=_auth("B", s["tokens"]))
    assert r2.status_code == 200, r2.text
    assert set(r2.json()["current_user_option_ids"]) == {opt1, opt2}


@pytest.mark.asyncio
async def test_vote_toggle_off(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    poll = (await _create_poll(client, s)).json()
    opt1 = poll["options"][0]["id"]
    base = f"/api/v1/trips/{s['trip_id']}/group-polls/{poll['id']}/vote"

    await client.post(base, json={"option_id": opt1}, headers=_auth("B", s["tokens"]))
    r2 = await client.post(base, json={"option_id": opt1}, headers=_auth("B", s["tokens"]))
    assert r2.status_code == 200, r2.text
    assert r2.json()["current_user_option_ids"] == []
    assert r2.json()["total_votes"] == 0


@pytest.mark.asyncio
async def test_vote_on_closed_poll_is_400(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    poll = (await _create_poll(client, s)).json()
    opt1 = poll["options"][0]["id"]
    close = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/group-polls/{poll['id']}/close",
        headers=_auth("A", s["tokens"]),
    )
    assert close.status_code == 200, close.text
    assert close.json()["is_closed"] is True

    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/group-polls/{poll['id']}/vote",
        json={"option_id": opt1},
        headers=_auth("B", s["tokens"]),
    )
    assert resp.status_code == 400, resp.text


@pytest.mark.asyncio
async def test_close_permissions(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    poll = (await _create_poll(client, s)).json()
    url = f"/api/v1/trips/{s['trip_id']}/group-polls/{poll['id']}/close"

    # Non-creator, non-owner member (B) → 403.
    forbidden = await client.patch(url, headers=_auth("B", s["tokens"]))
    assert forbidden.status_code == 403, forbidden.text

    # Owner (A) can close → 200.
    ok = await client.patch(url, headers=_auth("A", s["tokens"]))
    assert ok.status_code == 200, ok.text


@pytest.mark.asyncio
async def test_activity_voting(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    aid = s["activity_id"]
    url = f"/api/v1/trips/{s['trip_id']}/activities/{aid}/vote"

    # A (owner) upvotes.
    up = await client.post(url, json={"vote": 1}, headers=_auth("A", s["tokens"]))
    assert up.status_code == 200, up.text
    assert up.json()["upvotes"] == 1 and up.json()["score"] == 1 and up.json()["user_vote"] == 1

    # B (editor) downvotes.
    down = await client.post(url, json={"vote": -1}, headers=_auth("B", s["tokens"]))
    assert down.status_code == 200, down.text
    assert down.json()["upvotes"] == 1 and down.json()["downvotes"] == 1 and down.json()["score"] == 0

    # A clears their vote → up=0, down=1.
    clear = await client.post(url, json={"vote": 0}, headers=_auth("A", s["tokens"]))
    assert clear.status_code == 200, clear.text
    body = clear.json()
    assert body["upvotes"] == 0 and body["downvotes"] == 1 and body["score"] == -1

    # Summary endpoint reflects the same.
    summary = await client.get(
        f"/api/v1/trips/{s['trip_id']}/activity-votes", headers=_auth("A", s["tokens"])
    )
    assert summary.status_code == 200, summary.text
    rows = {r["activity_id"]: r for r in summary.json()}
    assert rows[aid]["downvotes"] == 1


@pytest.mark.asyncio
async def test_rbac_gating(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    trip_id = s["trip_id"]

    ok = await client.get(f"/api/v1/trips/{trip_id}/group-polls", headers=_auth("A", s["tokens"]))
    assert ok.status_code == 200, ok.text

    forbidden = await client.get(
        f"/api/v1/trips/{trip_id}/group-polls", headers=_auth("C", s["tokens"])
    )
    assert forbidden.status_code == 403, forbidden.text

    missing = await client.get(
        f"/api/v1/trips/{trip_id}/group-polls", headers=_auth("non_member", s["tokens"])
    )
    assert missing.status_code == 404, missing.text

    viewer_create = await client.post(
        f"/api/v1/trips/{trip_id}/group-polls",
        json={"question": "Q?", "options": ["A", "B"]},
        headers=_auth("C", s["tokens"]),
    )
    assert viewer_create.status_code == 403, viewer_create.text