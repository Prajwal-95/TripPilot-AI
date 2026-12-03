"""AI generation API tests: job lifecycle with mocked LLM provider."""

from __future__ import annotations

from datetime import date
import uuid

from unittest import mock

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.generation_jobs import GenerationJob, GenerationJobStatus
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


class _MockLLMProvider:
    async def generate(self, system_prompt: str, user_prompt: str):
        return {
            "destination": "Rome",
            "days": [
                {
                    "day_index": 1,
                    "theme": "Ancient Rome",
                    "activities": [
                        {
                            "name": "Colosseum",
                            "category": "sightseeing",
                            "start_time": "09:00",
                            "duration_min": 120,
                            "estimated_cost_minor": 1600,
                            "location_name": "Colosseum",
                            "notes": "Iconic amphitheater",
                        }
                    ],
                }
            ],
        }


@pytest.fixture
def mock_llm_provider():
    with mock.patch("app.services.generation_service.get_llm_provider", return_value=_MockLLMProvider()):
        yield


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    suffix = uuid.uuid4().hex[:8]
    for role_name, role in roles.items():
        u = User(email=f"{role_name}-{suffix}@generation.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Generation Trip",
        destination="Rome",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 5),
    )
    session.add(trip)
    await session.flush()

    for role_name, role in roles.items():
        session.add(TripMember(trip_id=trip.id, user_id=users[role_name].id, role=role))
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


@pytest.mark.asyncio
async def test_trigger_generation(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/generate",
        json={"prompt": "3-day Rome itinerary"},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 202, resp.text
    data = resp.json()
    assert data["id"]
    assert data["status"] == "succeeded"
    assert data["result_version_id"] is None


@pytest.mark.asyncio
async def test_trigger_generation_trip_not_found(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    resp = await client.post(
        "/api/v1/trips/00000000-0000-0000-0000-000000000000/generate",
        json={"prompt": "3-day Rome itinerary"},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_trigger_generation_forbidden_for_viewer(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/generate",
        json={"prompt": "3-day Rome itinerary"},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_get_generation_job(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/generate",
        json={"prompt": "3-day Rome itinerary"},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    job_id = create.json()["id"]

    resp = await client.get(f"/api/v1/generations/{job_id}")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["id"] == job_id
    assert data["status"] == "succeeded"


@pytest.mark.asyncio
async def test_get_generation_job_not_found(client: AsyncClient, session: AsyncSession):
    resp = await client.get("/api/v1/generations/00000000-0000-0000-0000-000000000000")
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_apply_generation(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/generate",
        json={"prompt": "3-day Rome itinerary"},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    job_id = create.json()["id"]

    resp = await client.post(f"/api/v1/generations/{job_id}/apply")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["version_id"]
    assert data["trip_id"] == s["trip_id"]


@pytest.mark.asyncio
async def test_apply_generation_not_succeeded(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    # Create a job directly in QUEUED status (not yet processed)
    job = GenerationJob(
        trip_id=s["trip_id"],
        requested_by=s["users"]["owner"].id,
        status=GenerationJobStatus.QUEUED,
        meta={"user_prompt": "test"},
    )
    session.add(job)
    await session.commit()

    resp = await client.post(f"/api/v1/generations/{job.id}/apply")
    assert resp.status_code == 400, resp.text


@pytest.mark.asyncio
async def test_retry_generation(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    # Create a FAILED job
    job = GenerationJob(
        trip_id=s["trip_id"],
        requested_by=s["users"]["owner"].id,
        status=GenerationJobStatus.FAILED,
        error="LLM error",
        meta={"user_prompt": "test"},
    )
    session.add(job)
    await session.commit()

    resp = await client.post(f"/api/v1/generations/{job.id}/retry")
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["status"] == "queued"
    assert data["error"] is None


@pytest.mark.asyncio
async def test_retry_generation_not_failed(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    job = GenerationJob(
        trip_id=s["trip_id"],
        requested_by=s["users"]["owner"].id,
        status=GenerationJobStatus.SUCCEEDED,
        meta={"user_prompt": "test"},
    )
    session.add(job)
    await session.commit()

    resp = await client.post(f"/api/v1/generations/{job.id}/retry")
    assert resp.status_code == 400, resp.text
