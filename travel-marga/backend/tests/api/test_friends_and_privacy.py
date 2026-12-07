"""Tests for friend requests, privacy-gated profiles, and the World Chat profile gate.

Covers the requirements:

* Non-friends get ``profile_locked: true`` and cannot send direct messages (``403``).
* Accepting a friend request unlocks ``GET /api/v1/profiles/{id}``
  (``profile_locked: false``) and 1-on-1 direct messaging; ``email`` and
  ``phone`` are never present in the response payload.
* World Chat requires a complete profile + photo (``403`` without photo) and
  displays ``sender_name`` + ``sender_avatar_url`` (never email).
"""

from __future__ import annotations

import json
from types import SimpleNamespace
from uuid import uuid4

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import text

from app.api.deps import get_current_user, get_supabase_service_client_dep
from app.core.security import create_access_token
from app.main import app

# ---------------------------------------------------------------------------
# Auth helpers (local JWT, same pattern as tests/api/test_profiles.py)
# ---------------------------------------------------------------------------


def _token(*, email: str, display_name: str | None = None, user_id: str | None = None) -> tuple[str, dict[str, str]]:
    uid = user_id or str(uuid4())
    claims: dict[str, object] = {}
    if display_name is not None:
        claims["display_name"] = display_name
    token = create_access_token(uid, email, extra_claims=claims or None)
    return uid, {"Authorization": f"Bearer {token}"}


async def _make_profile(session, user_id: str, display_name: str, *, complete: bool = True):
    """Insert (or update) a traveler_profiles row directly in SQLAlchemy DB."""
    from app.models.traveler_profiles import TravelerProfile

    profile = TravelerProfile(
        user_id=user_id,
        display_name=display_name,
        avatar_url="https://cdn.example.com/%s.png" % display_name.lower().replace(" ", "") if complete else None,
        home_city="Bengaluru, India" if complete else None,
        gender="prefer_not_to_say",
        travel_styles=["Foodie"] if complete else [],
        languages=["English"] if complete else [],
        is_email_verified=True,
    )
    await session.merge(profile)
    await session.commit()
    return profile


# ===========================================================================
# Friends & privacy (SQLAlchemy + local JWT)
# ===========================================================================


@pytest.mark.asyncio
async def test_friend_request_flow_and_privacy(client: AsyncClient, session):
    alice, ah = _token(email="alice@example.com", display_name="Alice")
    bob, bh = _token(email="bob@example.com", display_name="Bob")
    await _make_profile(session, alice, "Alice", complete=True)
    await _make_profile(session, bob, "Bob", complete=True)

    # Alice sends Bob a friend request.
    resp = await client.post(f"/api/v1/friends/request/{bob}", headers=ah)
    assert resp.status_code == 201, resp.text
    req = resp.json()
    assert req["status"] == "pending"
    assert req["requester_id"] == alice
    assert req["addressee_id"] == bob

    # Duplicate request → 400.
    resp = await client.post(f"/api/v1/friends/request/{bob}", headers=ah)
    assert resp.status_code == 400, resp.text

    # Self-request → 400.
    resp = await client.post(f"/api/v1/friends/request/{alice}", headers=ah)
    assert resp.status_code == 400, resp.text

    # Bob (addressee) accepts.
    resp = await client.post(f"/api/v1/friends/respond/{req['id']}", headers=bh, json={"status": "accepted"})
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "accepted"

    # Alice's friends list now includes Bob (safe card: no email/phone).
    resp = await client.get("/api/v1/friends", headers=ah)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    friend_cards = [f for f in body["friends"] if f["user_id"] == bob]
    assert len(friend_cards) == 1
    card = friend_cards[0]
    assert card["display_name"] == "Bob"
    assert card["home_city"] == "Bengaluru, India"
    assert "email" not in card
    assert "phone" not in card
    assert card["friendship_id"] is not None
    assert card["status"] == "accepted"

    # Bob's incoming/outgoing are now empty (accepted).
    resp = await client.get("/api/v1/friends", headers=bh)
    assert resp.status_code == 200
    assert resp.json()["incoming_requests"] == []
    assert resp.json()["outgoing_requests"] == []

    # ---- Privacy-gated profile: accepted friend sees full safe card ----
    resp = await client.get(f"/api/v1/profiles/{bob}", headers=ah)
    assert resp.status_code == 200, resp.text
    me = resp.json()
    assert me["user_id"] == bob
    assert me["display_name"] == "Bob"
    assert me["is_friend"] is True
    assert me["friendship_status"] == "accepted"
    assert me["profile_locked"] is False
    assert me["home_city"] == "Bengaluru, India"
    assert "Foodie" in me["travel_styles"]
    assert "email" not in me
    assert "phone" not in me
    assert "emergency_contact_phone" not in me

    # ---- 1-on-1 direct messaging now works between accepted friends ----
    resp = await client.get(f"/api/v1/friends/{bob}/messages", headers=ah)
    assert resp.status_code == 200, resp.text
    assert resp.json()["messages"] == []

    resp = await client.post(
        f"/api/v1/friends/{bob}/messages",
        headers=ah,
        json={"body": "Hey Bob, want to trek together?"},
    )
    assert resp.status_code == 201, resp.text
    dm = resp.json()
    assert dm["sender_id"] == alice
    assert dm["recipient_id"] == bob
    assert dm["sender_name"] == "Alice"
    assert dm["body"] == "Hey Bob, want to trek together?"
    assert "email" not in dm
    assert "phone" not in dm

    # Alice can read it back.
    resp = await client.get(f"/api/v1/friends/{bob}/messages", headers=ah)
    assert resp.status_code == 200
    msgs = resp.json()["messages"]
    assert len(msgs) == 1
    assert msgs[0]["body"] == "Hey Bob, want to trek together?"


