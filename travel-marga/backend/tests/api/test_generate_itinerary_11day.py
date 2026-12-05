"""End-to-end route test: 11-day AI itinerary generation and persistence."""

from __future__ import annotations

import json
import re
from datetime import date, datetime
from types import SimpleNamespace

import pytest

import app.api.v1.itinerary as itinerary_module
import app.api.v1.trips as trips_module
from app.api.deps import get_current_user, get_supabase_service_client_dep
from app.core.database import get_db
from app.main import app
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.trips import Trip

USER = {"id": "11111111-1111-1111-1111-111111111111", "email": "alice@example.com"}
TRIP = {
    "id": "22222222-2222-2222-2222-222222222222",
    "owner_id": USER["id"],
    "deleted_at": None,
    "title": "Long Trip",
    "destination": "Lisbon",
    "start_date": "2026-09-01",
    "end_date": "2026-09-11",
    "travelers": 2,
    "budget_minor": 100000,
    "currency": "USD",
    "preferences": {"trip_style": ["comfortable"]},
}

# Exact columns from supabase/schema.sql for the three persisted tables.
VERSION_KEYS = {
    "id", "trip_id", "version_number", "source", "is_current",
    "generation_meta", "created_at", "updated_at",
}
DAY_KEYS = {
    "id", "itinerary_version_id", "date", "day_index", "theme", "version",
    "created_at", "updated_at",
}
ACTIVITY_KEYS = {
    "id", "day_id", "position", "name", "category", "start_time",
    "duration_min", "estimated_cost_minor", "location_name", "lat", "lng",
    "location_unverified", "notes", "priority", "version", "created_at", "updated_at",
}


def _day(idx: int) -> dict:
    return {
        "day_index": idx,
        "theme": f"Day {idx}",
        "date": f"2026-09-{idx:02d}",
        "activities": [
            {
                "name": f"A{idx}-{j}",
                "category": "sightseeing",
                "start_time": f"{9 + j:02d}:00",
                "duration_min": 60,
                "estimated_cost_minor": 1000,
                "location_name": "Lisbon",
                "notes": "Short note.",
            }
            for j in range(3)
        ],
    }


class _RecordingProvider:
    """Returns only the days requested in the prompt, simulating chunking."""

    def __init__(self) -> None:
        self.calls: list[str] = []

    async def generate(self, system_prompt: str, user_prompt: str) -> dict:
        self.calls.append(user_prompt)
        match = re.search(r"days ([\d, ]+)", user_prompt)
        assert match, user_prompt
        indices = [int(x) for x in match.group(1).split(",")]
        return {"destination": "Lisbon", "days": [_day(i) for i in indices]}


class _FakeSupabase:
    def __init__(self) -> None:
        self.store: dict[str, list] = {}
        self.insert_calls: list[tuple[str, dict | list]] = []
        self.fail_sources: set[str] = set()
        self.raise_sources: set[str] = set()
        self.fail_tables: set[str] = set()
        self.raise_tables: set[str] = set()

    def from_(self, table: str) -> "_FakeQuery":
        return _FakeQuery(table, self)


