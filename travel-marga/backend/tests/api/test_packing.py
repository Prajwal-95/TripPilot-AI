"""API tests for /api/v1/trips/{trip_id}/packing/*."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def packing_setup(session):
    users = {}
    tokens = {}
    for r in ["owner", "viewer", "non_member"]:
        u = User(email=f"{r}@pack.com", display_name=r.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[r] = u
        tokens[r] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Pack Trip",
        destination="Barcelona",
        start_date=date(2026, 10, 1),
        end_date=date(2026, 10, 7),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


@pytest.mark.asyncio
async def test_add_and_list_packing_items(client: AsyncClient, packing_setup):
    s = packing_setup
    token = s["tokens"]["owner"]

    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/packing/items",
        json={"name": "Passport", "category": "Documents"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    item_id = resp.json()["id"]
    assert resp.json()["is_packed"] is False

    # List
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/packing/items",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    items = resp.json()
    assert len(items) == 1
    assert items[0]["id"] == item_id


@pytest.mark.asyncio
async def test_toggle_packed(client: AsyncClient, packing_setup):
    s = packing_setup
    token = s["tokens"]["owner"]
    post = await client.post(
        f"/api/v1/trips/{s['trip_id']}/packing/items",
        json={"name": "Phone charger"},
        headers={"Authorization": f"Bearer {token}"},
    )
    item_id = post.json()["id"]

    # Toggle packed on
    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/packing/items/{item_id}",
        json={"is_packed": True},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["is_packed"] is True
    assert resp.json()["packed_by"] is not None

    # Toggle off
    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/packing/items/{item_id}",
        json={"is_packed": False},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["is_packed"] is False


@pytest.mark.asyncio
async def test_delete_packing_item_owner_only(client: AsyncClient, packing_setup):
    s = packing_setup
    post = await client.post(
        f"/api/v1/trips/{s['trip_id']}/packing/items",
        json={"name": "Delete me"},
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    item_id = post.json()["id"]

    # viewer cannot delete
    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/packing/items/{item_id}",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403

    # owner deletes
    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/packing/items/{item_id}",
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 204


@pytest.mark.asyncio
async def test_packing_summary(client: AsyncClient, packing_setup):
    s = packing_setup
    token = s["tokens"]["owner"]
    await client.post(
        f"/api/v1/trips/{s['trip_id']}/packing/items",
        json={"name": "Item 1", "category": "Electronics"},
        headers={"Authorization": f"Bearer {token}"},
    )
    post2 = await client.post(
        f"/api/v1/trips/{s['trip_id']}/packing/items",
        json={"name": "Item 2", "category": "Electronics"},
        headers={"Authorization": f"Bearer {token}"},
    )
    # pack item 2
    await client.patch(
        f"/api/v1/trips/{s['trip_id']}/packing/items/{post2.json()['id']}",
        json={"is_packed": True},
        headers={"Authorization": f"Bearer {token}"},
    )

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/packing/summary",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_items"] == 2
    assert data["packed_items"] == 1
    assert data["completion_pct"] == 50.0
    assert "Electronics" in data["by_category"]


@pytest.mark.asyncio
async def test_bulk_add_packing_items(client: AsyncClient, packing_setup):
    s = packing_setup
    token = s["tokens"]["owner"]
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/packing/items/bulk",
        json=[
            {"name": "Shoes", "category": "Clothing"},
            {"name": "Socks", "category": "Clothing"},
        ],
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    assert len(resp.json()) == 2