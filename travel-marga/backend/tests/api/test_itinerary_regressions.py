"""Regressions: empty itinerary GET, clear Groq errors, CORS on 4xx.

These tests override the auth/Supabase dependencies directly instead of using
the legacy ``authed_user`` fixture (that fixture still calls the removed
``/auth/register`` endpoint).
"""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from sqlalchemy.exc import OperationalError

import app.api.v1.itinerary as itinerary_module
import app.api.v1.trips as trips_module
from app.api.deps import get_current_user, get_supabase_service_client_dep
from app.api.v1.trips import _preferences_dict, _trip_styles
from app.core.database import get_db
from app.main import app

USER = {"id": "user-1", "email": "alice@example.com"}
TRIP = {
    "id": "trip-1",
    "owner_id": USER["id"],
    "deleted_at": None,
    "title": "Test Trip",
    "destination": "Lisbon",
    "start_date": "2026-09-01",
    "end_date": "2026-09-02",
    "travelers": 2,
    "budget_minor": 100000,
    "currency": "USD",
    "preferences": ["Adventurous"],
}


class _FakeQuery:
    """Minimal chainable stand-in for a Supabase query builder."""

    def __init__(self, table: str) -> None:
        self.table = table
        self.action: str | None = None
        self.payload: dict | None = None

    def select(self, *args: object, **kwargs: object) -> "_FakeQuery":
        return self

    def eq(self, *args: object, **kwargs: object) -> "_FakeQuery":
        return self

    def is_(self, *args: object, **kwargs: object) -> "_FakeQuery":
        return self

    def maybe_single(self) -> "_FakeQuery":
        return self

    def single(self) -> "_FakeQuery":
        return self

    def order(self, *args: object, **kwargs: object) -> "_FakeQuery":
        return self

    def limit(self, *args: object, **kwargs: object) -> "_FakeQuery":
        return self

    def insert(self, payload: dict) -> "_FakeQuery":
        self.action = "insert"
        self.payload = payload
        return self

    def update(self, payload: dict) -> "_FakeQuery":
        self.action = "update"
        self.payload = payload
        return self

    def execute(self) -> SimpleNamespace:
        if self.table == "trips":
            return SimpleNamespace(data=TRIP, error=None)
        if self.table == "itinerary_versions" and self.action == "insert":
            return SimpleNamespace(data={"id": "version-1"}, error=None)
        return SimpleNamespace(data=[], error=None)


class _FakeSupabase:
    def from_(self, table: str) -> _FakeQuery:
        return _FakeQuery(table)


@pytest.fixture
def api_overrides(session):
    """Use a fixed user, fake Supabase and the real (empty) SQLAlchemy DB."""

    async def fake_user() -> dict:
        return USER

    def fake_supabase() -> _FakeSupabase:
        return _FakeSupabase()

    async def fake_db():
        yield session

    app.dependency_overrides[get_current_user] = fake_user
    app.dependency_overrides[get_supabase_service_client_dep] = fake_supabase
    app.dependency_overrides[get_db] = fake_db
    try:
        yield
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_get_itinerary_without_generation_returns_empty_200(client, api_overrides):
    res = await client.get(
        "/api/v1/trips/trip-1/itinerary",
        headers={"Authorization": "Bearer test"},
    )
    assert res.status_code == 200, res.text
    assert res.json() == {"current_version": None, "versions": []}


@pytest.mark.asyncio
async def test_get_itinerary_maybe_single_zero_rows_is_404_not_500(
    client, api_overrides, monkeypatch
):
    """supabase-py returns None (not an APIResponse) for maybe_single with 0 rows.

    The RBAC dependency must treat that as "trip not found" rather than
    dereferencing ``None.data`` and producing a 500.
    """
    original_execute = _FakeQuery.execute

    def maybe_single_returning_none(self):
        self._none_for_maybe_single = True
        return self

    def execute_returning_none(self):
        if getattr(self, "_none_for_maybe_single", False):
            return None
        return original_execute(self)

    monkeypatch.setattr(_FakeQuery, "maybe_single", maybe_single_returning_none)
    monkeypatch.setattr(_FakeQuery, "execute", execute_returning_none)

    res = await client.get(
        "/api/v1/trips/trip-1/itinerary",
        headers={"Authorization": "Bearer test"},
    )
    assert res.status_code == 404, res.text
    assert res.json()["detail"] == "Trip not found"


@pytest.mark.asyncio
async def test_post_itinerary_without_groq_key_returns_clear_400(client, api_overrides, monkeypatch):
    monkeypatch.setattr(trips_module.settings, "groq_api_key", "")
    monkeypatch.setattr(trips_module.settings, "llm_api_key", "")
    res = await client.post(
        "/api/v1/trips/trip-1/itinerary",
        json={"trip_style": ["Adventurous", "Budget Backpacker"]},
        headers={
            "Authorization": "Bearer test",
            "Origin": "http://localhost:3000",
        },
    )
    assert res.status_code == 400, res.text
    assert "Groq API key" in res.json()["detail"]
    assert res.headers["access-control-allow-origin"] == "http://localhost:3000"