class _FakeQuery:
    def __init__(self, table: str, owner: _FakeSupabase) -> None:
        self.table = table
        self.owner = owner
        self.action: str | None = None
        self.payload: dict | list | None = None

    def select(self, *args, **kwargs):
        return self

    def eq(self, *args, **kwargs):
        return self

    def is_(self, *args, **kwargs):
        return self

    def maybe_single(self):
        return self

    def single(self):
        return self

    def order(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    def insert(self, payload: dict | list):
        self.action = "insert"
        self.payload = payload
        self.owner.insert_calls.append((self.table, payload))
        rows = payload if isinstance(payload, list) else [payload]
        # Every row in a bulk insert must have the same keys.
        assert all(set(row) == set(rows[0]) for row in rows)
        self.owner.store.setdefault(self.table, []).extend(rows)
        return self

    def update(self, payload: dict):
        self.action = "update"
        return self

    def execute(self):
        if self.table == "trips":
            return SimpleNamespace(data=TRIP, error=None)
        if self.action == "insert" and self.table in self.owner.raise_tables:
            raise RuntimeError(
                "APIError: {'message': 'Bad Request', 'code': '400', 'cloudflare': 'error'}"
            )
        if self.action == "insert" and self.table in self.owner.fail_tables:
            return SimpleNamespace(
                data=None,
                error=SimpleNamespace(message="Bad Request", code="400"),
            )
        if self.table == "itinerary_versions" and self.action == "insert":
            source = self.payload.get("source") if isinstance(self.payload, dict) else None
            if source in self.owner.raise_sources:
                raise RuntimeError(
                    "APIError: {'message': 'Bad Request', 'code': '400', "
                    "'details': 'new row violates check constraint "
                    "itinerary_versions_source_check', 'cloudflare': 'error'}"
                )
            if source in self.owner.fail_sources:
                return SimpleNamespace(
                    data=None,
                    error=SimpleNamespace(
                        message="Bad Request",
                        code="400",
                    ),
                )
            return SimpleNamespace(data={"id": "33333333-3333-3333-3333-333333333333"}, error=None)
        return SimpleNamespace(data=[], error=None)


async def _seed_db_from_fake_store(session, fake_supabase, version_id: str):
    """Mirror Supabase-persisted rows into the SQLAlchemy read database.

    ``generate_itinerary`` writes through the Supabase REST client while
    ``GET /itinerary`` reads through SQLAlchemy. Seeding from the *same* rows
    the generator wrote exercises the real serialization path, including the
    lowercase ``source='ai'`` value that used to raise ``LookupError``.
    """
    session.add(
        Trip(
            id=TRIP["id"],
            owner_id=TRIP["owner_id"],
            title=TRIP["title"],
            destination=TRIP["destination"],
            start_date=date.fromisoformat(TRIP["start_date"]),
            end_date=date.fromisoformat(TRIP["end_date"]),
            travelers=TRIP["travelers"],
            budget_minor=TRIP["budget_minor"],
            currency=TRIP["currency"],
            preferences=TRIP["preferences"],
            tags=[],
        )
    )
    await session.flush()
    for row in fake_supabase.store.get("itinerary_versions", []):
        session.add(
            ItineraryVersion(
                id=version_id,  # value returned to the caller after insert
                trip_id=row["trip_id"],
                version_number=row["version_number"],
                source=row["source"],
                is_current=row["is_current"],
                generation_meta=row["generation_meta"],
                created_at=datetime.fromisoformat(row["created_at"]),
            )
        )
    # Flush parents explicitly: there are no ORM relationships here, only
    # foreign-key columns, so insert order must be deterministic.
    await session.flush()
    for row in fake_supabase.store.get("days", []):
        session.add(
            Day(
                id=row["id"],
                itinerary_version_id=row["itinerary_version_id"],
                date=date.fromisoformat(row["date"]),
                day_index=row["day_index"],
                theme=row["theme"],
                version=row["version"],
                created_at=datetime.fromisoformat(row["created_at"]),
                updated_at=datetime.fromisoformat(row["updated_at"]),
            )
        )
    await session.flush()
    for row in fake_supabase.store.get("activities", []):
        session.add(
            Activity(
                id=row["id"],
                day_id=row["day_id"],
                position=row["position"],
                name=row["name"],
                category=row["category"],
                start_time=row["start_time"],
                duration_min=row["duration_min"],
                estimated_cost_minor=row["estimated_cost_minor"],
                location_name=row["location_name"],
                lat=row["lat"],
                lng=row["lng"],
                location_unverified=row["location_unverified"],
                notes=row["notes"],
                version=row["version"],
                created_at=datetime.fromisoformat(row["created_at"]),
                updated_at=datetime.fromisoformat(row["updated_at"]),
            )
        )
    await session.commit()


@pytest.fixture
def api_overrides(session):
    async def fake_user() -> dict:
        return USER

    fake_supabase = _FakeSupabase()

    def fake_supabase_dep() -> _FakeSupabase:
        return fake_supabase

    async def fake_db():
        yield session

    app.dependency_overrides[get_current_user] = fake_user
    app.dependency_overrides[get_supabase_service_client_dep] = fake_supabase_dep
    app.dependency_overrides[get_db] = fake_db
    try:
        yield fake_supabase
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_generate_itinerary_11_days_end_to_end(
    client, api_overrides, session, monkeypatch
):
    provider = _RecordingProvider()
    monkeypatch.setattr(trips_module, "get_llm_provider", lambda api_key: provider)

    # Keep the geocoding enrichment deterministic (no live Nominatim calls).
    async def no_geo_enrichment(days, destination):
        return None

    monkeypatch.setattr(trips_module, "enrich_activity_locations", no_geo_enrichment)

    res = await client.post(
        "/api/v1/trips/22222222-2222-2222-2222-222222222222/generate-itinerary",
        json={},
        headers={"Authorization": "Bearer test", "X-Groq-Api-Key": "test-key"},
    )
    assert res.status_code == 200, res.text
    assert res.json()["version_id"] == "33333333-3333-3333-3333-333333333333"
    assert len(provider.calls) == 3, provider.calls

    stored_days = api_overrides.store["days"]
    assert len(stored_days) == 11
    assert sorted(d["day_index"] for d in stored_days) == list(range(1, 12))
    assert len(api_overrides.store["activities"]) == 33
    assert len(api_overrides.store["itinerary_versions"]) == 1

    version_rows = [
        payload
        for table, payload in api_overrides.insert_calls
        if table == "itinerary_versions"
    ]
    assert len(version_rows) == 1
    version_row = version_rows[0]
    assert set(version_row) == VERSION_KEYS
    # itinerary_versions_source_check only allows lowercase 'ai'/'manual'.
    assert version_row["source"] == "ai"
    assert version_row["id"] and version_row["created_at"] and version_row["updated_at"]
    assert json.loads(json.dumps(version_row["generation_meta"]))
    assert isinstance(version_row["version_number"], int)
    assert isinstance(version_row["is_current"], bool)

    day_inserts = [p for t, p in api_overrides.insert_calls if t == "days"]
    activity_inserts = [p for t, p in api_overrides.insert_calls if t == "activities"]
    # Chunked bulk inserts: 11 days in one batch, 33 activities in 20 + 13.
    assert [len(chunk) for chunk in day_inserts] == [11]
    assert [len(chunk) for chunk in activity_inserts] == [20, 13]
    assert all(len(chunk) <= trips_module.SUPABASE_INSERT_CHUNK_SIZE
               for chunk in day_inserts + activity_inserts)

    for day in stored_days:
        assert set(day) == DAY_KEYS
        assert isinstance(day["day_index"], int)
        assert isinstance(day["version"], int)
        date.fromisoformat(day["date"])
    for act in api_overrides.store["activities"]:
        assert set(act) == ACTIVITY_KEYS
        assert isinstance(act["position"], int)
        assert isinstance(act["duration_min"], int)
        assert isinstance(act["estimated_cost_minor"], int)
        assert isinstance(act["location_unverified"], bool)
        assert act["lat"] is None or isinstance(act["lat"], float)
        assert act["lng"] is None or isinstance(act["lng"], float)
        assert act["start_time"].count(":") == 1  # TEXT column, no end_time

    # Immediately load the saved itinerary back through the real GET route.
    # This is where lowercase source='ai' previously raised LookupError (500).
    await _seed_db_from_fake_store(session, api_overrides, res.json()["version_id"])
    loaded = await client.get(
        "/api/v1/trips/22222222-2222-2222-2222-222222222222/itinerary",
        headers={"Authorization": "Bearer test"},
    )
    assert loaded.status_code == 200, loaded.text
    body = loaded.json()
    current = body["current_version"]
    assert current["source"] == "ai"
    assert current["version_number"] == 1
    assert len(body["versions"]) == 1
    assert [d["day_index"] for d in current["days"]] == list(range(1, 12))
    assert sum(len(d["activities"]) for d in current["days"]) == 33

    serialized = [a for d in current["days"] for a in d["activities"]]
    assert {a["name"] for a in serialized} >= {"A1-0", "A11-2"}
    assert all(isinstance(a["position"], int) for a in serialized)
    assert all(a["start_time"].count(":") == 1 for a in serialized)
    assert all(isinstance(a["estimated_cost_minor"], int) for a in serialized)
    assert all(isinstance(a["created_at"], str) for a in serialized)


@pytest.mark.asyncio
async def test_generate_itinerary_respects_max_places_per_day(
    client, api_overrides, monkeypatch
):
    """A requested pace of 2 caps every generated day at two activities."""
    provider = _RecordingProvider()
    monkeypatch.setattr(trips_module, "get_llm_provider", lambda api_key: provider)

    async def no_geo_enrichment(days, destination):
        return None

    monkeypatch.setattr(trips_module, "enrich_activity_locations", no_geo_enrichment)

    res = await client.post(
        "/api/v1/trips/22222222-2222-2222-2222-222222222222/generate-itinerary",
        json={"max_places_per_day": 2},
        headers={"Authorization": "Bearer test", "X-Groq-Api-Key": "test-key"},
    )
    assert res.status_code == 200, res.text

    days = api_overrides.store["days"]
    activities = api_overrides.store["activities"]
    assert len(days) == 11
    assert len(activities) == 22
    per_day: dict[str, int] = {}
    for activity in activities:
        per_day[activity["day_id"]] = per_day.get(activity["day_id"], 0) + 1
    assert set(per_day.values()) == {2}
    version = api_overrides.store["itinerary_versions"][0]
    assert version["generation_meta"]["max_places_per_day"] == 2


@pytest.mark.asyncio
async def test_get_itinerary_unexpected_error_has_exact_exception(
    client, api_overrides, monkeypatch
):
    """Unexpected failures must return '<Type>: <message>', not a generic 500."""

    async def boom(self, trip_id: str):
        raise RuntimeError("read path exploded")

    monkeypatch.setattr(itinerary_module.ItineraryService, "get_current", boom)

    res = await client.get(
        "/api/v1/trips/22222222-2222-2222-2222-222222222222/itinerary",
        headers={"Authorization": "Bearer test"},
    )
    assert res.status_code == 500
    assert res.json()["detail"] == "RuntimeError: read path exploded"


@pytest.mark.asyncio
async def test_source_check_constraint_falls_back_to_alembic_casing(
    client, api_overrides, monkeypatch
):
    api_overrides.fail_sources.add("ai")
    monkeypatch.setattr(
        trips_module,
        "get_llm_provider",
        lambda api_key: _RecordingProvider(),
    )

    res = await client.post(
        "/api/v1/trips/22222222-2222-2222-2222-222222222222/generate-itinerary",
        json={},
        headers={"Authorization": "Bearer test", "X-Groq-Api-Key": "test-key"},
    )
    assert res.status_code == 200, res.text
    version_rows = [
        payload
        for table, payload in api_overrides.insert_calls
        if table == "itinerary_versions"
    ]
    assert [row["source"] for row in version_rows] == ["ai", "AI"]


@pytest.mark.asyncio
async def test_source_api_error_falls_back_to_alembic_casing(
    client, api_overrides, monkeypatch
):
    """A raised supabase-py APIError (not result.error) must also fall back."""
    api_overrides.raise_sources.add("ai")
    monkeypatch.setattr(
        trips_module,
        "get_llm_provider",
        lambda api_key: _RecordingProvider(),
    )

    res = await client.post(
        "/api/v1/trips/22222222-2222-2222-2222-222222222222/generate-itinerary",
        json={},
        headers={"Authorization": "Bearer test", "X-Groq-Api-Key": "test-key"},
    )
    assert res.status_code == 200, res.text
    version_rows = [
        payload
        for table, payload in api_overrides.insert_calls
        if table == "itinerary_versions"
    ]
    assert [row["source"] for row in version_rows] == ["ai", "AI"]


@pytest.mark.asyncio
async def test_failed_activity_insert_logs_exact_step(
    client, api_overrides, monkeypatch
):
    api_overrides.fail_tables.add("activities")
    logged: list[str] = []
    monkeypatch.setattr(
        trips_module.logger,
        "error",
        lambda msg, *args: logged.append(msg % args if args else msg),
    )
    monkeypatch.setattr(
        trips_module,
        "get_llm_provider",
        lambda api_key: _RecordingProvider(),
    )

    res = await client.post(
        "/api/v1/trips/22222222-2222-2222-2222-222222222222/generate-itinerary",
        json={},
        headers={"Authorization": "Bearer test", "X-Groq-Api-Key": "test-key"},
    )
    assert res.status_code == 502
    assert "insert activities chunk 1" in res.json()["detail"]
    assert any("insert activities chunk 1" in message for message in logged), logged


@pytest.mark.asyncio
async def test_raised_supabase_api_error_is_labelled_with_step(
    client, api_overrides, monkeypatch
):
    """Simulates the Cloudflare-wrapped 400 APIError raised by supabase-py."""
    api_overrides.raise_tables.add("activities")
    monkeypatch.setattr(
        trips_module,
        "get_llm_provider",
        lambda api_key: _RecordingProvider(),
    )

    res = await client.post(
        "/api/v1/trips/22222222-2222-2222-2222-222222222222/generate-itinerary",
        json={},
        headers={"Authorization": "Bearer test", "X-Groq-Api-Key": "test-key"},
    )
    assert res.status_code == 502
    detail = res.json()["detail"]
    assert "insert activities chunk 1" in detail and "Bad Request" in detail


@pytest.mark.asyncio
async def test_unexpected_error_prints_traceback_and_returns_clean_json(
    client, api_overrides, monkeypatch
):
    printed: list[bool] = []
    monkeypatch.setattr(
        trips_module.traceback, "print_exc", lambda *a, **kw: printed.append(True)
    )

    async def boom(system_prompt: str, user_prompt: str) -> dict:
        raise RuntimeError("database insert exploded")

    monkeypatch.setattr(
        trips_module, "get_llm_provider", lambda api_key: SimpleNamespace(generate=boom)
    )

    res = await client.post(
        "/api/v1/trips/22222222-2222-2222-2222-222222222222/generate-itinerary",
        json={},
        headers={"Authorization": "Bearer test", "X-Groq-Api-Key": "test-key"},
    )
    assert res.status_code == 500
    detail = res.json()["detail"]
    assert "RuntimeError" in detail and "database insert exploded" in detail
    assert printed, "traceback.print_exc() must run for unexpected exceptions"


@pytest.mark.asyncio
async def test_expected_http_error_is_not_reported_as_unexpected(
    client, api_overrides, monkeypatch
):
    printed: list[bool] = []
    monkeypatch.setattr(
        trips_module.traceback, "print_exc", lambda *a, **kw: printed.append(True)
    )
    monkeypatch.setattr(trips_module, "_resolve_llm_api_key", lambda request: None)
    called: list[bool] = []

    class _ShouldNotBeCalled:
        async def generate(self, system_prompt: str, user_prompt: str) -> dict:
            called.append(True)
            return {"destination": "Lisbon", "days": []}

    monkeypatch.setattr(
        trips_module, "get_llm_provider", lambda api_key: _ShouldNotBeCalled()
    )

    res = await client.post(
        "/api/v1/trips/22222222-2222-2222-2222-222222222222/generate-itinerary",
        json={},
        headers={"Authorization": "Bearer test"},
    )
    assert res.status_code == 400
    assert "Groq API key is missing" in res.json()["detail"]
    assert not printed
    assert not called
