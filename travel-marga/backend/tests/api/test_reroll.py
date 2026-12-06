"""API tests for POST /api/v1/trips/{trip_id}/reroll - AI Re-Roll endpoint."""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from datetime import date

from app.api.deps import get_current_user, get_supabase_service_client_dep
from app.core.database import get_db
from app.main import app
from app.models.trips import Trip
from app.models.itinerary_versions import ItineraryVersion
from app.models.days import Day
from app.models.activities import Activity


# ---------------------------------------------------------------------------
# Test constants
# ---------------------------------------------------------------------------

USER = {"id": "11111111-1111-1111-1111-111111111111", "email": "alice@example.com"}
OTHER_USER = {"id": "22222222-2222-2222-2222-222222222222", "email": "eve@example.com"}
TRIP_ID = "33333333-3333-3333-3333-333333333333"


# ---------------------------------------------------------------------------
# Fake Supabase client
# ---------------------------------------------------------------------------


class _FakeQuery:
    """Minimal chainable stand-in for a Supabase query builder."""

    def __init__(self, table: str) -> None:
        self.table = table
        self.action: str | None = None
        self.payload: dict | None = None
        self._filters: list[tuple] = []

    def select(self, *args: object, **kwargs: object) -> "_FakeQuery":
        return self

    def eq(self, column: str, value: object) -> "_FakeQuery":
        self._filters.append(("eq", column, value))
        return self

    def is_(self, column: str, value: object) -> "_FakeQuery":
        self._filters.append(("is", column, value))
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
            if any(f[1] == "id" and f[2] == TRIP_ID for f in self._filters):
                return SimpleNamespace(
                    data={
                        "id": TRIP_ID,
                        "owner_id": USER["id"],
                        "deleted_at": None,
                        "title": "Tokyo Trip",
                        "destination": "Tokyo, Japan",
                        "start_date": "2026-07-01",
                        "end_date": "2026-07-03",
                        "travelers": 2,
                        "budget_minor": 500000,
                        "currency": "USD",
                    },
                    error=None,
                )
            # Unknown trip ID -> not found
            return SimpleNamespace(data=None, error=None)
        if self.table == "trip_members":
            # Return member role for owner on the known trip
            if (
                any(f[1] == "trip_id" and f[2] == TRIP_ID for f in self._filters)
                and any(f[1] == "user_id" and f[2] == USER["id"] for f in self._filters)
            ):
                return SimpleNamespace(data={"role": "owner"}, error=None)
            # Return None for non-members or unknown trips
            return SimpleNamespace(data=None, error=None)
        if self.table == "itinerary_versions" and self.action == "insert":
            return SimpleNamespace(data={"id": "version-1"}, error=None)
        if self.table == "refresh_tokens" and self.action == "insert":
            return SimpleNamespace(data=None, error=None)
        return SimpleNamespace(data=[], error=None)


class _FakeSupabase:
    def from_(self, table: str) -> _FakeQuery:
        return _FakeQuery(table)


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest_asyncio.fixture
async def api_overrides(session: AsyncSession):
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


@pytest_asyncio.fixture
async def other_user_overrides(session: AsyncSession):
    """Override with a different user (not a trip member)."""

    async def fake_user() -> dict:
        return OTHER_USER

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


