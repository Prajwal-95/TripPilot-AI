"""API tests for /api/v1/community/messages (text messages + trip invites)."""

from __future__ import annotations

import json
from types import SimpleNamespace
from uuid import uuid4

import pytest
import pytest_asyncio
from httpx import AsyncClient

from app.api.deps import get_current_user, get_supabase_service_client_dep
from app.main import app

HOST = {
    "id": "user-host",
    "email": "host@example.com",
    "display_name": "Host User",
    "avatar_url": None,
}
GUEST = {
    "id": "user-guest",
    "email": "guest@example.com",
    "display_name": "Guest User",
    "avatar_url": None,
}
TRIP_ID = "trip-host-1"


# ---------------------------------------------------------------------------
# In-memory fake Supabase client
# ---------------------------------------------------------------------------


class _FakeQuery:
    """Chainable stand-in for a Supabase query builder backed by a dict store."""

    def __init__(self, store: dict, table: str):
        self.store = store
        self.table = table
        self.action: str | None = None
        self.payload: dict | None = None
        self.filters: list[tuple[str, object]] = []
        self._mode: str | None = None  # "single" | "maybe_single"
        self._desc = False
        self._limit: int | None = None

    def select(self, *args, **kwargs):
        return self

    def eq(self, column: str, value: object):
        self.filters.append(("eq", column, value))
        return self

    def is_(self, column: str, value: object):
        self.filters.append(("is", column, value))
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

    def update(self, payload: dict):
        self.action = "update"
        self.payload = dict(payload)
        return self

    def _matches(self, row: dict) -> bool:
        for kind, col, val in self.filters:
            if kind == "eq":
                if row.get(col) != val:
                    return False
            else:  # "is"
                if val == "null":
                    if row.get(col) is not None:
                        return False
                elif row.get(col) != val:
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
        if self.action == "update":
            for row in self.store.get(self.table, []):
                if self._matches(row):
                    row.update(self.payload)
                    return SimpleNamespace(data=row, error=None)
            return SimpleNamespace(data=None, error=None)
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


def _seed_store() -> dict:
    return {
        "trips": [
            {
                "id": TRIP_ID,
                "owner_id": HOST["id"],
                "title": "Tokyo Trip",
                "destination": "Tokyo, Japan",
                "start_date": "2026-07-01",
                "end_date": "2026-07-03",
                "travelers": 2,
                "budget_minor": 500000,
                "currency": "USD",
                "preferences": {},
                "deleted_at": None,
            }
        ],
        "profiles": [
            {"id": HOST["id"], "display_name": "Host User", "email": HOST["email"]},
            {"id": GUEST["id"], "display_name": "Guest User", "email": GUEST["email"]},
        ],
        "traveler_profiles": [
            {
                "user_id": HOST["id"],
                "display_name": "Host User",
                "avatar_url": "https://cdn.example.com/host.png",
                "home_city": "Bengaluru, India",
                "travel_styles": ["Foodie"],
                "languages": ["English"],
            },
            {
                "user_id": GUEST["id"],
                "display_name": "Guest User",
                "avatar_url": "https://cdn.example.com/guest.png",
                "home_city": "Delhi, India",
                "travel_styles": ["Adventure"],
                "languages": ["Hindi"],
            },
        ],
        "community_messages": [],
    }


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest_asyncio.fixture
async def api_overrides():
    """Install a fake Supabase client with HOST as the current user.

    Yields ``(fake, store, current_user_cell)``; tests may mutate
    ``current_user_cell["user"]`` to switch the authenticated user mid-test.
    """
    store = _seed_store()
    fake = _FakeSupabase(store)
    current_user = {"user": HOST}

    async def fake_user() -> dict:
        return current_user["user"]

    def fake_supabase() -> _FakeSupabase:
        return fake

    app.dependency_overrides[get_current_user] = fake_user
    app.dependency_overrides[get_supabase_service_client_dep] = fake_supabase
    try:
        yield fake, store, current_user
    finally:
        app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Tests: GET /api/v1/community/messages
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_list_community_messages_requires_auth(client: AsyncClient):
    """401 when no bearer token is supplied (real get_current_user runs)."""
    resp = await client.get("/api/v1/community/messages")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_list_community_messages_empty(client: AsyncClient, api_overrides):
    _, store, _ = api_overrides
    resp = await client.get("/api/v1/community/messages")
    assert resp.status_code == 200
    assert resp.json() == []
    assert store["community_messages"] == []


