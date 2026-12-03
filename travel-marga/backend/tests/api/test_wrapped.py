"""Wrapped API tests: post-trip retrospective with mocked LLM provider."""

from __future__ import annotations

from datetime import date

from unittest import mock

import pytest
from httpx import AsyncClient


def _h(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.expenses import Expense
from app.models.members import MemberRole, TripMember
from app.models.trip_photos import TripPhoto
from app.models.trips import Trip
from app.models.users import User


class _MockLLMProvider:
    async def generate(self, system_prompt: str, user_prompt: str):
        return {"summary": "An unforgettable journey to Rome with 2 captured moments!"}


@pytest.fixture
def mock_llm_provider():
    with mock.patch("app.integrations.llm.get_llm_provider", return_value=_MockLLMProvider()):
        yield


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    for role_name, role in roles.items():
        u = User(email=f"{role_name}@wrapped.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Wrapped Trip",
        destination="Rome",
        start_date=date(2026, 6, 1),
        end_date=date(2026, 6, 10),
    )
    session.add(trip)
    await session.flush()

    for role_name, role in roles.items():
        session.add(TripMember(trip_id=trip.id, user_id=users[role_name].id, role=role))
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


@pytest.mark.asyncio
async def test_get_wrapped(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    # Add an expense
    expense = Expense(
        trip_id=s["trip_id"],
        paid_by_user_id=s["users"]["owner"].id,
        description="Dinner",
        amount_minor=2500,
        currency="INR",
        category="food",
        spent_on=date(2026, 6, 5),
    )
    session.add(expense)
    # Add a photo
    photo = TripPhoto(
        trip_id=s["trip_id"],
        user_id=s["users"]["owner"].id,
        photo_url="https://cdn.travel-marga.ai/photos/1.jpg",
        caption="Colosseum",
    )
    session.add(photo)
    await session.commit()

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/wrapped",
        headers=_h(s['tokens']['viewer']),
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["trip_id"] == s["trip_id"]
    assert data["title"] == "Wrapped Trip"
    assert data["destination"] == "Rome"
    assert int(data["total_spent_minor"]) == 2500
    assert data["expense_count"] == 1
    assert data["photo_count"] == 1
    assert "Rome" in data["travelogue"]


@pytest.mark.asyncio
async def test_get_wrapped_trip_not_found(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.get(
        "/api/v1/trips/00000000-0000-0000-0000-000000000000/wrapped",
        headers=_h(s['tokens']['viewer']),
    )
    # require_role checks trip existence/membership first -> 404 for missing trip
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_get_wrapped_forbidden_for_non_member(client: AsyncClient, session: AsyncSession, mock_llm_provider):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    # Non-member user
    outsider = User(email="outsider@wrapped.com", display_name="Outsider", password_hash="hash")
    session.add(outsider)
    await session.commit()
    other_token = create_access_token(outsider.id, outsider.email)

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/wrapped",
        headers=_h(other_token),
    )
    assert resp.status_code in (401, 403, 404), resp.text


@pytest.mark.asyncio
async def test_get_wrapped_llm_failure_fallback(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})

    # Mock LLM that raises
    class _FailingLLM:
        async def generate(self, system_prompt: str, user_prompt: str):
            raise RuntimeError("LLM down")

    with mock.patch("app.integrations.llm.get_llm_provider", return_value=_FailingLLM()):
        resp = await client.get(
            f"/api/v1/trips/{s['trip_id']}/wrapped",
            headers=_h(s['tokens']['viewer']),
        )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "Rome" in data["travelogue"]
    assert "incredible" in data["travelogue"].lower()