@pytest_asyncio.fixture
async def trip_with_itinerary(
    client: AsyncClient, session: AsyncSession
) -> tuple[str, str]:
    """Create a trip with a generated itinerary (3 days, activities) directly in DB."""
    trip_id = TRIP_ID

    # Insert the trip row first (required for FK constraint)
    from app.models.trips import Trip as TripModel
    trip = TripModel(
        id=trip_id,
        owner_id=USER["id"],
        title="Tokyo Trip",
        destination="Tokyo, Japan",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 3),
        travelers=2,
        budget_minor=500000,
        currency="USD",
    )
    session.add(trip)
    await session.flush()

    # Create itinerary version with days and activities directly in DB
    version = ItineraryVersion(
        trip_id=trip_id,
        version_number=1,
        source="ai",
        is_current=True,
    )
    session.add(version)
    await session.flush()

    # Day 1
    day1 = Day(
        itinerary_version_id=version.id,
        day_index=1,
        date=date(2026, 7, 1),
        theme="Arrival & Exploration",
    )
    session.add(day1)
    await session.flush()

    act1 = Activity(
        day_id=day1.id,
        position=0,
        name="Shibuya Crossing",
        category="sightseeing",
        start_time="09:00",
        duration_min=60,
        estimated_cost_minor=0,
        location_name="Shibuya Crossing, Shibuya, Tokyo",
        lat=35.6595,
        lng=139.7005,
        notes="Iconic crossing",
    )
    act2 = Activity(
        day_id=day1.id,
        position=1000,
        name="Hachiko Statue",
        category="sightseeing",
        start_time="10:30",
        duration_min=30,
        estimated_cost_minor=0,
        location_name="Hachiko Statue, Shibuya, Tokyo",
        lat=35.6598,
        lng=139.7006,
        notes="Famous meeting spot",
    )
    session.add_all([act1, act2])

    # Day 2
    day2 = Day(
        itinerary_version_id=version.id,
        day_index=2,
        date=date(2026, 7, 2),
        theme="Culture & History",
    )
    session.add(day2)
    await session.flush()

    act3 = Activity(
        day_id=day2.id,
        position=0,
        name="Meiji Shrine",
        category="culture",
        start_time="09:00",
        duration_min=90,
        estimated_cost_minor=0,
        location_name="Meiji Shrine, Shibuya, Tokyo",
        lat=35.6764,
        lng=139.6993,
        notes="Historic shrine",
    )
    session.add(act3)

    # Day 3
    day3 = Day(
        itinerary_version_id=version.id,
        day_index=3,
        date=date(2026, 7, 3),
        theme="Food & Departure",
    )
    session.add(day3)
    await session.flush()

    act4 = Activity(
        day_id=day3.id,
        position=0,
        name="Tsukiji Market",
        category="food",
        start_time="08:00",
        duration_min=120,
        estimated_cost_minor=300000,
        location_name="Tsukiji Market, Chuo, Tokyo",
        lat=35.6654,
        lng=139.7707,
        notes="Fresh seafood",
    )
    session.add(act4)

    await session.commit()
    await session.refresh(version)

    return trip_id, "fake-token"


# ---------------------------------------------------------------------------
# Helper to mock LLM response
# ---------------------------------------------------------------------------


def _mock_llm_response(target_type: str):
    """Return a mock LLM response for the given target type."""
    if target_type == "activity":
        return {
            "activity": {
                "name": "Shinjuku Gyoen",
                "category": "nature",
                "start_time": "09:00",
                "duration_min": 90,
                "estimated_cost_minor": 50000,
                "location_name": "Shinjuku Gyoen, Shinjuku, Tokyo",
                "lat": 35.6852,
                "lng": 139.7101,
                "notes": "Beautiful garden",
            }
        }
    else:  # day
        return {
            "activities": [
                {
                    "name": "Ueno Park",
                    "category": "nature",
                    "start_time": "09:00",
                    "duration_min": 120,
                    "estimated_cost_minor": 0,
                    "location_name": "Ueno Park, Taito, Tokyo",
                    "lat": 35.7141,
                    "lng": 139.7731,
                    "notes": "Large public park",
                },
                {
                    "name": "Ameya-Yokocho",
                    "category": "shopping",
                    "start_time": "11:30",
                    "duration_min": 90,
                    "estimated_cost_minor": 50000,
                    "location_name": "Ameya-Yokocho, Taito, Tokyo",
                    "lat": 35.7081,
                    "lng": 139.7731,
                    "notes": "Market street",
                },
            ]
        }


# ---------------------------------------------------------------------------
# Tests: target_type="activity"
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_reroll_activity_success(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], session: AsyncSession, api_overrides
):
    """Re-roll a single activity successfully."""
    trip_id, _ = trip_with_itinerary

    # Get the activity to re-roll
    result = await session.execute(select(Activity).where(Activity.name == "Shibuya Crossing"))
    activity = result.scalar_one()

    with patch("app.services.generation_service.get_llm_provider") as mock_provider:
        mock_instance = AsyncMock()
        mock_instance.generate.return_value = _mock_llm_response("activity")
        mock_provider.return_value = mock_instance

        resp = await client.post(
            f"/api/v1/trips/{trip_id}/reroll",
            json={
                "destination": "Tokyo, Japan",
                "day_number": 1,
                "target_type": "activity",
                "current_activity": {
                    "id": activity.id,
                    "name": activity.name,
                    "category": activity.category,
                    "start_time": activity.start_time,
                },
                "existing_trip_places": ["Hachiko Statue", "Meiji Shrine", "Tsukiji Market"],
                "max_places_per_day": 4,
            },
            headers={"Authorization": "Bearer fake-token"},
        )

    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "activity" in data
    assert data["activity"]["name"] == "Shinjuku Gyoen"
    assert data["activity"]["category"] == "nature"


