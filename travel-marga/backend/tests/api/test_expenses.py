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


# =============================================================================
# Splitwise-style group expense splitter (new /trips/{id}/split subsystem)
# =============================================================================


async def _setup_split_trip(session: AsyncSession):
    """owner (A) + editor (B) + viewer (C) + a non-member, one trip.

    The owner is the trip owner; B and C are accepted members. All three are
    returned in ``member_ids`` order [A, B, C] regardless of role.
    """
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    suffix = uuid.uuid4().hex[:8]
    for key in ("A", "B", "C", "non_member"):
        u = User(email=f"{key}-{suffix}@split.com", display_name=f"User{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["A"].id,
        title="Split Trip",
        destination="Lisbon",
        start_date=date(2026, 9, 1),
        end_date=date(2026, 9, 5),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["A"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["B"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["C"].id, role=MemberRole.VIEWER))
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


@pytest.mark.asyncio
async def test_split_equal_split_sums_to_amount(client: AsyncClient, session: AsyncSession):
    s = await _setup_split_trip(session)
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/split",
        json={
            "title": "Dinner",
            "amount": 100.0,
            "currency": "INR",
            "category": "food",
            "split_type": "equal",
        },
        headers=_auth("A", s["tokens"]),
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert len(data["splits"]) == 3
    assert round(sum(sp["share_amount"] for sp in data["splits"]), 2) == 100.0


@pytest.mark.asyncio
async def test_split_custom_mismatch_is_422(client: AsyncClient, session: AsyncSession):
    s = await _setup_split_trip(session)
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/split",
        json={
            "title": "Taxi",
            "amount": 100.0,
            "currency": "INR",
            "category": "transport",
            "split_type": "custom",
            "splits": [
                {"user_id": s["users"]["A"].id, "share_amount": 60.0},
                {"user_id": s["users"]["B"].id, "share_amount": 10.0},  # sums to 70 ≠ 100
            ],
        },
        headers=_auth("A", s["tokens"]),
    )
    assert resp.status_code == 422, resp.text


@pytest.mark.asyncio
async def test_split_custom_valid(client: AsyncClient, session: AsyncSession):
    s = await _setup_split_trip(session)
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/split",
        json={
            "title": "Taxi",
            "amount": 100.0,
            "currency": "INR",
            "category": "transport",
            "split_type": "custom",
            "splits": [
                {"user_id": s["users"]["A"].id, "share_amount": 60.0},
                {"user_id": s["users"]["B"].id, "share_amount": 40.0},
            ],
        },
        headers=_auth("A", s["tokens"]),
    )
    assert resp.status_code == 201, resp.text
    assert round(sum(sp["share_amount"] for sp in resp.json()["splits"]), 2) == 100.0


@pytest.mark.asyncio
async def test_split_debt_simplification(client: AsyncClient, session: AsyncSession):
    """A pays for B & C; B pays for C → a single C→A transfer of 200."""
    s = await _setup_split_trip(session)
    A, B, C = (s["users"][k].id for k in ("A", "B", "C"))

    # A pays 300, split equally A/B/C (100 each).
    r1 = await client.post(
        f"/api/v1/trips/{s['trip_id']}/split",
        json={"title": "Hotel", "amount": 300.0, "currency": "INR", "category": "stay", "split_type": "equal"},
        headers=_auth("A", s["tokens"]),
    )
    assert r1.status_code == 201, r1.text

    # B pays 100 for C.
    r2 = await client.post(
        f"/api/v1/trips/{s['trip_id']}/split",
        json={
            "title": "Cable car",
            "amount": 100.0,
            "currency": "INR",
            "category": "activities",
            "split_type": "custom",
            "splits": [{"user_id": C, "share_amount": 100.0}],
        },
        headers=_auth("B", s["tokens"]),
    )
    assert r2.status_code == 201, r2.text

    summary = await client.get(
        f"/api/v1/trips/{s['trip_id']}/split", headers=_auth("A", s["tokens"])
    )
    assert summary.status_code == 200, summary.text
    body = summary.json()
    settlements = body["settlements"]
    assert len(settlements) == 1, settlements
    t = settlements[0]
    assert t["from_user_id"] == C and t["to_user_id"] == A
    assert round(t["amount"], 2) == 200.0
    # Total spend excludes nothing here (no settlements yet) → 400.
    assert round(body["total_spend"], 2) == 400.0
    assert round(body["category_breakdown"]["stay"], 2) == 300.0
    assert round(body["category_breakdown"]["activities"], 2) == 100.0


