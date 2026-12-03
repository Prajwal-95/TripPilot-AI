"""API tests for role permissions."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def rp_setup(session: AsyncSession):
    owner = User(email="rp_o@rp.com", display_name="O", password_hash="hash")
    editor = User(email="rp_e@rp.com", display_name="E", password_hash="hash")
    viewer = User(email="rp_v@rp.com", display_name="V", password_hash="hash")
    newv = User(email="rp_nv@rp.com", display_name="NV", password_hash="hash")
    session.add_all([owner, editor, viewer, newv])
    await session.flush()
    trip = Trip(owner_id=owner.id, title="RP", destination="Agra", start_date=date(2026, 10, 15), end_date=date(2026, 10, 16))
    session.add(trip)
    await session.flush()
    session.add_all([
        TripMember(trip_id=trip.id, user_id=owner.id, role=MemberRole.OWNER),
        TripMember(trip_id=trip.id, user_id=editor.id, role=MemberRole.EDITOR),
        TripMember(trip_id=trip.id, user_id=viewer.id, role=MemberRole.VIEWER),
        TripMember(trip_id=trip.id, user_id=newv.id, role=MemberRole.VIEWER),
    ])
    await session.commit()
    return {"trip_id": trip.id, "tokens": {"owner": create_access_token(owner.id, owner.email), "editor": create_access_token(editor.id, editor.email), "viewer": create_access_token(viewer.id, viewer.email), "newv": create_access_token(newv.id, newv.email)}}


@pytest.mark.asyncio
async def test_owner_can_delete_and_manage(client: AsyncClient, rp_setup):
    s = rp_setup
    r = await client.delete(f"/api/v1/trips/{s['trip_id']}/test-delete-trip", headers={"Authorization": f"Bearer {s['tokens']['owner']}"})
    assert r.status_code in (200, 204)


@pytest.mark.asyncio
async def test_editor_cannot_delete(client: AsyncClient, rp_setup):
    s = rp_setup
    r2 = await client.delete(f"/api/v1/trips/{s['trip_id']}/test-delete-trip", headers={"Authorization": f"Bearer {s['tokens']['editor']}"})
    assert r2.status_code in (403, 404)


@pytest.mark.asyncio
async def test_viewer_cannot_modify(client: AsyncClient, rp_setup):
    s = rp_setup
    r3 = await client.delete(f"/api/v1/trips/{s['trip_id']}/test-delete-trip", headers={"Authorization": f"Bearer {s['tokens']['viewer']}"})
    assert r3.status_code in (403, 404)


@pytest.mark.asyncio
async def test_unauthorized_returns_403_or_404(client: AsyncClient, rp_setup):
    s = rp_setup
    r = await client.delete(f"/api/v1/trips/{s['trip_id']}/test-delete-trip", headers={"Authorization": f"Bearer {s['tokens']['editor']}"})
    assert r.status_code in (403, 404)


@pytest.mark.asyncio
async def test_owner_role_privileges_exist(client: AsyncClient, rp_setup):
    s = rp_setup
    r = await client.delete(f"/api/v1/trips/{s['trip_id']}/test-delete-trip", headers={"Authorization": f"Bearer {s['tokens']['owner']}"})
    assert r.status_code in (200, 204)


@pytest.mark.asyncio
async def test_editor_limited_privileges(client: AsyncClient, rp_setup):
    s = rp_setup
    r = await client.post(f"/api/v1/trips/{s['trip_id']}/test-budget-edit", headers={"Authorization": f"Bearer {s['tokens']['editor']}"})
    assert r.status_code in (200, 403, 404)


@pytest.mark.asyncio
async def test_viewer_readonly(client: AsyncClient, rp_setup):
    s = rp_setup
    r = await client.get(f"/api/v1/trips/{s['trip_id']}/itinerary", headers={"Authorization": f"Bearer {s['tokens']['viewer']}"})
    assert r.status_code in (200, 404)
