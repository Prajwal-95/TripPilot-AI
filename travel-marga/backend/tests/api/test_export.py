"""Export API tests: JSON + CSV export for /api/v1/trips/{trip_id}/export/*."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.activities import Activity
from app.models.days import Day
from app.models.expenses import Expense
from app.models.itinerary_versions import ItineraryVersion
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    for role_name, role in roles.items():
        u = User(email=f"{role_name}@export.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Export Trip",
        destination="Rome",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 5),
        travelers=2,
        budget_minor=50000,
        currency="INR",
        preferences={"diet": "vegetarian"},
    )
    session.add(trip)
    await session.flush()

    for role_name, role in roles.items():
        session.add(TripMember(trip_id=trip.id, user_id=users[role_name].id, role=role))
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


@pytest.mark.asyncio
async def test_export_json(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/export/json",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["trip"]["id"] == s["trip_id"]
    assert data["trip"]["title"] == "Export Trip"
    assert data["trip"]["destination"] == "Rome"
    assert data["trip"]["travelers"] == 2
    assert data["trip"]["budget_minor"] == 50000
    assert data["trip"]["currency"] == "INR"
    assert data["trip"]["preferences"] == {"diet": "vegetarian"}
    assert "members" in data
    assert "days" in data
    assert "expenses" in data
    assert "exported_at" in data


@pytest.mark.asyncio
async def test_export_json_with_itinerary(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    # Add an itinerary version with days and activities
    version = ItineraryVersion(
        trip_id=s["trip_id"],
        version_number=1,
        is_current=True,
        source="manual",
        generation_meta={},
    )
    session.add(version)
    await session.flush()

    day = Day(
        itinerary_version_id=version.id,
        day_index=1,
        date=date(2026, 7, 2),
        theme="Day 1",
    )
    session.add(day)
    await session.flush()

    session.add(Activity(
        day_id=day.id,
        name="Colosseum",
        category="sightseeing",
        start_time="09:00",
        duration_min=120,
        estimated_cost_minor=1600,
        location_name="Colosseum",
        lat=41.89,
        lng=12.49,
        notes="Ancient amphitheater",
    ))
    await session.commit()

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/export/json",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert len(data["days"]) == 1
    assert len(data["days"][0]["activities"]) == 1
    assert data["days"][0]["activities"][0]["name"] == "Colosseum"


@pytest.mark.asyncio
async def test_export_json_with_expense(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    expense = Expense(
        trip_id=s["trip_id"],
        paid_by_user_id=s["users"]["owner"].id,
        description="Dinner",
        amount_minor=2500,
        currency="INR",
        category="food",
        spent_on=date(2026, 7, 2),
    )
    session.add(expense)
    await session.commit()

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/export/json",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert len(data["expenses"]) == 1
    assert data["expenses"][0]["description"] == "Dinner"
    assert data["expenses"][0]["amount_minor"] == 2500


@pytest.mark.asyncio
async def test_export_json_trip_not_found(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.get(
        "/api/v1/trips/00000000-0000-0000-0000-000000000000/export/json",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_export_csv(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/export/csv",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    assert "text/csv" in resp.headers.get("content-type", "")
    content = resp.text
    assert "Trip Export" in content
    assert "Export Trip" in content
    assert "Members" in content
    assert "Expenses" in content
    assert "Activities" in content


@pytest.mark.asyncio
async def test_export_csv_trip_not_found(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.get(
        "/api/v1/trips/00000000-0000-0000-0000-000000000000/export/csv",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 404, resp.text
