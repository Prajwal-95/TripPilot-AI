"""API tests for /api/v1/trips/{trip_id}/members/* - role mgmt & last-owner rule."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _make_user(client: AsyncClient, email: str) -> tuple[str, str]:
    """Register + login a new user; returns (access_token, user_id)."""
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "display_name": email.split("@")[0].capitalize(), "password": "StrongPass1!"},
    )
    assert reg.status_code == 201
    uid = reg.json()["user"]["id"]
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPass1!"},
    )
    assert login.status_code == 200
    return login.json()["access_token"], uid


async def _create_trip_as(client: AsyncClient, token: str, **kwargs) -> str:
    body = {
        "title": "Mgmt Trip",
        "destination": "Madrid",
        "start_date": "2026-10-01",
        "end_date": "2026-10-07",
    }
    body.update(kwargs)
    res = await client.post("/api/v1/trips", json=body, headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 201
    return res.json()["id"]


@pytest.mark.asyncio
async def test_last_owner_cannot_be_demoted(client: AsyncClient, session: AsyncSession, authed_user: dict):
    token = authed_user["access_token"]
    trip_id = await _create_trip_as(client, token)

    # Add a second member first so "last owner" rule is meaningful (2 members).
    tok2, uid2 = await _make_user(client, "secondowner@mgmt.com")
    # Grant uid2 the editor role directly (as owner via DB).
    session.add(TripMember(trip_id=trip_id, user_id=uid2, role=MemberRole.EDITOR))
    await session.commit()

    # Demote the sole owner? There are 2 members but only 1 owner.
    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    owner_id = me.json()["id"]

    resp = await client.patch(
        f"/api/v1/trips/{trip_id}/members/{owner_id}",
        json={"role": "editor"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 400
    assert "last owner" in resp.json()["error"]["message"].lower()


@pytest.mark.asyncio
async def test_last_owner_cannot_be_removed(client: AsyncClient, session: AsyncSession, authed_user: dict):
    token = authed_user["access_token"]
    trip_id = await _create_trip_as(client, token)

    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    owner_id = me.json()["id"]

    resp = await client.delete(
        f"/api/v1/trips/{trip_id}/members/{owner_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 400
    assert "last owner" in resp.json()["error"]["message"].lower()


@pytest.mark.asyncio
async def test_idor_modify_member_not_in_trip(
    client: AsyncClient, session: AsyncSession, authed_user: dict
):
    """Patching a member who is not in the trip returns 404."""
    token = authed_user["access_token"]
    trip_id = await _create_trip_as(client, token)

    # Create a user who is NOT a member of this trip.
    other_token, other_uid = await _make_user(client, "stranger@mgmt.com")

    resp = await client.patch(
        f"/api/v1/trips/{trip_id}/members/{other_uid}",
        json={"role": "viewer"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_last_owner_demotion_race_safe(
    client: AsyncClient, session: AsyncSession, authed_user: dict
):
    """Two concurrent demotions of two owners: at least one owner must remain."""
    import asyncio

    token = authed_user["access_token"]
    trip_id = await _create_trip_as(client, token)

    # Add a second owner.
    tok2, uid2 = await _make_user(client, "owner2@mgmt.com")
    session.add(TripMember(trip_id=trip_id, user_id=uid2, role=MemberRole.OWNER))
    await session.commit()

    me = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    owner_id = me.json()["id"]

    # Fire two concurrent demotions: owner -> editor.
    async def demote(t: str, uid: str):
        return await client.patch(
            f"/api/v1/trips/{trip_id}/members/{uid}",
            json={"role": "editor"},
            headers={"Authorization": f"Bearer {t}"},
        )

    r1, r2 = await asyncio.gather(
        demote(token, owner_id),
        demote(tok2, uid2),
    )

    # At least one must fail (400) — the last-owner guard must hold.
    statuses = {r1.status_code, r2.status_code}
    assert 400 in statuses, f"Expected at least one 400, got {statuses}"

    # Exactly one owner must remain.
    members = await client.get(
        f"/api/v1/trips/{trip_id}/members",
        headers={"Authorization": f"Bearer {token}"},
    )
    owners = [m for m in members.json() if m["role"] == "owner"]
    assert len(owners) == 1