@pytest.mark.asyncio
async def test_non_friend_cannot_message_or_see_full_profile(client: AsyncClient, session):
    alice, ah = _token(email="alice2@example.com", display_name="Alice2")
    bob, bh = _token(email="bob2@example.com", display_name="Bob2")
    await _make_profile(session, alice, "Alice2", complete=True)
    await _make_profile(session, bob, "Bob2", complete=True)

    # No friendship exists.
    resp = await client.get(f"/api/v1/profiles/{bob}", headers=ah)
    assert resp.status_code == 200, resp.text
    me = resp.json()
    assert me["user_id"] == bob
    assert me["display_name"] == "Bob2"
    assert me["is_friend"] is False
    assert me["profile_locked"] is True
    # Sensitive fields hidden.
    assert me.get("bio") is None
    assert me.get("home_city") is None
    assert me.get("travel_styles") is None
    assert me.get("languages") is None
    assert "email" not in me
    assert "phone" not in me
    assert "emergency_contact_phone" not in me

    # Cannot send a direct message.
    resp = await client.post(
        f"/api/v1/friends/{bob}/messages",
        headers=ah,
        json={"body": "hello"},
    )
    assert resp.status_code == 403, resp.text
    assert "only message accepted friends" in resp.json()["detail"].lower()

    # Cannot read direct messages.
    resp = await client.get(f"/api/v1/friends/{bob}/messages", headers=ah)
    assert resp.status_code == 403, resp.text

    # Declining leaves them non-friends.
    req_resp = await client.post(f"/api/v1/friends/request/{bob}", headers=ah)
    req_id = req_resp.json()["id"]
    resp = await client.post(f"/api/v1/friends/respond/{req_id}", headers=bh, json={"status": "declined"})
    assert resp.status_code == 200
    resp = await client.get(f"/api/v1/profiles/{bob}", headers=ah)
    assert resp.json()["profile_locked"] is True


@pytest.mark.asyncio
async def test_incoming_request_auto_accepts_on_mutual_request(client: AsyncClient, session):
    alice, ah = _token(email="alice3@example.com", display_name="Alice3")
    bob, bh = _token(email="bob3@example.com", display_name="Bob3")
    await _make_profile(session, alice, "Alice3", complete=True)
    await _make_profile(session, bob, "Bob3", complete=True)

    # Alice → Bob pending.
    req = await client.post(f"/api/v1/friends/request/{bob}", headers=ah)
    assert req.json()["status"] == "pending"

    # Bob → Alice while a pending incoming request exists → auto-accepted.
    resp = await client.post(f"/api/v1/friends/request/{alice}", headers=bh)
    assert resp.status_code == 201, resp.text
    assert resp.json()["status"] == "accepted"

    # Both now friends.
    for h in (ah, bh):
        friends = (await client.get("/api/v1/friends", headers=h)).json()["friends"]
        assert any(f["user_id"] == (bob if h is ah else alice) for f in friends)


# ===========================================================================
# World Chat profile gate (fake Supabase, same pattern as tests/api/test_community.py)
# ===========================================================================