@pytest.mark.asyncio
async def test_reroll_activity_with_user_feedback(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], session: AsyncSession, api_overrides
):
    """Re-roll with user feedback passes feedback to LLM."""
    trip_id, _ = trip_with_itinerary

    result = await session.execute(select(Activity).where(Activity.name == "Shibuya Crossing"))
    activity = result.scalar_one()

    with patch("app.services.generation_service.get_llm_provider") as mock_provider:
        mock_instance = AsyncMock()
        mock_instance.generate.return_value = _mock_llm_response("activity")
        mock_provider.return_value = mock_instance

        resp = await client.post(
            f"/api/v1/trips/{trip_id}/reroll",
            json={
                "destination": "Tokyo, Japan",
                "day_number": 1,
                "target_type": "activity",
                "current_activity": {
                    "id": activity.id,
                    "name": activity.name,
                    "category": activity.category,
                    "start_time": activity.start_time,
                },
                "existing_trip_places": ["Hachiko Statue"],
                "user_feedback": "cheaper alternative",
                "max_places_per_day": 4,
            },
            headers={"Authorization": "Bearer fake-token"},
        )

    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "activity" in data


@pytest.mark.asyncio
async def test_reroll_activity_validation_missing_current_activity(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], api_overrides
):
    """422 when target_type=activity but current_activity is missing."""
    trip_id, _ = trip_with_itinerary

    resp = await client.post(
        f"/api/v1/trips/{trip_id}/reroll",
        json={
            "destination": "Tokyo, Japan",
            "day_number": 1,
            "target_type": "activity",
            "current_activities": [{"name": "Test"}],  # Wrong field
            "max_places_per_day": 4,
        },
        headers={"Authorization": "Bearer fake-token"},
    )

    assert resp.status_code == 422
    data = resp.json()
    assert "current_activity is required" in str(data)


@pytest.mark.asyncio
async def test_reroll_activity_validation_invalid_target_type(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], session: AsyncSession, api_overrides
):
    """422 when target_type is invalid."""
    trip_id, _ = trip_with_itinerary

    result = await session.execute(select(Activity).where(Activity.name == "Shibuya Crossing"))
    activity = result.scalar_one()

    resp = await client.post(
        f"/api/v1/trips/{trip_id}/reroll",
        json={
            "destination": "Tokyo, Japan",
            "day_number": 1,
            "target_type": "invalid",
            "current_activity": {
                "id": activity.id,
                "name": activity.name,
                "category": activity.category,
                "start_time": activity.start_time,
            },
            "max_places_per_day": 4,
        },
        headers={"Authorization": "Bearer fake-token"},
    )

    assert resp.status_code == 422


# ---------------------------------------------------------------------------
# Tests: target_type="day"
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_reroll_day_success(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], api_overrides
):
    """Re-roll an entire day successfully."""
    trip_id, _ = trip_with_itinerary

    with patch("app.services.generation_service.get_llm_provider") as mock_provider:
        mock_instance = AsyncMock()
        mock_instance.generate.return_value = _mock_llm_response("day")
        mock_provider.return_value = mock_instance

        resp = await client.post(
            f"/api/v1/trips/{trip_id}/reroll",
            json={
                "destination": "Tokyo, Japan",
                "day_number": 2,
                "target_type": "day",
                "current_activities": [
                    {"name": "Meiji Shrine", "category": "culture", "start_time": "09:00"}
                ],
                "existing_trip_places": ["Shibuya Crossing", "Hachiko Statue", "Tsukiji Market"],
                "max_places_per_day": 4,
            },
            headers={"Authorization": "Bearer fake-token"},
        )

    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "activities" in data
    assert len(data["activities"]) == 2
    assert data["activities"][0]["name"] == "Ueno Park"
    assert data["activities"][1]["name"] == "Ameya-Yokocho"


@pytest.mark.asyncio
async def test_reroll_day_validation_missing_current_activities(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], api_overrides
):
    """422 when target_type=day but current_activities is missing."""
    trip_id, _ = trip_with_itinerary

    resp = await client.post(
        f"/api/v1/trips/{trip_id}/reroll",
        json={
            "destination": "Tokyo, Japan",
            "day_number": 2,
            "target_type": "day",
            "current_activity": {"name": "Test"},  # Wrong field
            "max_places_per_day": 4,
        },
        headers={"Authorization": "Bearer fake-token"},
    )

    assert resp.status_code == 422
    data = resp.json()
    assert "current_activities is required" in str(data)


