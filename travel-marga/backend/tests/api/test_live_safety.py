"""Tests for Live Trip Mode & one-tap safety check-ins
(/api/v1/trips/{id}/live, /live/checkin, /live/cab-card).

Membership is enforced by ``require_role("member")``.
owner/editor pass, viewer -> 403, non-member -> 404.
"""

from __future__ import annotations

from datetime import date
from unittest.mock import patch

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_supabase_service_client_dep
from app.core.security import create_access_token
from app.main import app
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


class _FakeResp:
    data = []


class _FakeQuery:
    def __init__(self, recorder, table):
        self._recorder = recorder
        self._table = table

    def insert(self, payload):
        self._recorder.append((self._table, dict(payload)))
        return self

    def execute(self):
        return _FakeResp()


class _FakeSupabase:
    def __init__(self):
        self.inserts: list[tuple[str, dict]] = []

    def from_(self, table):
        return _FakeQuery(self.inserts, table)


@pytest.fixture
async def fake_supabase():
    fake = _FakeSupabase()
    app.dependency_overrides[get_supabase_service_client_dep] = lambda: fake
    try:
        yield fake
    finally:
        app.dependency_overrides.pop(get_supabase_service_client_dep, None)


async def _setup(session: AsyncSession):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("A", "B", "C", "non_member"):
        u = User(email=f"{key}@live.com", display_name=f"User{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["A"].id,
        title="Live Trip",
        destination="Goa, India",
        start_date=date(2026, 11, 1),
        end_date=date(2026, 11, 5),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["A"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["B"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["C"].id, role=MemberRole.VIEWER))

    # Itinerary + an activity so the timeline has a stop.
    from app.services.itinerary_service import ItineraryService

    it = ItineraryService(session)
    version = await it.create_version(trip.id)
    day = await it.add_day(version.id, date_str="2026-11-02", theme="Beach")
    await it.add_activity(trip.id, day.id, {"name": "Baga Beach"})
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


def _base(s: dict) -> str:
    return f"/api/v1/trips/{s['trip_id']}/live"


@pytest.mark.asyncio
async def test_checkins_broadcast_to_group_chat(client: AsyncClient, session: AsyncSession, fake_supabase):
    s = await _setup(session)

    r1 = await client.post(
        f"{_base(s)}/checkin",
        json={"status": "reached_safely", "place_name": "Baga Beach"},
        headers=_auth("A", s["tokens"]),
    )
    assert r1.status_code == 201, r1.text

    r2 = await client.post(
        f"{_base(s)}/checkin",
        json={"status": "heading_next", "place_name": "Fort Aguada"},
        headers=_auth("B", s["tokens"]),
    )
    assert r2.status_code == 201, r2.text

    r3 = await client.post(
        f"{_base(s)}/checkin",
        json={"status": "need_help"},
        headers=_auth("C", s["tokens"]),
    )
    # Viewer is blocked by require_role (403).
    assert r3.status_code == 403, r3.text

    # Owner SOS.
    r4 = await client.post(
        f"{_base(s)}/checkin",
        json={"status": "need_help", "note": "Cab plate KA-01-AB-1234"},
        headers=_auth("A", s["tokens"]),
    )
    assert r4.status_code == 201, r4.text

    # Three announcements landed in trip_group_messages.
    messages = [p for (t, p) in fake_supabase.inserts if t == "trip_group_messages"]
    assert len(messages) == 3, messages
    contents = " || ".join(m["content"] for m in messages)
    assert "Reached Safely at Baga Beach" in contents
    assert "Heading to Next Stop: Fort Aguada" in contents
    assert "SOS / Need Help from UserA" in contents
    assert "KA-01-AB-1234" in contents


@pytest.mark.asyncio
async def test_latest_member_status_aggregation(client: AsyncClient, session: AsyncSession, fake_supabase):
    s = await _setup(session)
    # A checks in twice; latest should win.
    await client.post(
        f"{_base(s)}/checkin",
        json={"status": "heading_next", "place_name": "Beach"},
        headers=_auth("A", s["tokens"]),
    )
    await client.post(
        f"{_base(s)}/checkin",
        json={"status": "reached_safely", "place_name": "Hotel"},
        headers=_auth("A", s["tokens"]),
    )

    resp = await client.get(_base(s), headers=_auth("B", s["tokens"]))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    latest = {m["user_id"]: m for m in body["latest_member_statuses"]}
    # Only A has checked in.
    assert set(latest.keys()) == {s["users"]["A"].id}
    assert latest[s["users"]["A"].id]["status"] == "reached_safely"
    assert len(body["recent_checkins"]) == 2


@pytest.mark.asyncio
async def test_emergency_info_destination(client: AsyncClient, session: AsyncSession, fake_supabase):
    s = await _setup(session)
    resp = await client.get(_base(s), headers=_auth("A", s["tokens"]))
    assert resp.status_code == 200, resp.text
    info = resp.json()["emergency_info"]
    # India destination → 112 police.
    assert "112" in info["police"]
    assert "108" in info["ambulance"]
    assert info["women_helpline"]
    assert info["tourist_helpline"]
    assert info["safety_tip"]


@pytest.mark.asyncio
async def test_cab_card_with_llm(client: AsyncClient, session: AsyncSession, fake_supabase):
    s = await _setup(session)

    class _FakeLLM:
        async def generate(self, *_a, **_k):
            return {"local": "कृपया मुझे इस पते पर ले चलें", "phonetic": "Kripya...", "language": "Hindi"}

    with patch("app.services.live_safety_service.get_llm_provider", return_value=_FakeLLM()):
        resp = await client.post(
            f"{_base(s)}/cab-card",
            json={"place_name": "Baga Beach", "address": "Baga, Goa", "destination": "Goa"},
            headers=_auth("A", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["language"] == "Hindi"
    assert body["local"]
    assert "Baga Beach" in body["english"]


@pytest.mark.asyncio
async def test_cab_card_fallback(client: AsyncClient, session: AsyncSession, fake_supabase):
    s = await _setup(session)

    class _Boom:
        async def generate(self, *_a, **_k):
            raise RuntimeError("offline")

    with patch("app.services.live_safety_service.get_llm_provider", return_value=_Boom()):
        resp = await client.post(
            f"{_base(s)}/cab-card",
            json={"place_name": "Baga Beach", "destination": "Goa"},
            headers=_auth("A", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    # Hindi fallback for India/Goa.
    assert body["language"] == "Hindi"
    assert body["local"]


@pytest.mark.asyncio
async def test_rbac_gating(client: AsyncClient, session: AsyncSession, fake_supabase):
    s = await _setup(session)
    base = _base(s)

    ok = await client.get(base, headers=_auth("A", s["tokens"]))
    assert ok.status_code == 200, ok.text

    forbidden = await client.get(base, headers=_auth("C", s["tokens"]))
    assert forbidden.status_code == 403, forbidden.text

    missing = await client.get(base, headers=_auth("non_member", s["tokens"]))
    assert missing.status_code == 404, missing.text

    viewer_checkin = await client.post(
        f"{base}/checkin",
        json={"status": "reached_safely"},
        headers=_auth("C", s["tokens"]),
    )
    assert viewer_checkin.status_code == 403, viewer_checkin.text

    member_checkin = await client.post(
        f"{base}/checkin",
        json={"status": "reached_safely"},
        headers=_auth("B", s["tokens"]),
    )
    assert member_checkin.status_code == 200 or member_checkin.status_code == 201, member_checkin.text