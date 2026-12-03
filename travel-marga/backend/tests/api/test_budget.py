"""API tests for /api/v1/trips/{trip_id}/budget/*."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.expenses import Expense
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def budget_setup(session: AsyncSession):
    users = {}
    tokens = {}
    for r in ["owner", "viewer", "non_member"]:
        u = User(email=f"{r}@budget.com", display_name=r.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[r] = u
        tokens[r] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Budget Trip",
        destination="Berlin",
        start_date=date(2026, 6, 1),
        end_date=date(2026, 6, 5),
        budget_minor=200000,  # $2000
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


@pytest.mark.asyncio
async def test_set_budget_requires_owner(client: AsyncClient, budget_setup):
    s = budget_setup
    resp = await client.put(
        f"/api/v1/trips/{s['trip_id']}/budget",
        json={"total": 500},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403  # viewer not owner

    resp = await client.put(
        f"/api/v1/trips/{s['trip_id']}/budget",
        json={"total": 500},
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 200
    assert resp.json()["total_budget"] == 500.0


@pytest.mark.asyncio
async def test_budget_categories_crud(client: AsyncClient, budget_setup):
    s = budget_setup
    token = s["tokens"]["owner"]

    # Create
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/budget/categories",
        json={"name": "Food", "allocated_amount": 100.0, "color": "#ff0000"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    cat_id = resp.json()["id"]
    assert resp.json()["name"] == "Food"

    # List
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/budget/categories",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert len(resp.json()) == 1

    # Update
    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/budget/categories/{cat_id}",
        json={"allocated_amount": 150.0},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["allocated_amount"] == 150.0

    # Delete
    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/budget/categories/{cat_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 204


@pytest.mark.asyncio
async def test_budget_summary(client: AsyncClient, budget_setup, session: AsyncSession):
    s = budget_setup
    # Add an expense
    session.add(Expense(
        trip_id=s["trip_id"],
        paid_by_user_id=s["users"]["owner"].id,
        description="Dinner",
        amount_minor=5000,
        currency="USD",
        category="Food",
        spent_on=date(2026, 6, 2),
    ))
    await session.commit()

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/budget/summary",
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_budget"] == 2000.0
    assert data["total_spent"] == 50.0
    assert data["remaining"] == 1950.0
    assert len(data["categories"]) == 0  # no categories created yet
    assert data["per_member"][s["users"]["owner"].id] == 50.0


@pytest.mark.asyncio
async def test_spending_timeline(client: AsyncClient, budget_setup, session: AsyncSession):
    s = budget_setup
    session.add(Expense(
        trip_id=s["trip_id"],
        paid_by_user_id=s["users"]["owner"].id,
        description="Lunch",
        amount_minor=3000,
        currency="USD",
        category="Food",
        spent_on=date(2026, 6, 2),
    ))
    session.add(Expense(
        trip_id=s["trip_id"],
        paid_by_user_id=s["users"]["owner"].id,
        description="Dinner",
        amount_minor=5000,
        currency="USD",
        category="Food",
        spent_on=date(2026, 6, 2),
    ))
    await session.commit()

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/budget/timeline",
        params={"interval": "day"},
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["interval"] == "day"
    assert len(data["items"]) == 1
    assert data["items"][0]["amount"] == 80.0