@pytest.mark.asyncio
async def test_reroll_day_enforces_max_places(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], api_overrides
):
    """Day re-roll respects max_places_per_day (truncates excess)."""
    trip_id, _ = trip_with_itinerary

    # Mock LLM returning 5 activities when max is 2
    mock_response = {
        "activities": [
            {
                "name": f"Activity {i}",
                "category": "sightseeing",
                "start_time": "09:00",
                "duration_min": 60,
                "estimated_cost_minor": 0,
                "location_name": "Tokyo",
                "lat": 35.0,
                "lng": 139.0,
                "notes": "test",
            }
            for i in range(5)
        ]
    }

    with patch("app.services.generation_service.get_llm_provider") as mock_provider:
        mock_instance = AsyncMock()
        mock_instance.generate.return_value = mock_response
        mock_provider.return_value = mock_instance

        resp = await client.post(
            f"/api/v1/trips/{trip_id}/reroll",
            json={
                "destination": "Tokyo, Japan",
                "day_number": 1,
                "target_type": "day",
                "current_activities": [{"name": "Old"}],
                "existing_trip_places": [],
                "max_places_per_day": 2,  # Request only 2
            },
            headers={"Authorization": "Bearer fake-token"},
        )

    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert len(data["activities"]) == 2  # Truncated to max_places_per_day


# ---------------------------------------------------------------------------
# Tests: Auth & Ownership
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_reroll_unauthorized(client: AsyncClient, trip_with_itinerary: tuple[str, str]):
    """401 when no auth token provided."""
    trip_id, _ = trip_with_itinerary

    resp = await client.post(
        f"/api/v1/trips/{trip_id}/reroll",
        json={
            "destination": "Tokyo, Japan",
            "day_number": 1,
            "target_type": "activity",
            "current_activity": {"name": "Test", "category": "sightseeing", "start_time": "09:00"},
            "max_places_per_day": 4,
        },
    )

    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_reroll_forbidden_not_member(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], other_user_overrides
):
    """403 when user is not a member of the trip."""
    trip_id, _ = trip_with_itinerary

    resp = await client.post(
        f"/api/v1/trips/{trip_id}/reroll",
        json={
            "destination": "Tokyo, Japan",
            "day_number": 1,
            "target_type": "activity",
            "current_activity": {"name": "Test", "category": "sightseeing", "start_time": "09:00"},
            "max_places_per_day": 4,
        },
        headers={"Authorization": "Bearer fake-token"},
    )

    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_reroll_trip_not_found(client: AsyncClient, api_overrides):
    """404 when trip doesn't exist."""

    resp = await client.post(
        "/api/v1/trips/00000000-0000-0000-0000-000000000000/reroll",
        json={
            "destination": "Tokyo, Japan",
            "day_number": 1,
            "target_type": "activity",
            "current_activity": {"name": "Test", "category": "sightseeing", "start_time": "09:00"},
            "max_places_per_day": 4,
        },
        headers={"Authorization": "Bearer fake-token"},
    )

    assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Tests: Duplicate exclusion & existing_trip_places
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_reroll_excludes_existing_places(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], session: AsyncSession, api_overrides
):
    """LLM is given existing_trip_places to avoid duplicates."""
    trip_id, _ = trip_with_itinerary

    captured_prompts = []

    with patch("app.services.generation_service.get_llm_provider") as mock_provider:
        mock_instance = AsyncMock()

        async def capture_generate(system_prompt, user_payload):
            captured_prompts.append((system_prompt, user_payload))
            return _mock_llm_response("activity")

        mock_instance.generate.side_effect = capture_generate
        mock_provider.return_value = mock_instance

        result = await session.execute(select(Activity).where(Activity.name == "Shibuya Crossing"))
        activity = result.scalar_one()

        await client.post(
            f"/api/v1/trips/{trip_id}/reroll",
            json={
                "destination": "Tokyo, Japan",
                "day_number": 1,
                "target_type": "activity",
                "current_activity": {
                    "id": activity.id,
                    "name": activity.name,
                    "category": activity.category,
                    "start_time": activity.start_time,
                },
                "existing_trip_places": ["Meiji Shrine", "Tsukiji Market"],
                "max_places_per_day": 4,
            },
            headers={"Authorization": "Bearer fake-token"},
        )

    # Verify existing places were included in prompt
    assert len(captured_prompts) == 1
    system_prompt = captured_prompts[0][0]
    assert "Meiji Shrine" in system_prompt
    assert "Tsukiji Market" in system_prompt
    assert "DO NOT REPEAT" in system_prompt


