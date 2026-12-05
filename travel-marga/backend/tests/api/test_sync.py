"""Offline sync API tests: push mutations + pull deltas."""

from __future__ import annotations

from datetime import date, datetime, timezone
import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.sync_log import SyncLog
from app.models.trips import Trip
from app.models.users import User


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    suffix = uuid.uuid4().hex[:8]
    for role_name, role in roles.items():
        u = User(email=f"{role_name}-{suffix}@sync.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Sync Trip",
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
async def test_push_mutations(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/sync/push",
        json={
            "mutations": [
                {
                    "operation": "create",
                    "entity_type": "activity",
                    "entity_id": "00000001-1111-1111-1111-111111111111",
                    "client_timestamp": "2026-07-01T08:00:00Z",
                    "payload": {"name": "Colosseum"},
                    "version_seq": 1,
                },
                {
                    "operation": "update",
                    "entity_type": "activity",
                    "entity_id": "00000002-1111-1111-1111-111111111111",
                    "payload": {"name": "Updated"},
                    "version_seq": 2,
                },
            ]
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["pushed"] == 2
    assert len(data["results"]) == 2


@pytest.mark.asyncio
async def test_push_mutations_forbidden_for_viewer(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/sync/push",
        json={"mutations": []},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_pull_deltas(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    # Insert some sync logs directly
    for i in range(1, 4):
        log = SyncLog(
            trip_id=s["trip_id"],
            user_id=s["users"]["owner"].id,
            operation="create",
            entity_type="activity",
            entity_id=f"{i:08d}-1111-1111-1111-111111111111",
            client_timestamp=datetime.now(timezone.utc),
            payload={"name": f"Activity {i}"},
            version_seq=i,
            status="applied",
        )
        session.add(log)
    await session.commit()

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/sync/pull?since_version=0",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert len(data) == 3


@pytest.mark.asyncio
async def test_pull_deltas_since_version(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    for i in range(1, 4):
        log = SyncLog(
            trip_id=s["trip_id"],
            user_id=s["users"]["owner"].id,
            operation="create",
            entity_type="activity",
            entity_id=f"{i:08d}-1111-1111-1111-111111111111",
            client_timestamp=datetime.now(timezone.utc),
            payload={"name": f"Activity {i}"},
            version_seq=i,
            status="applied",
        )
        session.add(log)
    await session.commit()

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/sync/pull?since_version=1",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert len(data) == 2  # version_seq > 1