# ---------------------------------------------------------------------------
# Tests: POST /api/v1/community/messages (text)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_post_text_message(client: AsyncClient, api_overrides):
    fake, store, _ = api_overrides
    resp = await client.post(
        "/api/v1/community/messages",
        json={"content": "Hello community", "message_type": "text"},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["content"] == "Hello community"
    assert data["message_type"] == "text"
    assert data["sender_id"] == HOST["id"]
    assert data["sender_name"] == "Host User"
    assert data["trip_id"] is None
    assert store["community_messages"][0]["sender_id"] == HOST["id"]


@pytest.mark.asyncio
async def test_post_text_message_then_list(client: AsyncClient, api_overrides):
    _, store, _ = api_overrides
    post = await client.post(
        "/api/v1/community/messages",
        json={"content": "First", "message_type": "text"},
    )
    assert post.status_code == 201

    resp = await client.get("/api/v1/community/messages")
    assert resp.status_code == 200
    msgs = resp.json()
    assert len(msgs) == 1
    assert msgs[0]["content"] == "First"
    assert msgs[0]["sender_id"] == HOST["id"]


# ---------------------------------------------------------------------------
# Tests: POST /api/v1/community/messages (trip_invite)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_post_trip_invite_as_host(client: AsyncClient, api_overrides):
    _, store, _ = api_overrides
    resp = await client.post(
        "/api/v1/community/messages",
        json={
            "content": "Join my Tokyo trip!",
            "message_type": "trip_invite",
            "trip_id": TRIP_ID,
        },
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["message_type"] == "trip_invite"
    assert data["trip_id"] == TRIP_ID
    snapshot = json.loads(data["content"])
    assert snapshot["title"] == "Tokyo Trip"
    assert snapshot["owner_id"] == HOST["id"]
    assert snapshot["custom_message"] == "Join my Tokyo trip!"
    assert store["community_messages"][0]["message_type"] == "trip_invite"


@pytest.mark.asyncio
async def test_post_trip_invite_forbidden_for_non_host(client: AsyncClient, api_overrides):
    _, store, current_user = api_overrides
    current_user["user"] = GUEST  # guest is not the trip host
    resp = await client.post(
        "/api/v1/community/messages",
        json={
            "content": "Join my trip!",
            "message_type": "trip_invite",
            "trip_id": TRIP_ID,
        },
    )
    assert resp.status_code == 403, resp.text
    assert "Only the trip host" in resp.json()["detail"]
    assert store["community_messages"] == []


@pytest.mark.asyncio
async def test_post_trip_invite_requires_trip_id(client: AsyncClient, api_overrides):
    resp = await client.post(
        "/api/v1/community/messages",
        json={"content": "invite", "message_type": "trip_invite"},
    )
    assert resp.status_code == 400, resp.text
    assert "trip_id is required" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_post_trip_invite_trip_not_found(client: AsyncClient, api_overrides):
    resp = await client.post(
        "/api/v1/community/messages",
        json={
            "content": "invite",
            "message_type": "trip_invite",
            "trip_id": "00000000-0000-0000-0000-000000000000",
        },
    )
    assert resp.status_code == 404, resp.text
    assert resp.json()["detail"] == "Trip not found"


# ---------------------------------------------------------------------------
# Tests: group_preference safety filter on trip invites
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_post_trip_invite_persists_group_preference(client: AsyncClient, api_overrides):
    _, store, _ = api_overrides
    resp = await client.post(
        "/api/v1/community/messages",
        json={
            "content": "Ladies only trip!",
            "message_type": "trip_invite",
            "trip_id": TRIP_ID,
            "group_preference": "ladies_only",
        },
    )
    assert resp.status_code == 201, resp.text
    snapshot = json.loads(resp.json()["content"])
    assert snapshot["group_preference"] == "ladies_only"
    # The preference is persisted on the trip itself.
    assert store["trips"][0]["group_preference"] == "ladies_only"


@pytest.mark.asyncio
async def test_post_trip_invite_defaults_group_preference_to_both(
    client: AsyncClient, api_overrides
):
    _, store, _ = api_overrides
    resp = await client.post(
        "/api/v1/community/messages",
        json={
            "content": "Everyone welcome!",
            "message_type": "trip_invite",
            "trip_id": TRIP_ID,
        },
    )
    assert resp.status_code == 201, resp.text
    snapshot = json.loads(resp.json()["content"])
    assert snapshot["group_preference"] == "both"
    assert store["trips"][0]["group_preference"] == "both"


@pytest.mark.asyncio
async def test_post_trip_invite_rejects_invalid_group_preference(
    client: AsyncClient, api_overrides
):
    resp = await client.post(
        "/api/v1/community/messages",
        json={
            "content": "bad pref",
            "message_type": "trip_invite",
            "trip_id": TRIP_ID,
            "group_preference": "mixed_only",
        },
    )
    assert resp.status_code == 422, resp.text
