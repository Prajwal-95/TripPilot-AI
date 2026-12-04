"""API tests for /api/v1/trips/{id}/apply, /applications and /applications/{id}."""

from __future__ import annotations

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
                "end_date": "2026-07-10",
                "travelers": 2,
                "budget_minor": 500000,
                "currency": "USD",
                "deleted_at": None,
            }
        ],
        "profiles": [
            {"id": HOST["id"], "display_name": "Host User", "email": HOST["email"]},
            {"id": GUEST["id"], "display_name": "Guest User", "email": GUEST["email"]},
        ],
        "trip_applications": [],
        "trip_members": [],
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
# Tests: POST /api/v1/trips/{id}/apply
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_apply_to_trip_requires_auth(client: AsyncClient):
    resp = await client.post(
        f"/api/v1/trips/{TRIP_ID}/apply",
        json={"intro_message": "I would love to join"},
    )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_apply_success(client: AsyncClient, api_overrides):
    _, store, current_user = api_overrides
    current_user["user"] = GUEST  # guest applies to the host's trip
    resp = await client.post(
        f"/api/v1/trips/{TRIP_ID}/apply",
        json={"intro_message": "I would love to join your trip"},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["trip_id"] == TRIP_ID
    assert data["applicant_id"] == GUEST["id"]
    assert data["applicant_name"] == "Guest User"
    assert data["intro_message"] == "I would love to join your trip"
    assert data["status"] == "pending"
    assert len(store["trip_applications"]) == 1


@pytest.mark.asyncio
async def test_apply_to_own_trip_rejected(client: AsyncClient, api_overrides):
    # host applies to their own trip
    resp = await client.post(
        f"/api/v1/trips/{TRIP_ID}/apply",
        json={"intro_message": "hello"},
    )
    assert resp.status_code == 400, resp.text
    assert "cannot apply to your own trip" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_apply_duplicate_rejected(client: AsyncClient, api_overrides):
    _, _, current_user = api_overrides
    current_user["user"] = GUEST
    first = await client.post(
        f"/api/v1/trips/{TRIP_ID}/apply",
        json={"intro_message": "first"},
    )
    assert first.status_code == 201
    second = await client.post(
        f"/api/v1/trips/{TRIP_ID}/apply",
        json={"intro_message": "second"},
    )
    assert second.status_code == 400, second.text
    assert "already applied" in second.json()["detail"]


@pytest.mark.asyncio
async def test_apply_trip_not_found(client: AsyncClient, api_overrides):
    _, _, current_user = api_overrides
    current_user["user"] = GUEST
    resp = await client.post(
        "/api/v1/trips/00000000-0000-0000-0000-000000000000/apply",
        json={"intro_message": "hello"},
    )
    assert resp.status_code == 404, resp.text


# ---------------------------------------------------------------------------
# Tests: GET /api/v1/trips/{id}/applications (host only)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_list_applications_requires_host(client: AsyncClient, api_overrides):
    _, _, current_user = api_overrides
    current_user["user"] = GUEST  # not the host
    resp = await client.get(f"/api/v1/trips/{TRIP_ID}/applications")
    assert resp.status_code == 403, resp.text
    assert "Only the trip host" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_list_applications_empty_for_host(client: AsyncClient, api_overrides):
    resp = await client.get(f"/api/v1/trips/{TRIP_ID}/applications")
    assert resp.status_code == 200, resp.text
    assert resp.json() == []


@pytest.mark.asyncio
async def test_list_applications_returns_submitted(client: AsyncClient, api_overrides):
    _, store, current_user = api_overrides
    current_user["user"] = GUEST
    await client.post(
        f"/api/v1/trips/{TRIP_ID}/apply",
        json={"intro_message": "please let me in"},
    )
    current_user["user"] = HOST  # switch back to host to list
    resp = await client.get(f"/api/v1/trips/{TRIP_ID}/applications")
    assert resp.status_code == 200, resp.text
    apps = resp.json()
    assert len(apps) == 1
    assert apps[0]["applicant_id"] == GUEST["id"]
    assert apps[0]["status"] == "pending"


# ---------------------------------------------------------------------------
# Tests: PATCH /api/v1/trips/{id}/applications/{id} (accept/decline)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_act_on_application_requires_host(client: AsyncClient, api_overrides):
    _, _, current_user = api_overrides
    current_user["user"] = GUEST
    resp = await client.patch(
        f"/api/v1/trips/{TRIP_ID}/applications/app-1",
        json={"status": "accepted"},
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_accept_application_adds_member_and_returns_member_role(
    client: AsyncClient, api_overrides
):
    _, store, current_user = api_overrides
    current_user["user"] = GUEST
    created = await client.post(
        f"/api/v1/trips/{TRIP_ID}/apply",
        json={"intro_message": "please let me in"},
    )
    assert created.status_code == 201
    app_id = created.json()["id"]

    # Host accepts the application.
    current_user["user"] = HOST
    resp = await client.patch(
        f"/api/v1/trips/{TRIP_ID}/applications/{app_id}",
        json={"status": "accepted"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "accepted"

    # The applicant was added to trip_members with role "member".
    members = [m for m in store["trip_members"] if m["user_id"] == GUEST["id"]]
    assert len(members) == 1
    assert members[0]["role"] == "member"
    assert members[0]["trip_id"] == TRIP_ID

    # GET /trips/{id} now reports caller_role="member" for the accepted user.
    current_user["user"] = GUEST
    trip_resp = await client.get(f"/api/v1/trips/{TRIP_ID}")
    assert trip_resp.status_code == 200, trip_resp.text
    assert trip_resp.json()["caller_role"] == "member"


@pytest.mark.asyncio
async def test_decline_application(client: AsyncClient, api_overrides):
    _, store, current_user = api_overrides
    current_user["user"] = GUEST
    created = await client.post(
        f"/api/v1/trips/{TRIP_ID}/apply",
        json={"intro_message": "please let me in"},
    )
    app_id = created.json()["id"]

    current_user["user"] = HOST
    resp = await client.patch(
        f"/api/v1/trips/{TRIP_ID}/applications/{app_id}",
        json={"status": "declined"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "declined"
    # Declining must NOT add a trip_members row.
    assert store["trip_members"] == []


@pytest.mark.asyncio
async def test_accept_already_processed_application(client: AsyncClient, api_overrides):
    _, _, current_user = api_overrides
    current_user["user"] = GUEST
    created = await client.post(
        f"/api/v1/trips/{TRIP_ID}/apply",
        json={"intro_message": "please let me in"},
    )
    app_id = created.json()["id"]

    current_user["user"] = HOST
    first = await client.patch(
        f"/api/v1/trips/{TRIP_ID}/applications/{app_id}",
        json={"status": "accepted"},
    )
    assert first.status_code == 200
    second = await client.patch(
        f"/api/v1/trips/{TRIP_ID}/applications/{app_id}",
        json={"status": "accepted"},
    )
    assert second.status_code == 400, second.text
    assert "already accepted" in second.json()["detail"]
