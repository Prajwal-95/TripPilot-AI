"""Join request API tests: request, list, cancel, approve, reject."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import uuid

import pytest
from httpx import AsyncClient


def _h(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token, hash_token
from app.models.invites import Invite
from app.models.join_request import JoinRequest, JoinRequestStatus
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    suffix = uuid.uuid4().hex[:8]
    for role_name, role in roles.items():
        u = User(email=f"{role_name}-{suffix}@joinreq.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="JoinReq Trip",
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


async def _make_invite(session, trip_id, code="SECRET1234567890", role=MemberRole.VIEWER):
    invite = Invite(
        trip_id=trip_id,
        token_hash=hash_token(code),
        role=role,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
        max_uses=10,
        current_uses=0,
        is_active=True,
        created_by="cccccccc-cccc-cccc-cccc-cccccccccccc",
    )
    session.add(invite)
    await session.commit()
    return invite


@pytest.mark.asyncio
async def test_request_to_join(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    await _make_invite(session, s["trip_id"], code="SECRET1234567890")

    # A stranger (not a member) requests to join
    stranger = User(email="stranger@joinreq.com", display_name="Stranger", password_hash="hash")
    session.add(stranger)
    await session.commit()
    token = create_access_token(stranger.id, stranger.email)

    resp = await client.post(
        "/api/v1/trips/join-requests",
        json={"invite_code": "SECRET1234567890"},
        headers=_h(token),
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["id"]
    assert data["status"] == "pending"
    assert data["trip_id"] == s["trip_id"]


@pytest.mark.asyncio
async def test_request_to_join_invalid_code(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    stranger = User(email="stranger@joinreq.com", display_name="Stranger", password_hash="hash")
    session.add(stranger)
    await session.commit()
    token = create_access_token(stranger.id, stranger.email)

    resp = await client.post(
        "/api/v1/trips/join-requests",
        json={"invite_code": "WRONGCODE1234567"},

        headers=_h(token),
    )
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_request_to_join_already_member(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    await _make_invite(session, s["trip_id"], code="SECRET1234567890")

    # Editor is already a member, so requesting should conflict
    resp = await client.post(
        "/api/v1/trips/join-requests",
        json={"invite_code": "SECRET1234567890"},
        headers=_h(s['tokens']['editor']),
    )
    assert resp.status_code == 409, resp.text


@pytest.mark.asyncio
async def test_list_my_join_requests(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    await _make_invite(session, s["trip_id"], code="SECRET1234567890")

    stranger = User(email="stranger@joinreq.com", display_name="Stranger", password_hash="hash")
    session.add(stranger)
    await session.commit()
    token = create_access_token(stranger.id, stranger.email)

    await client.post(
        "/api/v1/trips/join-requests",
        json={"invite_code": "SECRET1234567890"},
        headers=_h(token),
    )

    resp = await client.get(
        "/api/v1/users/me/join-requests",
        headers=_h(token),
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert len(data) == 1
    assert data[0]["status"] == "pending"


@pytest.mark.asyncio
async def test_cancel_my_join_request(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    await _make_invite(session, s["trip_id"], code="SECRET1234567890")

    stranger = User(email="stranger@joinreq.com", display_name="Stranger", password_hash="hash")
    session.add(stranger)
    await session.commit()
    token = create_access_token(stranger.id, stranger.email)

    create = await client.post(
        "/api/v1/trips/join-requests",
        json={"invite_code": "SECRET1234567890"},
        headers=_h(token),
    )
    request_id = create.json()["id"]

    resp = await client.delete(
        f"/api/v1/users/me/join-requests/{request_id}",
        headers=_h(token),
    )
    assert resp.status_code == 204, resp.text


@pytest.mark.asyncio
async def test_cancel_join_request_forbidden_not_owner(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    await _make_invite(session, s["trip_id"], code="SECRET1234567890")

    stranger = User(email="stranger@joinreq.com", display_name="Stranger", password_hash="hash")
    session.add(stranger)
    await session.commit()
    token = create_access_token(stranger.id, stranger.email)

    create = await client.post(
        "/api/v1/trips/join-requests",
        json={"invite_code": "SECRET1234567890"},
        headers=_h(token),
    )
    request_id = create.json()["id"]

    # Try to cancel as the owner (not the requester)
    resp = await client.delete(
        f"/api/v1/users/me/join-requests/{request_id}",
        headers=_h(s['tokens']['owner']),
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_list_join_requests_for_trip_owner(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    await _make_invite(session, s["trip_id"], code="SECRET1234567890")

    stranger = User(email="stranger@joinreq.com", display_name="Stranger", password_hash="hash")
    session.add(stranger)
    await session.commit()
    token = create_access_token(stranger.id, stranger.email)

    await client.post(
        "/api/v1/trips/join-requests",
        json={"invite_code": "SECRET1234567890"},
        headers=_h(token),
    )

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/join-requests",
        headers=_h(s['tokens']['owner']),
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert len(data) == 1
    assert data[0]["status"] == "pending"


@pytest.mark.asyncio
async def test_list_join_requests_for_trip_forbidden_editor(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/join-requests",
        headers=_h(s['tokens']['editor']),
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_approve_join_request(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    await _make_invite(session, s["trip_id"], code="SECRET1234567890")

    stranger = User(email="stranger@joinreq.com", display_name="Stranger", password_hash="hash")
    session.add(stranger)
    await session.commit()
    token = create_access_token(stranger.id, stranger.email)

    create = await client.post(
        "/api/v1/trips/join-requests",
        json={"invite_code": "SECRET1234567890"},
        headers=_h(token),
    )
    request_id = create.json()["id"]

    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/join-requests/{request_id}",
        json={"action": "approve"},
        headers=_h(s['tokens']['owner']),
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["status"] == "approved"


@pytest.mark.asyncio
async def test_reject_join_request(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    await _make_invite(session, s["trip_id"], code="SECRET1234567890")

    stranger = User(email="stranger@joinreq.com", display_name="Stranger", password_hash="hash")
    session.add(stranger)
    await session.commit()
    token = create_access_token(stranger.id, stranger.email)

    create = await client.post(
        "/api/v1/trips/join-requests",
        json={"invite_code": "SECRET1234567890"},
        headers=_h(token),
    )
    request_id = create.json()["id"]

    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/join-requests/{request_id}",
        json={"action": "reject"},
        headers=_h(s['tokens']['owner']),
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["status"] == "rejected"


@pytest.mark.asyncio
async def test_approve_join_request_not_pending(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER})
    await _make_invite(session, s["trip_id"], code="SECRET1234567890")

    stranger = User(email="stranger@joinreq.com", display_name="Stranger", password_hash="hash")
    session.add(stranger)
    await session.commit()
    token = create_access_token(stranger.id, stranger.email)

    create = await client.post(
        "/api/v1/trips/join-requests",
        json={"invite_code": "SECRET1234567890"},
        headers=_h(token),
    )
    request_id = create.json()["id"]

    # Approve first time
    await client.patch(
        f"/api/v1/trips/{s['trip_id']}/join-requests/{request_id}",
        json={"action": "approve"},
        headers=_h(s['tokens']['owner']),
    )

    # Try to approve again - should conflict (not pending)
    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/join-requests/{request_id}",
        json={"action": "approve"},
        headers=_h(s['tokens']['owner']),
    )
    assert resp.status_code == 409, resp.text
