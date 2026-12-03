"""API tests for /api/v1/trips/{trip_id}/messages/* - chat, threaded replies, soft-delete."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.messages import Message
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def setup_trip_with_users(session: AsyncSession):
    """Create a trip with owner + editor + viewer + non_member."""
    users = {}
    tokens = {}
    for r in ["owner", "editor", "viewer", "non_member"]:
        u = User(email=f"{r}@msg.com", display_name=r.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[r] = u
        tokens[r] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Message Trip",
        destination="Rome",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 10),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["editor"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens, "_session": session}


@pytest.mark.asyncio
async def test_post_message_requires_member(client: AsyncClient, setup_trip_with_users):
    s = setup_trip_with_users
    # non_member gets 404 (hidden trip)
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/messages",
        json={"body": "Hello"},
        headers={"Authorization": f"Bearer {s['tokens']['non_member']}"},
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_post_and_get_message(client: AsyncClient, setup_trip_with_users):
    s = setup_trip_with_users
    token = s["tokens"]["owner"]

    # Post a message
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/messages",
        json={"body": "Hello world"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["body"] == "Hello world"
    assert data["user_id"] == s["users"]["owner"].id
    msg_id = data["id"]

    # List messages
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/messages",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    msgs = resp.json()
    assert len(msgs) == 1
    assert msgs[0]["id"] == msg_id
    assert msgs[0]["user"]["id"] == s["users"]["owner"].id


@pytest.mark.asyncio
async def test_message_threaded_replies(client: AsyncClient, setup_trip_with_users):
    s = setup_trip_with_users
    token = s["tokens"]["owner"]

    # Post parent
    parent_resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/messages",
        json={"body": "Parent"},
        headers={"Authorization": f"Bearer {token}"},
    )
    parent_id = parent_resp.json()["id"]

    # Post reply
    reply_resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/messages",
        json={"body": "Reply", "parent_id": parent_id},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert reply_resp.status_code == 201

    # List should show parent with reply_count=1
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/messages",
        headers={"Authorization": f"Bearer {token}"},
    )
    msgs = resp.json()
    parent = next(m for m in msgs if m["id"] == parent_id)
    assert parent["reply_count"] == 1


@pytest.mark.asyncio
async def test_patch_message_only_by_owner(client: AsyncClient, setup_trip_with_users):
    s = setup_trip_with_users
    # owner posts
    post = await client.post(
        f"/api/v1/trips/{s['trip_id']}/messages",
        json={"body": "Original"},
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    msg_id = post.json()["id"]

    # editor tries to edit -> 403
    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/messages/{msg_id}",
        json={"body": "Hacked"},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 403

    # owner edits -> 200
    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/messages/{msg_id}",
        json={"body": "Updated"},
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 200
    assert resp.json()["body"] == "Updated"


@pytest.mark.asyncio
async def test_delete_message_only_by_owner(client: AsyncClient, setup_trip_with_users):
    s = setup_trip_with_users
    # owner posts
    post = await client.post(
        f"/api/v1/trips/{s['trip_id']}/messages",
        json={"body": "To delete"},
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    msg_id = post.json()["id"]

    # editor tries -> 403
    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/messages/{msg_id}",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 403

    # owner deletes -> 204
    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/messages/{msg_id}",
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 204

    # After delete, list should be empty
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/messages",
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 200
    assert len(resp.json()) == 0