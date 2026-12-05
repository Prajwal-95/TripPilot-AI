"""Tests for the Meetup Point & Live Countdown pin.

Covers:
  * Pinning with ``minutes_from_now`` and with an explicit ``meet_at_iso``.
  * The pin broadcasts an announcement card into ``trip_group_messages``.
  * Reading active vs. cleared meetup state.
  * RBAC gating (member+ can GET; only editors/hosts can PUT/DELETE; viewer
    403; non-member 404).

The meetup pin is persisted through SQLAlchemy (embedded Postgres) and the
group-chat announcement goes through the Supabase service client, which we swap
for an in-process capturing fake so we can assert the broadcast.
"""

from __future__ import annotations

from datetime import date
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.core.supabase import supabase_service_scope
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


# --------------------------------------------------------------------------- #
# Capturing Supabase fake (records trip_group_messages inserts)
# --------------------------------------------------------------------------- #
class _Resp:
    def __init__(self, data: Any = None):
        self.data = data if data is not None else []


class _Builder:
    def __init__(self, store: list[dict[str, Any]], table: str):
        self._store = store
        self._table = table
        self._insert: dict[str, Any] | None = None

    def insert(self, data):
        self._insert = data
        return self

    def select(self, *a, **k):
        return self

    def eq(self, *a, **k):
        return self

    def order(self, *a, **k):
        return self

    def limit(self, *a, **k):
        return self

    def maybe_single(self):
        return self

    def single(self):
        return self

    def execute(self):
        if self._insert is not None and self._table == "trip_group_messages":
            self._store.append(dict(self._insert))
        return _Resp(data=[])


class _CapturingClient:
    def __init__(self) -> None:
        self.group_messages: list[dict[str, Any]] = []

    def from_(self, table: str) -> _Builder:
        return _Builder(self.group_messages, table)


async def _setup(session: AsyncSession):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("owner", "editor", "viewer", "non_member"):
        u = User(email=f"{key}@meetup.com", display_name=f"Cap{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Meetup Trip",
        destination="Goa, India",
        start_date=date(2026, 9, 1),
        end_date=date(2026, 9, 4),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["editor"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))
    await session.commit()
    return {"trip_id": trip.id, "users": users, "tokens": tokens}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


def _url(s: dict) -> str:
    return f"/api/v1/trips/{s['trip_id']}/meetup"