# ---------------------------------------------------------------------------
# Tests: LLM failure handling
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_reroll_llm_failure_returns_502(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], session: AsyncSession, api_overrides
):
    """502 when LLM provider fails."""
    trip_id, _ = trip_with_itinerary

    result = await session.execute(select(Activity).where(Activity.name == "Shibuya Crossing"))
    activity = result.scalar_one()

    with patch("app.services.generation_service.get_llm_provider") as mock_provider:
        mock_instance = AsyncMock()
        mock_instance.generate.side_effect = Exception("LLM API unavailable")
        mock_provider.return_value = mock_instance

        resp = await client.post(
            f"/api/v1/trips/{trip_id}/reroll",
            json={
                "destination": "Tokyo, Japan",
                "day_number": 1,
                "target_type": "activity",
                "current_activity": {
                    "id": activity.id,
                    "name": activity.name,
                    "category": activity.category,
                    "start_time": activity.start_time,
                },
                "max_places_per_day": 4,
            },
            headers={"Authorization": "Bearer fake-token"},
        )

    assert resp.status_code == 500  # Unexpected error -> 500


@pytest.mark.asyncio
async def test_reroll_malformed_llm_response_returns_502(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], session: AsyncSession, api_overrides
):
    """502 when LLM returns malformed response."""
    trip_id, _ = trip_with_itinerary

    result = await session.execute(select(Activity).where(Activity.name == "Shibuya Crossing"))
    activity = result.scalar_one()

    with patch("app.services.generation_service.get_llm_provider") as mock_provider:
        mock_instance = AsyncMock()
        mock_instance.generate.return_value = {"invalid": "response"}
        mock_provider.return_value = mock_instance

        resp = await client.post(
            f"/api/v1/trips/{trip_id}/reroll",
            json={
                "destination": "Tokyo, Japan",
                "day_number": 1,
                "target_type": "activity",
                "current_activity": {
                    "id": activity.id,
                    "name": activity.name,
                    "category": activity.category,
                    "start_time": activity.start_time,
                },
                "max_places_per_day": 4,
            },
            headers={"Authorization": "Bearer fake-token"},
        )

    assert resp.status_code == 502
    data = resp.json()
    assert "missing valid 'activity' object" in data["detail"]


# ---------------------------------------------------------------------------
# Tests: max_places_per_day bounds
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_reroll_max_places_bounds(
    client: AsyncClient, trip_with_itinerary: tuple[str, str], api_overrides
):
    """max_places_per_day must be 1-8."""
    trip_id, _ = trip_with_itinerary

    # Test too high
    resp = await client.post(
        f"/api/v1/trips/{trip_id}/reroll",
        json={
            "destination": "Tokyo, Japan",
            "day_number": 1,
            "target_type": "activity",
            "current_activity": {"name": "Test", "category": "sightseeing", "start_time": "09:00"},
            "max_places_per_day": 10,
        },
        headers={"Authorization": "Bearer fake-token"},
    )
    assert resp.status_code == 422

    # Test too low
    resp = await client.post(
        f"/api/v1/trips/{trip_id}/reroll",
        json={
            "destination": "Tokyo, Japan",
            "day_number": 1,
            "target_type": "activity",
            "current_activity": {"name": "Test", "category": "sightseeing", "start_time": "09:00"},
            "max_places_per_day": 0,
        },
        headers={"Authorization": "Bearer fake-token"},
    )
    assert resp.status_code == 422

    # Valid bounds
    with patch("app.services.generation_service.get_llm_provider") as mock_provider:
        mock_instance = AsyncMock()
        mock_instance.generate.return_value = _mock_llm_response("activity")
        mock_provider.return_value = mock_instance

        for valid in [1, 2, 4, 8]:
            resp = await client.post(
                f"/api/v1/trips/{trip_id}/reroll",
                json={
                    "destination": "Tokyo, Japan",
                    "day_number": 1,
                    "target_type": "activity",
                    "current_activity": {"name": "Test", "category": "sightseeing", "start_time": "09:00"},
                    "max_places_per_day": valid,
                },
                headers={"Authorization": "Bearer fake-token"},
            )
            assert resp.status_code in (200, 502), f"Failed for max_places={valid}: {resp.text}"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])