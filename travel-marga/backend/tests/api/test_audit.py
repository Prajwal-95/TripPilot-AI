"""API tests for audit log."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.audit_log import AuditLog
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User
from app.services.audit_service import AuditService


@pytest.fixture
async def audit_setup(session: AsyncSession):
    owner = User(email="a_owner@a.com", display_name="O", password_hash="hash")
    editor = User(email="a_ed@a.com", display_name="E", password_hash="hash")
    viewer = User(email="a_v@a.com", display_name="V", password_hash="hash")
    session.add_all([owner, editor, viewer])
    await session.flush()
    trip = Trip(owner_id=owner.id, title="AT", destination="Mumbai", start_date=date(2026, 10, 10), end_date=date(2026, 10, 12))
    session.add(trip)
    await session.flush()
    session.add_all([
        TripMember(trip_id=trip.id, user_id=owner.id, role=MemberRole.OWNER),
        TripMember(trip_id=trip.id, user_id=editor.id, role=MemberRole.EDITOR),
        TripMember(trip_id=trip.id, user_id=viewer.id, role=MemberRole.VIEWER),
    ])
    await session.commit()
    return {"trip_id": trip.id, "owner_id": owner.id, "tokens": {"owner": create_access_token(owner.id, owner.email), "editor": create_access_token(editor.id, editor.email), "viewer": create_access_token(viewer.id, viewer.email)}}


@pytest.mark.asyncio
async def test_audit_record_event_writes_row(session: AsyncSession, audit_setup):
    s = audit_setup
    svc = AuditService(session)
    entry = await svc.record_audit_event(s["trip_id"], s["owner_id"], "activity_added", "activity", "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", {"x": 1})
    await session.commit()
    assert entry.trip_id == s["trip_id"]
    assert entry.user_id == s["owner_id"]
    assert entry.action == "activity_added"
    assert entry.entity_type == "activity"
    assert entry.entity_id == "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    assert entry.diff == {"x": 1}


@pytest.mark.asyncio
async def test_audit_list_pagination(client: AsyncClient, audit_setup, session: AsyncSession):
    s = audit_setup
    svc = AuditService(session)
    for i in range(3):
        await svc.record_audit_event(s["trip_id"], s["owner_id"], f"action_{i}", "entity", f"{i:08d}-2222-2222-2222-222222222222", {})
    await session.commit()
    r = await client.get(f"/api/v1/trips/{s['trip_id']}/audit-log?page=1&per_page=2", headers={"Authorization": f"Bearer {s['tokens']['owner']}"})
    assert r.status_code == 200
    data = r.json()
    assert len(data["items"]) <= 2


@pytest.mark.asyncio
async def test_audit_filter_by_actor_id(client: AsyncClient, audit_setup, session: AsyncSession):
    s = audit_setup
    svc = AuditService(session)
    await svc.record_audit_event(s["trip_id"], s["owner_id"], "budget_updated", "budget", "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", {})
    await session.commit()
    r = await client.get(f"/api/v1/trips/{s['trip_id']}/audit-log?actor_id={s['owner_id']}", headers={"Authorization": f"Bearer {s['tokens']['owner']}"})
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_audit_filter_by_action(client: AsyncClient, audit_setup, session: AsyncSession):
    s = audit_setup
    svc = AuditService(session)
    await svc.record_audit_event(s["trip_id"], s["owner_id"], "activity_added", "activity", "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", {})
    await svc.record_audit_event(s["trip_id"], s["owner_id"], "budget_updated", "budget", "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", {})
    await session.commit()
    r = await client.get(f"/api/v1/trips/{s['trip_id']}/audit-log?action=activity_added", headers={"Authorization": f"Bearer {s['tokens']['owner']}"})
    assert r.status_code == 200
    data = r.json()
    for item in data["items"]:
        assert item["action"] == "activity_added"


@pytest.mark.asyncio
async def test_audit_editor_viewer_forbidden(client: AsyncClient, audit_setup):
    s = audit_setup
    r = await client.get(f"/api/v1/trips/{s['trip_id']}/audit-log", headers={"Authorization": f"Bearer {s['tokens']['editor']}"})
    assert r.status_code in (403, 404)
    r2 = await client.get(f"/api/v1/trips/{s['trip_id']}/audit-log", headers={"Authorization": f"Bearer {s['tokens']['viewer']}"})
    assert r2.status_code in (403, 404)
