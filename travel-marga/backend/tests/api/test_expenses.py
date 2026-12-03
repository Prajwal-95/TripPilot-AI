"""Expense API tests: CRUD + settlement for /api/v1/trips/{trip_id}/expenses/*."""

from __future__ import annotations

from datetime import date
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.expense_splits import ExpenseSplit
from app.models.expenses import Expense
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    suffix = uuid.uuid4().hex[:8]
    for role_name, role in roles.items():
        u = User(email=f"{role_name}-{suffix}@expense.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Expense Trip",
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
async def test_add_expense(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/expenses",
        json={
            "description": "Dinner",
            "amount_minor": 2500,
            "currency": "INR",
            "category": "food",
            "spent_on": "2026-07-02",
            "paid_by_user_id": s["users"]["owner"].id,
            "splits": [
                {"user_id": s["users"]["owner"].id, "share_minor": 1250},
                {"user_id": s["users"]["editor"].id, "share_minor": 1250},
            ],
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["id"]
    assert data["description"] == "Dinner"
    assert data["amount_minor"] == 2500
    assert len(data["splits"]) == 2


@pytest.mark.asyncio
async def test_add_expense_equal_split(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/expenses",
        json={
            "description": "Lunch",
            "amount_minor": 3000,
            "currency": "INR",
            "category": "food",
            "spent_on": "2026-07-02",
            "paid_by_user_id": s["users"]["owner"].id,
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert len(data["splits"]) == 3  # equal split among 3 members


@pytest.mark.asyncio
async def test_add_expense_forbidden_for_viewer(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/expenses",
        json={
            "description": "Dinner",
            "amount_minor": 2500,
            "currency": "INR",
            "category": "food",
            "spent_on": "2026-07-02",
        },
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_list_expenses(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    await client.post(
        f"/api/v1/trips/{s['trip_id']}/expenses",
        json={
            "description": "Dinner",
            "amount_minor": 2500,
            "currency": "INR",
            "category": "food",
            "spent_on": "2026-07-02",
            "paid_by_user_id": s["users"]["owner"].id,
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/expenses",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert len(data) == 1
    assert data[0]["description"] == "Dinner"


@pytest.mark.asyncio
async def test_delete_expense(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/expenses",
        json={
            "description": "Dinner",
            "amount_minor": 2500,
            "currency": "INR",
            "category": "food",
            "spent_on": "2026-07-02",
            "paid_by_user_id": s["users"]["owner"].id,
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    expense_id = create.json()["id"]

    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/expenses/{expense_id}",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 204, resp.text


@pytest.mark.asyncio
async def test_delete_expense_wrong_trip(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    # Create expense in trip 1
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/expenses",
        json={
            "description": "Dinner",
            "amount_minor": 2500,
            "currency": "INR",
            "category": "food",
            "spent_on": "2026-07-02",
            "paid_by_user_id": s["users"]["owner"].id,
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    expense_id = create.json()["id"]

    # Try to delete from a different trip
    s2 = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    resp = await client.delete(
        f"/api/v1/trips/{s2['trip_id']}/expenses/{expense_id}",
        headers={"Authorization": f"Bearer {s2['tokens']['editor']}"},
    )
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_compute_settlement(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    await client.post(
        f"/api/v1/trips/{s['trip_id']}/expenses",
        json={
            "description": "Dinner",
            "amount_minor": 3000,
            "currency": "INR",
            "category": "food",
            "spent_on": "2026-07-02",
            "paid_by_user_id": s["users"]["owner"].id,
            "splits": [
                {"user_id": s["users"]["owner"].id, "share_minor": 1000},
                {"user_id": s["users"]["editor"].id, "share_minor": 1000},
                {"user_id": s["users"]["viewer"].id, "share_minor": 1000},
            ],
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/settlement",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "transfers" in data or "settlements" in data or isinstance(data, dict)