@pytest.mark.asyncio
async def test_http_error_response_carries_cors_headers(client):
    res = await client.get(
        "/api/v1/does-not-exist",
        headers={"Origin": "http://localhost:3000"},
    )
    assert res.status_code == 404
    assert res.headers["access-control-allow-origin"] == "http://localhost:3000"


class _ReadFallbackQuery:
    """Supabase query builder that actually filters an in-memory store."""

    def __init__(self, table: str, store: dict[str, list]) -> None:
        self.table = table
        self.store = store
        self.eq_filters: dict[str, object] = {}
        self.in_filters: dict[str, list] = {}

    def select(self, *args, **kwargs):
        return self

    def eq(self, key: str, value):
        self.eq_filters[key] = value
        return self

    def in_(self, key: str, values):
        self.in_filters[key] = values
        return self

    def order(self, *args, **kwargs):
        return self

    def maybe_single(self):
        self.single_row = True
        return self

    def execute(self):
        rows = [dict(row) for row in self.store.get(self.table, [])]
        for key, value in self.eq_filters.items():
            rows = [row for row in rows if row.get(key) == value]
        for key, values in self.in_filters.items():
            rows = [row for row in rows if row.get(key) in values]
        if getattr(self, "single_row", False):
            return SimpleNamespace(data=rows[0] if rows else None, error=None)
        return SimpleNamespace(data=rows, error=None)


class _ReadFallbackSupabase:
    def __init__(self, store: dict[str, list]) -> None:
        self.store = store

    def from_(self, table: str) -> _ReadFallbackQuery:
        return _ReadFallbackQuery(table, self.store)


@pytest.mark.asyncio
async def test_get_itinerary_falls_back_to_supabase_when_direct_pg_is_down(
    client, api_overrides, monkeypatch
):
    """A blocked Postgres port must not produce a 500 on GET /itinerary."""
    now = "2026-09-01T00:00:00+00:00"
    store = {
        "trips": [TRIP],
        "itinerary_versions": [
            {
                "id": "version-1",
                "trip_id": "trip-1",
                "version_number": 1,
                "source": "ai",  # lowercase — the value that used to crash reads
                "is_current": True,
                "generation_meta": {},
                "created_at": now,
            }
        ],
        "days": [
            {
                "id": "day-1",
                "itinerary_version_id": "version-1",
                "date": "2026-09-01",
                "day_index": 1,
                "theme": "Day 1",
                "version": 1,
                "created_at": now,
                "updated_at": now,
            },
            {
                "id": "day-2",
                "itinerary_version_id": "version-1",
                "date": "2026-09-02",
                "day_index": 2,
                "theme": "Day 2",
                "version": 1,
                "created_at": now,
                "updated_at": now,
            },
        ],
        "activities": [
            {
                "id": f"act-{i}",
                "day_id": "day-1" if i < 2 else "day-2",
                "position": 1000 * (i + 1),
                "name": f"Activity {i}",
                "category": "sightseeing",
                "start_time": "09:00",
                "duration_min": 60,
                "estimated_cost_minor": 1000,
                "location_name": "Lisbon",
                "lat": None,
                "lng": None,
                "location_unverified": False,
                "notes": "",
                "version": 1,
                "created_at": now,
                "updated_at": now,
            }
            for i in range(3)
        ],
    }
    app.dependency_overrides[get_supabase_service_client_dep] = (
        lambda: _ReadFallbackSupabase(store)
    )

    async def unreachable(self, trip_id: str):
        raise OperationalError("SELECT ...", {}, OSError("connection refused"))

    monkeypatch.setattr(itinerary_module.ItineraryService, "get_current", unreachable)

    res = await client.get(
        "/api/v1/trips/trip-1/itinerary",
        headers={"Authorization": "Bearer test"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    current = body["current_version"]
    assert current["source"] == "ai"
    assert [d["day_index"] for d in current["days"]] == [1, 2]
    assert [len(d["activities"]) for d in current["days"]] == [2, 1]
    assert [a["name"] for a in current["days"][0]["activities"]] == [
        "Activity 0",
        "Activity 1",
    ]
    assert all(isinstance(a["position"], int) for a in current["days"][0]["activities"])


def test_preferences_accept_dict_list_and_string():
    assert _trip_styles({"trip_style": ["Adventurous", "Budget Backpacker"]}) == [
        "Adventurous",
        "Budget Backpacker",
    ]
    assert _trip_styles(["Adventurous", "Budget Backpacker"]) == [
        "Adventurous",
        "Budget Backpacker",
    ]
    assert _trip_styles("Adventurous") == ["Adventurous"]
    assert _preferences_dict("Budget Backpacker") == {
        "trip_style": ["Budget Backpacker"]
    }