# --------------------------------------------------------------------------- #
# Pinning + broadcast
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_pin_with_minutes_from_now_broadcasts(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    capturing = _CapturingClient()
    async with supabase_service_scope(capturing):
        resp = await client.put(
            _url(s),
            json={"place_name": "Platform 4 Main Gate", "minutes_from_now": 15},
            headers=_auth("editor", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["active"] is True
    assert body["meetup"]["place_name"] == "Platform 4 Main Gate"
    assert body["meetup"]["is_active"] is True
    assert body["meetup"]["meet_at"]

    # Announcement broadcast into trip_group_messages.
    assert len(capturing.group_messages) == 1
    msg = capturing.group_messages[0]
    assert msg["trip_id"] == s["trip_id"]
    assert "Meetup Point Pinned" in msg["content"]
    assert "Platform 4 Main Gate" in msg["content"]
    assert "Meet in" in msg["content"]


@pytest.mark.asyncio
async def test_pin_with_explicit_iso_and_note(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    capturing = _CapturingClient()
    iso = "2026-09-01T18:30:00+00:00"
    async with supabase_service_scope(capturing):
        resp = await client.put(
            _url(s),
            json={
                "place_name": "Baga Beach Entrance",
                "landmark_note": "Near the blue clock tower",
                "lat": 15.5937,
                "lng": 73.8329,
                "meet_at_iso": iso,
            },
            headers=_auth("owner", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["meetup"]["place_name"] == "Baga Beach Entrance"
    assert body["meetup"]["landmark_note"] == "Near the blue clock tower"
    assert body["meetup"]["lat"] == 15.5937
    assert body["meetup"]["meet_at"].startswith("2026-09-01T18:30:00")
    # Note included in the announcement.
    assert "blue clock tower" in capturing.group_messages[0]["content"]


@pytest.mark.asyncio
async def test_pin_requires_a_time(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    resp = await client.put(
        _url(s),
        json={"place_name": "Somewhere"},
        headers=_auth("editor", s["tokens"]),
    )
    assert resp.status_code == 422, resp.text


# --------------------------------------------------------------------------- #
# Read active vs cleared
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_get_active_then_cleared(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    capturing = _CapturingClient()

    # Initially none.
    async with supabase_service_scope(capturing):
        r0 = await client.get(_url(s), headers=_auth("editor", s["tokens"]))
    assert r0.status_code == 200, r0.text
    assert r0.json() == {"active": False, "meetup": None}

    # Pin it.
    async with supabase_service_scope(capturing):
        r1 = await client.put(
            _url(s),
            json={"place_name": "Meeting Point", "minutes_from_now": 30},
            headers=_auth("editor", s["tokens"]),
        )
    assert r1.status_code == 200, r1.text

    # Read active.
    r2 = await client.get(_url(s), headers=_auth("editor", s["tokens"]))
    assert r2.status_code == 200, r2.text
    assert r2.json()["active"] is True
    assert r2.json()["meetup"]["place_name"] == "Meeting Point"

    # Clear it.
    r3 = await client.delete(_url(s), headers=_auth("editor", s["tokens"]))
    assert r3.status_code == 200, r3.text
    assert r3.json() == {"active": False, "meetup": None}

    # Read cleared.
    r4 = await client.get(_url(s), headers=_auth("editor", s["tokens"]))
    assert r4.status_code == 200, r4.text
    assert r4.json()["active"] is False
    assert r4.json()["meetup"] is None


# --------------------------------------------------------------------------- #
# RBAC
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_get_rbac(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = _url(s)
    # member+ (owner/editor) -> 200
    for role in ("owner", "editor"):
        r = await client.get(url, headers=_auth(role, s["tokens"]))
        assert r.status_code == 200, r.text
    # viewer -> 403
    rv = await client.get(url, headers=_auth("viewer", s["tokens"]))
    assert rv.status_code == 403, rv.text
    # non-member -> 404
    rn = await client.get(url, headers=_auth("non_member", s["tokens"]))
    assert rn.status_code == 404, rn.text
    # unauthenticated -> 401
    ru = await client.get(url)
    assert ru.status_code == 401, ru.text


@pytest.mark.asyncio
async def test_put_delete_rbac(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = _url(s)
    capturing = _CapturingClient()
    payload = {"place_name": "Gate", "minutes_from_now": 15}

    # viewer -> 403 (cannot pin)
    async with supabase_service_scope(capturing):
        rv = await client.put(url, json=payload, headers=_auth("viewer", s["tokens"]))
    assert rv.status_code == 403, rv.text

    # non-member -> 404
    async with supabase_service_scope(capturing):
        rn = await client.put(url, json=payload, headers=_auth("non_member", s["tokens"]))
    assert rn.status_code == 404, rn.text

    # editor -> 200 (pin)
    async with supabase_service_scope(capturing):
        re = await client.put(url, json=payload, headers=_auth("editor", s["tokens"]))
    assert re.status_code == 200, re.text

    # owner -> 200 (update)
    async with supabase_service_scope(capturing):
        ro = await client.put(url, json=payload, headers=_auth("owner", s["tokens"]))
    assert ro.status_code == 200, ro.text

    # viewer cannot delete -> 403
    rv2 = await client.delete(url, headers=_auth("viewer", s["tokens"]))
    assert rv2.status_code == 403, rv2.text

    # non-member cannot delete -> 404
    rn2 = await client.delete(url, headers=_auth("non_member", s["tokens"]))
    assert rn2.status_code == 404, rn2.text

    # editor can delete -> 200
    rd = await client.delete(url, headers=_auth("editor", s["tokens"]))
    assert rd.status_code == 200, rd.text