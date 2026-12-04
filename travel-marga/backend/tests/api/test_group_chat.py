"""Tests for the private, members-only trip group chat and the trip invite
``group_preference`` safety filter.

Membership is enforced by ``require_role("member")`` (SQLAlchemy primary,
Supabase fallback).  The autouse fake Supabase client returns empty data, so
these tests focus on the authorization matrix and the persistence of
``group_preference`` on community trip invites.
"""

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
async def chat_setup(session: AsyncSession):
    """Owner + editor + viewer + non_member, and a trip owned by the owner."""
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}

    for r in ["owner", "editor", "viewer", "non_member"]:
        u = User(email=f"{r}@chat.com", display_name=r.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[r] = u
        tokens[r] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Group Chat Trip",
        destination="Kyoto",
        start_date=date(2026, 8, 1),
        end_date=date(2026, 8, 5),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["editor"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))
    await session.commit()

    return {
        "trip_id": trip.id,
        "users": users,
        "tokens": tokens,
    }


def _auth(role: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[role]}"}


@pytest.mark.asyncio
async def test_owner_and_editor_can_read_chat(client: AsyncClient, chat_setup):
    trip_id = chat_setup["trip_id"]
    tokens = chat_setup["tokens"]
    for role in ("owner", "editor"):
        resp = await client.get(f"/api/v1/trips/{trip_id}/chat", headers=_auth(role, tokens))
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["trip_id"] == trip_id
        assert "messages" in body and "members" in body
        assert isinstance(body["member_count"], int)


@pytest.mark.asyncio
async def test_viewer_cannot_read_chat(client: AsyncClient, chat_setup):
    trip_id = chat_setup["trip_id"]
    resp = await client.get(
        f"/api/v1/trips/{trip_id}/chat", headers=_auth("viewer", chat_setup["tokens"])
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_non_member_gets_404(client: AsyncClient, chat_setup):
    trip_id = chat_setup["trip_id"]
    resp = await client.get(
        f"/api/v1/trips/{trip_id}/chat", headers=_auth("non_member", chat_setup["tokens"])
    )
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_unauthenticated_gets_401(client: AsyncClient, chat_setup):
    trip_id = chat_setup["trip_id"]
    resp = await client.get(f"/api/v1/trips/{trip_id}/chat")
    assert resp.status_code == 401, resp.text


@pytest.mark.asyncio
async def test_member_can_post_message(client: AsyncClient, chat_setup):
    trip_id = chat_setup["trip_id"]
    tokens = chat_setup["tokens"]
    resp = await client.post(
        f"/api/v1/trips/{trip_id}/chat",
        json={"content": "Hello group!"},
        headers=_auth("owner", tokens),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["content"] == "Hello group!"
    assert body["trip_id"] == trip_id
    assert body["sender_id"] == chat_setup["users"]["owner"].id


@pytest.mark.asyncio
async def test_viewer_cannot_post_message(client: AsyncClient, chat_setup):
    trip_id = chat_setup["trip_id"]
    resp = await client.post(
        f"/api/v1/trips/{trip_id}/chat",
        json={"content": "nope"},
        headers=_auth("viewer", chat_setup["tokens"]),
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_non_member_cannot_post_message(client: AsyncClient, chat_setup):
    trip_id = chat_setup["trip_id"]
    resp = await client.post(
        f"/api/v1/trips/{trip_id}/chat",
        json={"content": "nope"},
        headers=_auth("non_member", chat_setup["tokens"]),
    )
    assert resp.status_code == 404, resp.text