class _FakeQuery:
    def __init__(self, store: dict, table: str):
        self.store = store
        self.table = table
        self.action = None
        self.payload = None
        self.filters = []
        self._mode = None
        self._desc = False
        self._limit = None

    def select(self, *args, **kwargs):
        return self

    def eq(self, column: str, value: object):
        self.filters.append(("eq", column, value))
        return self

    def in_(self, column: str, value):
        self.filters.append(("in", column, value))
        return self

    def maybe_single(self):
        self._mode = "maybe_single"
        return self

    def single(self):
        self._mode = "single"
        return self

    def order(self, *args, **kwargs):
        self._desc = kwargs.get("desc", False)
        return self

    def limit(self, n, *args, **kwargs):
        self._limit = n
        return self

    def insert(self, payload: dict):
        self.action = "insert"
        self.payload = dict(payload)
        return self

    def _matches(self, row: dict) -> bool:
        for kind, col, val in self.filters:
            if kind == "eq":
                if row.get(col) != val:
                    return False
            elif kind == "in":
                if row.get(col) not in val:
                    return False
        return True

    def execute(self) -> SimpleNamespace:
        rows = list(self.store.get(self.table, []))
        if self.action == "insert":
            row = dict(self.payload)
            row.setdefault("id", str(uuid4()))
            row.setdefault("created_at", "2026-07-01T00:00:00+00:00")
            row.setdefault("updated_at", "2026-07-01T00:00:00+00:00")
            self.store.setdefault(self.table, []).append(row)
            return SimpleNamespace(data=row, error=None)
        rows = [r for r in rows if self._matches(r)]
        if self._desc:
            rows.sort(key=lambda r: r.get("created_at", ""), reverse=True)
        if self._limit is not None:
            rows = rows[: self._limit]
        if self._mode in ("single", "maybe_single"):
            return SimpleNamespace(data=(rows[0] if rows else None), error=None)
        return SimpleNamespace(data=rows, error=None)


class _FakeSupabase:
    def __init__(self, store: dict):
        self.store = store

    def from_(self, table: str) -> _FakeQuery:
        return _FakeQuery(self.store, table)


def _seed_chat_store(me_profile: dict) -> dict:
    return {
        "traveler_profiles": [me_profile],
        "community_messages": [],
    }


@pytest.mark.asyncio
async def test_world_chat_rejects_incomplete_profile(client: AsyncClient):
    # Incomplete profile (no photo / no styles / no language) → 403.
    uid = str(uuid4())
    store = _seed_chat_store({
        "user_id": uid,
        "display_name": "Incomplete",
        "avatar_url": None,
        "home_city": None,
        "travel_styles": [],
        "languages": [],
    })
    fake = _FakeSupabase(store)
    app.dependency_overrides[get_current_user] = lambda: {
        "id": uid, "email": "inc@example.com", "display_name": "Incomplete", "avatar_url": None,
    }
    app.dependency_overrides[get_supabase_service_client_dep] = lambda: fake
    try:
        resp = await client.post(
            "/api/v1/community/messages",
            json={"content": "hello world", "message_type": "text"},
        )
        assert resp.status_code == 403, resp.text
        assert "profile" in resp.json()["detail"].lower()
        assert store["community_messages"] == []
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_world_chat_accepts_complete_profile_and_shows_sender_info(client: AsyncClient):
    uid = str(uuid4())
    store = _seed_chat_store({
        "user_id": uid,
        "display_name": "Prajwal Benare",
        "avatar_url": "https://cdn.example.com/prajwal.png",
        "home_city": "Bengaluru, India",
        "travel_styles": ["Foodie", "Photography"],
        "languages": ["English", "Kannada"],
    })
    fake = _FakeSupabase(store)
    app.dependency_overrides[get_current_user] = lambda: {
        "id": uid, "email": "prajwal@example.com", "display_name": "Prajwal Benare",
        "avatar_url": "https://cdn.example.com/prajwal.png",
    }
    app.dependency_overrides[get_supabase_service_client_dep] = lambda: fake
    try:
        resp = await client.post(
            "/api/v1/community/messages",
            json={"content": "Hello community!", "message_type": "text"},
        )
        assert resp.status_code == 201, resp.text
        data = resp.json()
        assert data["sender_id"] == uid
        assert data["sender_name"] == "Prajwal Benare"  # real display name, never email
        assert data["sender_avatar_url"] == "https://cdn.example.com/prajwal.png"
        assert "email" not in data

        # GET returns the enriched message.
        resp = await client.get("/api/v1/community/messages")
        assert resp.status_code == 200, resp.text
        msgs = resp.json()
        assert len(msgs) == 1
        assert msgs[0]["sender_name"] == "Prajwal Benare"
        assert msgs[0]["sender_avatar_url"] == "https://cdn.example.com/prajwal.png"
        assert msgs[0]["sender_avatar"] == "https://cdn.example.com/prajwal.png"
        assert "email" not in msgs[0]
    finally:
        app.dependency_overrides.clear()