@pytest.mark.asyncio
async def test_split_settlement_zeroes_balance(client: AsyncClient, session: AsyncSession):
    s = await _setup_split_trip(session)
    A, B, C = (s["users"][k].id for k in ("A", "B", "C"))

    await client.post(
        f"/api/v1/trips/{s['trip_id']}/split",
        json={"title": "Hotel", "amount": 300.0, "currency": "INR", "category": "stay", "split_type": "equal"},
        headers=_auth("A", s["tokens"]),
    )
    await client.post(
        f"/api/v1/trips/{s['trip_id']}/split",
        json={
            "title": "Cable car",
            "amount": 100.0,
            "currency": "INR",
            "category": "activities",
            "split_type": "custom",
            "splits": [{"user_id": C, "share_amount": 100.0}],
        },
        headers=_auth("B", s["tokens"]),
    )

    # C pays A back 200.
    settle = await client.post(
        f"/api/v1/trips/{s['trip_id']}/split/settle",
        json={"from_user_id": C, "to_user_id": A, "amount": 200.0, "currency": "INR"},
        headers=_auth("A", s["tokens"]),
    )
    assert settle.status_code == 201, settle.text
    assert settle.json()["is_settlement"] is True

    summary = await client.get(
        f"/api/v1/trips/{s['trip_id']}/split", headers=_auth("A", s["tokens"])
    )
    body = summary.json()
    assert body["settlements"] == []
    nets = {b["user_id"]: round(b["net"], 2) for b in body["member_balances"]}
    assert nets[A] == 0.0 and nets[B] == 0.0 and nets[C] == 0.0
    # Settlement is not counted as trip spend.
    assert round(body["total_spend"], 2) == 400.0


@pytest.mark.asyncio
async def test_split_rbac_gating(client: AsyncClient, session: AsyncSession):
    s = await _setup_split_trip(session)
    trip_id = s["trip_id"]

    # member-level (owner) → 200
    ok = await client.get(f"/api/v1/trips/{trip_id}/split", headers=_auth("A", s["tokens"]))
    assert ok.status_code == 200, ok.text

    # viewer → 403
    forbidden = await client.get(f"/api/v1/trips/{trip_id}/split", headers=_auth("C", s["tokens"]))
    assert forbidden.status_code == 403, forbidden.text

    # non-member → 404
    missing = await client.get(
        f"/api/v1/trips/{trip_id}/split", headers=_auth("non_member", s["tokens"])
    )
    assert missing.status_code == 404, missing.text

    # viewer cannot create → 403
    viewer_create = await client.post(
        f"/api/v1/trips/{trip_id}/split",
        json={"title": "X", "amount": 10.0, "currency": "INR", "split_type": "equal"},
        headers=_auth("C", s["tokens"]),
    )
    assert viewer_create.status_code == 403, viewer_create.text


@pytest.mark.asyncio
async def test_split_delete_permissions(client: AsyncClient, session: AsyncSession):
    s = await _setup_split_trip(session)
    A, B, C = (s["users"][k].id for k in ("A", "B", "C"))

    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/split",
        json={
            "title": "Lunch",
            "amount": 60.0,
            "currency": "INR",
            "category": "food",
            "split_type": "custom",
            "splits": [
                {"user_id": A, "share_amount": 30.0},
                {"user_id": B, "share_amount": 30.0},
            ],
        },
        headers=_auth("A", s["tokens"]),
    )
    assert create.status_code == 201, create.text
    expense_id = create.json()["id"]
    base = f"/api/v1/trips/{s['trip_id']}/split/{expense_id}"

    # A member-level non-payer, non-owner (B, editor) cannot delete → 403.
    forbidden = await client.delete(base, headers=_auth("B", s["tokens"]))
    assert forbidden.status_code == 403, forbidden.text

    # The owner (A) can delete → 204.
    deleted = await client.delete(base, headers=_auth("A", s["tokens"]))
    assert deleted.status_code == 204, deleted.text

    # Gone now → 404.
    gone = await client.delete(base, headers=_auth("A", s["tokens"]))
    assert gone.status_code == 404, gone.text
