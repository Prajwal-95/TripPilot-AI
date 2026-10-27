"""API tests for /api/v1/trips/{trip_id}/invites & /api/v1/invites/accept.

Covers: hashed storage (DB stores sha256, never raw token), expiry,
revocation, and acceptance flow.
"""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.invites import Invite


async def _create_trip(client: AsyncClient, token: str, **kwargs) -> str:
    body = {
        "title": "Invite Trip",
        "destination": "Lisbon",
        "start_date": "2026-11-01",
        "end_date": "2026-11-05",
    }
    body.update(kwargs)
    headers = {"Authorization": f"Bearer {token}"}
    res = await client.post("/api/v1/trips", json=body, headers=headers)
    assert res.status_code == 201
    return res.json()["id"]


async def _register_login(client: AsyncClient, email: str) -> str:
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "display_name": email.split("@")[0].capitalize(),
            "password": "StrongPass1!",
        },
    )
    assert reg.status_code == 201
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "StrongPass1!"},
    )
    assert login.status_code == 200
    return login.json()["access_token"]


@pytest.mark.asyncio
async def test_invite_token_stored_hashed_not_raw(
    client: AsyncClient, session: AsyncSession, authed_user: dict
):
    """DB must store sha256(raw_token), never the plaintext token."""
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token, title="Hash Trip")

    inv = await client.post(
        f"/api/v1/trips/{trip_id}/invites",
        json={"role": "editor"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert inv.status_code == 201
    body = inv.json()
    raw_token = body["token"]
    assert raw_token, "Response must contain the raw (one-time) token"
    assert body["invite"]["role"] == "editor"

    # The stored hash must equal sha256 of the raw token, not the raw token.
    expected_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()

    result = await session.execute(select(Invite).where(Invite.trip_id == trip_id))
    rows = list(result.scalars().all())
    assert len(rows) == 1
    assert rows[0].token_hash == expected_hash
    assert rows[0].token_hash != raw_token


@pytest.mark.asyncio
async def test_invite_accept_adds_member_with_role(client: AsyncClient, authed_user: dict):
    """Owner creates an invite; a new user accepts it and becomes an editor."""
    owner_token = authed_user["access_token"]
    trip_id = await _create_trip(client, owner_token, title="Accept Trip")
    inv = await client.post(
        f"/api/v1/trips/{trip_id}/invites",
        json={"role": "editor"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert inv.status_code == 201
    raw_token = inv.json()["token"]

    # A fresh user accepts the invite.
    acceptor_token = await _register_login(client, "acceptor@invite.com")

    accept = await client.post(
        "/api/v1/invites/accept",
        json={"token": raw_token},
        headers={"Authorization": f"Bearer {acceptor_token}"},
    )
    assert accept.status_code == 200
    assert accept.json()["trip_id"] == trip_id
    assert accept.json()["role"] == "editor"

    # The acceptor can now read the trip (membership granted).
    trip = await client.get(
        f"/api/v1/trips/{trip_id}",
        headers={"Authorization": f"Bearer {acceptor_token}"},
    )
    assert trip.status_code == 200


@pytest.mark.asyncio
async def test_invite_revoked_then_accept_fails(client: AsyncClient, authed_user: dict):
    """Revoked invite: re-revocation is 409 and acceptance is 403."""
    owner_token = authed_user["access_token"]
    trip_id = await _create_trip(client, owner_token, title="Revoke Trip")
    inv = await client.post(
        f"/api/v1/trips/{trip_id}/invites",
        json={"role": "viewer"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert inv.status_code == 201
    raw_token = inv.json()["token"]
    invite_id = inv.json()["invite"]["id"]

    # Revoke the invite.
    revoke = await client.delete(
        f"/api/v1/trips/{trip_id}/invites/{invite_id}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert revoke.status_code == 204

    # Revoke again -> 409.
    revoke2 = await client.delete(
        f"/api/v1/trips/{trip_id}/invites/{invite_id}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert revoke2.status_code == 409

    # A new user tries to accept the revoked token -> 403.
    late_token = await _register_login(client, "late@invite.com")
    accept = await client.post(
        "/api/v1/invites/accept",
        json={"token": raw_token},
        headers={"Authorization": f"Bearer {late_token}"},
    )
    assert accept.status_code == 403


@pytest.mark.asyncio
async def test_invite_expiry(client: AsyncClient, session: AsyncSession, authed_user: dict):
    """An expired invite cannot be accepted (403)."""
    owner_token = authed_user["access_token"]
    trip_id = await _create_trip(client, owner_token, title="Expiry Trip")
    inv = await client.post(
        f"/api/v1/trips/{trip_id}/invites",
        json={"role": "editor", "expires_in_hours": 24},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert inv.status_code == 201
    raw_token = inv.json()["token"]

    # Backdate the invite's expires_at to force expiry.
    result = await session.execute(select(Invite).where(Invite.trip_id == trip_id))
    row = result.scalars().first()
    assert row is not None
    row.expires_at = datetime.now(UTC) - timedelta(hours=1)
    await session.commit()

    late_token = await _register_login(client, "expired@invite.com")
    accept = await client.post(
        "/api/v1/invites/accept",
        json={"token": raw_token},
        headers={"Authorization": f"Bearer {late_token}"},
    )
    assert accept.status_code == 403


@pytest.mark.asyncio
async def test_invite_requires_auth_to_create(client: AsyncClient, authed_user: dict):
    """Unauthenticated invite creation is rejected (401)."""
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token, title="Unauth Trip")
    resp = await client.post(
        f"/api/v1/trips/{trip_id}/invites",
        json={"role": "viewer"},
    )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_invite_cannot_grant_owner(client: AsyncClient, authed_user: dict):
    """POST /invites with role=owner is rejected (403)."""
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token, title="Owner Invite Trip")
    resp = await client.post(
        f"/api/v1/trips/{trip_id}/invites",
        json={"role": "owner"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_get_invites_never_returns_raw_tokens(client: AsyncClient, authed_user: dict):
    """GET /trips/{id}/invites must never include the raw token."""
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token, title="List Trip")
    inv = await client.post(
        f"/api/v1/trips/{trip_id}/invites",
        json={"role": "editor"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert inv.status_code == 201
    raw_token = inv.json()["token"]

    listing = await client.get(
        f"/api/v1/trips/{trip_id}/invites",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert listing.status_code == 200
    for item in listing.json():
        assert "token" not in item, "Raw token leaked in list response"
        assert "token_hash" not in item, "Token hash leaked in list response"
    # Sanity: the raw token is definitely not in the listing text.
    assert raw_token not in listing.text


@pytest.mark.asyncio
async def test_owner_accepting_editor_invite_is_not_downgraded(
    client: AsyncClient, session: AsyncSession, authed_user: dict
):
    """An existing owner who accepts an editor invite keeps the owner role."""
    owner_token = authed_user["access_token"]
    trip_id = await _create_trip(client, owner_token, title="No Downgrade Trip")
    inv = await client.post(
        f"/api/v1/trips/{trip_id}/invites",
        json={"role": "editor"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert inv.status_code == 201
    raw_token = inv.json()["token"]

    # The owner accepts their own editor invite.
    accept = await client.post(
        "/api/v1/invites/accept",
        json={"token": raw_token},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert accept.status_code == 200
    assert accept.json()["role"] == "owner"

    # Confirm in DB: still exactly one member, still owner.
    members = await client.get(
        f"/api/v1/trips/{trip_id}/members",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert members.status_code == 200
    assert len(members.json()) == 1
    assert members.json()[0]["role"] == "owner"


@pytest.mark.asyncio
async def test_duplicate_membership_rejected(
    client: AsyncClient, authed_user: dict
):
    """Accepting an invite when already a (non-owner) member returns 409."""
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token, title="Duplicate Trip")
    inv = await client.post(
        f"/api/v1/trips/{trip_id}/invites",
        json={"role": "viewer"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert inv.status_code == 201
    raw_token = inv.json()["token"]

    # A second user accepts the invite and becomes a member.
    other_token = await _register_login(client, "other@invite.com")
    accept1 = await client.post(
        "/api/v1/invites/accept",
        json={"token": raw_token},
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert accept1.status_code == 200

    # The same user tries again — must be rejected (409).
    accept2 = await client.post(
        "/api/v1/invites/accept",
        json={"token": raw_token},
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert accept2.status_code == 409


@pytest.mark.asyncio
async def test_unknown_token_rejected(client: AsyncClient, authed_user: dict):
    """A random token that was never issued returns 404."""
    token = authed_user["access_token"]
    resp = await client.post(
        "/api/v1/invites/accept",
        json={"token": "x" * 32},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_idor_revoke_invite_from_other_trip(
    client: AsyncClient, authed_user: dict
):
    """Revoking an invite of trip B through trip A URL returns 404."""
    owner_token = authed_user["access_token"]
    trip_a = await _create_trip(client, owner_token, title="Trip A")
    trip_b = await _create_trip(client, owner_token, title="Trip B")
    inv = await client.post(
        f"/api/v1/trips/{trip_b}/invites",
        json={"role": "viewer"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert inv.status_code == 201
    invite_id = inv.json()["invite"]["id"]
    resp = await client.delete(
        f"/api/v1/trips/{trip_a}/invites/{invite_id}",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert resp.status_code == 404
    still = await client.get(
        f"/api/v1/trips/{trip_b}/invites",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert still.status_code == 200
    assert len(still.json()) == 1
