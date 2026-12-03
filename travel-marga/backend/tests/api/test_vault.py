"""Document vault API tests: CRUD for /api/v1/trips/{trip_id}/vault/*."""

from __future__ import annotations

import uuid
from datetime import date
from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.document_vault import DocumentType, DocumentVault
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _setup_trip(session: AsyncSession, roles: dict[str, MemberRole]):
    users = {}
    tokens = {}
    suffix = uuid.uuid4().hex[:8]
    for role_name, role in roles.items():
        u = User(email=f"{role_name}-{suffix}@vault.com", display_name=role_name.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[role_name] = u
        tokens[role_name] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Vault Trip",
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
async def test_create_document(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/vault",
        json={
            "document_type": "passport",
            "title": "My Passport",
            "document_number": "A12345678",
            "file_url": "https://cdn.travel-marga.ai/docs/passport.pdf",
            "file_size_bytes": 102400,
            "mime_type": "application/pdf",
            "is_shared_with_trip": True,
            "expires_at": "2027-12-31",
            "notes": "Valid until 2027",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["id"]
    assert data["title"] == "My Passport"
    assert data["document_type"] == "passport"
    assert data["document_number_masked"].endswith("5678")
    assert data["is_shared_with_trip"] is True


@pytest.mark.asyncio
async def test_create_document_forbidden_for_viewer(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.post(
        f"/api/v1/trips/{s['trip_id']}/vault",
        json={
            "document_type": "passport",
            "title": "My Passport",
            "file_url": "https://cdn.travel-marga.ai/docs/passport.pdf",
        },
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403, resp.text


@pytest.mark.asyncio
async def test_list_documents(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    await client.post(
        f"/api/v1/trips/{s['trip_id']}/vault",
        json={
            "document_type": "passport",
            "title": "My Passport",
            "file_url": "https://cdn.travel-marga.ai/docs/passport.pdf",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/vault",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["count"] == 1
    assert len(data["items"]) == 1


@pytest.mark.asyncio
async def test_get_document(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/vault",
        json={
            "document_type": "passport",
            "title": "My Passport",
            "file_url": "https://cdn.travel-marga.ai/docs/passport.pdf",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    doc_id = create.json()["id"]

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/vault/{doc_id}",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["id"] == doc_id
    assert data["title"] == "My Passport"


@pytest.mark.asyncio
async def test_get_document_not_found(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "viewer": MemberRole.VIEWER})
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/vault/00000000-0000-0000-0000-000000000000",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 404, resp.text


@pytest.mark.asyncio
async def test_update_document(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/vault",
        json={
            "document_type": "passport",
            "title": "My Passport",
            "file_url": "https://cdn.travel-marga.ai/docs/passport.pdf",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    doc_id = create.json()["id"]

    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/vault/{doc_id}",
        json={"title": "Updated Passport", "notes": "Renewed"},
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["title"] == "Updated Passport"
    assert data["notes"] == "Renewed"


@pytest.mark.asyncio
async def test_delete_document(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR})
    create = await client.post(
        f"/api/v1/trips/{s['trip_id']}/vault",
        json={
            "document_type": "passport",
            "title": "My Passport",
            "file_url": "https://cdn.travel-marga.ai/docs/passport.pdf",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    doc_id = create.json()["id"]

    resp = await client.delete(
        f"/api/v1/trips/{s['trip_id']}/vault/{doc_id}",
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["ok"] is True
    assert data["deleted"] is True


@pytest.mark.asyncio
async def test_list_documents_shared_only(client: AsyncClient, session: AsyncSession):
    s = await _setup_trip(session, {"owner": MemberRole.OWNER, "editor": MemberRole.EDITOR, "viewer": MemberRole.VIEWER})
    await client.post(
        f"/api/v1/trips/{s['trip_id']}/vault",
        json={
            "document_type": "passport",
            "title": "Shared Doc",
            "file_url": "https://cdn.travel-marga.ai/docs/shared.pdf",
            "is_shared_with_trip": True,
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    await client.post(
        f"/api/v1/trips/{s['trip_id']}/vault",
        json={
            "document_type": "visa",
            "title": "Private Doc",
            "file_url": "https://cdn.travel-marga.ai/docs/private.pdf",
            "is_shared_with_trip": False,
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )

    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/vault?shared_only=true",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["count"] == 1
    assert data["items"][0]["title"] == "Shared Doc"
