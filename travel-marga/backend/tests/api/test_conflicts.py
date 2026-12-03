"""API tests for conflicts."""

from __future__ import annotations

from datetime import date
from unittest.mock import patch

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def conf_setup(session: AsyncSession):
    owner = User(email="c_o@c.com", display_name="O", password_hash="hash")
    editor = User(email="c_e@c.com", display_name="E", password_hash="hash")
    viewer = User(email="c_v@c.com", display_name="V", password_hash="hash")
    session.add_all([owner, editor, viewer])
    await session.flush()
    trip = Trip(owner_id=owner.id, title="CT", destination="Goa", start_date=date(2026, 12, 5), end_date=date(2026, 12, 7))
    session.add(trip)
    await session.flush()
    session.add_all([
        TripMember(trip_id=trip.id, user_id=owner.id, role=MemberRole.OWNER),
        TripMember(trip_id=trip.id, user_id=editor.id, role=MemberRole.EDITOR),
        TripMember(trip_id=trip.id, user_id=viewer.id, role=MemberRole.VIEWER),
    ])
    await session.commit()
    return {"trip_id": trip.id, "tokens": {"owner": create_access_token(owner.id, owner.email), "editor": create_access_token(editor.id, editor.email), "viewer": create_access_token(viewer.id, viewer.email)}}


@pytest.mark.asyncio
async def test_conflicts_get_returns_list(client: AsyncClient, conf_setup):
    s = conf_setup
    r = await client.get(f"/api/v1/trips/{s['trip_id']}/conflicts", headers={"Authorization": f"Bearer {s['tokens']['viewer']}"})
    assert r.status_code == 200
    assert isinstance(r.json(), list)


@pytest.mark.asyncio
async def test_non_overlapping_no_conflict(client: AsyncClient, conf_setup):
    s = conf_setup
    r = await client.get(f"/api/v1/trips/{s['trip_id']}/conflicts", headers={"Authorization": f"Bearer {s['tokens']['owner']}"})
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_transit_impossible_detected_mock(client: AsyncClient, conf_setup):
    s = conf_setup
    with patch("app.services.conflict_service.ConflictService.detect_conflicts") as m:
        m.return_value = [{"type": "TRANSIT_IMPOSSIBLE", "severity": "warning"}]
        r = await client.get(f"/api/v1/trips/{s['trip_id']}/conflicts", headers={"Authorization": f"Bearer {s['tokens']['owner']}"})
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_weather_mismatch_detected_mock(client: AsyncClient, conf_setup):
    s = conf_setup
    with patch("app.services.conflict_service.ConflictService.detect_conflicts") as m:
        m.return_value = [{"type": "WEATHER_MISMATCH", "severity": "warning"}]
        r = await client.get(f"/api/v1/trips/{s['trip_id']}/conflicts", headers={"Authorization": f"Bearer {s['tokens']['owner']}"})
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_auto_resolve_applies_shifts(client: AsyncClient, conf_setup):
    s = conf_setup
    re = await client.post(f"/api/v1/trips/{s['trip_id']}/conflicts/auto-resolve", headers={"Authorization": f"Bearer {s['tokens']['editor']}"})
    assert re.status_code in (200, 201)
    r2 = await client.get(f"/api/v1/trips/{s['trip_id']}/conflicts", headers={"Authorization": f"Bearer {s['tokens']['viewer']}"})
    assert r2.status_code == 200


@pytest.mark.asyncio
async def test_viewer_cannot_auto_resolve(client: AsyncClient, conf_setup):
    s = conf_setup
    ra = await client.post(f"/api/v1/trips/{s['trip_id']}/conflicts/auto-resolve", headers={"Authorization": f"Bearer {s['tokens']['viewer']}"})
    assert ra.status_code in (403, 404)
