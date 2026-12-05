"""API tests for /api/v1/trips/* - CRUD, soft-delete, membership on creation."""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession


@pytest.mark.asyncio
async def test_create_trip_adds_owner_member(client: AsyncClient, authed_user: dict):
    token = authed_user["access_token"]
    resp = await client.post(
        "/api/v1/trips",
        json={
            "title": "Summer in Tokyo",
            "destination": "Tokyo, Japan",
            "start_date": "2026-07-01",
            "end_date": "2026-07-10",
            "travelers": 2,
            "budget_minor": 500000,
            "currency": "USD",
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["title"] == "Summer in Tokyo"
    assert data["destination"] == "Tokyo, Japan"

    trip_id = data["id"]
    # Check members list - creator must be owner
    members_resp = await client.get(
        f"/api/v1/trips/{trip_id}/members",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert members_resp.status_code == 200
    members = members_resp.json()
    assert len(members) == 1
    assert members[0]["role"] == "owner"


@pytest.mark.asyncio
async def test_list_trips_only_returns_user_trips(client: AsyncClient, authed_user: dict):
    token = authed_user["access_token"]
    # Create trip
    await client.post(
        "/api/v1/trips",
        json={
            "title": "My Trip",
            "destination": "Paris",
            "start_date": "2026-08-01",
            "end_date": "2026-08-05",
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    resp = await client.get("/api/v1/trips", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 1
    assert len(data["items"]) == 1
    assert data["items"][0]["title"] == "My Trip"


@pytest.mark.asyncio
async def test_soft_delete_trip_removes_from_list(client: AsyncClient, authed_user: dict):
    token = authed_user["access_token"]
    create_res = await client.post(
        "/api/v1/trips",
        json={
            "title": "To Delete",
            "destination": "Berlin",
            "start_date": "2026-09-01",
            "end_date": "2026-09-05",
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    trip_id = create_res.json()["id"]

    # Soft delete
    del_res = await client.delete(
        f"/api/v1/trips/{trip_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert del_res.status_code == 204

    # Getting deleted trip returns 404
    get_res = await client.get(
        f"/api/v1/trips/{trip_id}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert get_res.status_code == 404

    # Listing trips excludes deleted
    list_res = await client.get("/api/v1/trips", headers={"Authorization": f"Bearer {token}"})
    assert list_res.json()["total"] == 0
    assert len(list_res.json()["items"]) == 0


@pytest.mark.asyncio
async def test_trip_validation_end_before_start(client: AsyncClient, authed_user: dict):
    """FR-TRIP-1: end_date before start_date is rejected."""
    token = authed_user["access_token"]
    resp = await client.post(
        "/api/v1/trips",
        json={
            "title": "Bad Trip",
            "destination": "Rome",
            "start_date": "2026-07-10",
            "end_date": "2026-07-01",
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_trip_validation_more_than_21_days(client: AsyncClient, authed_user: dict):
    """FR-TRIP-1: trips longer than 21 days are rejected."""
    token = authed_user["access_token"]
    resp = await client.post(
        "/api/v1/trips",
        json={
            "title": "Long Trip",
            "destination": "Rome",
            "start_date": "2026-07-01",
            "end_date": "2026-08-01",  # 31 days
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_trip_validation_budget_must_be_positive(client: AsyncClient, authed_user: dict):
    """FR-TRIP-1: budget_minor <= 0 is rejected."""
    token = authed_user["access_token"]
    resp = await client.post(
        "/api/v1/trips",
        json={
            "title": "Cheap Trip",
            "destination": "Rome",
            "start_date": "2026-07-01",
            "end_date": "2026-07-05",
            "budget_minor": 0,
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_trip_validation_bad_preferences(client: AsyncClient, authed_user: dict):
    """FR-TRIP-1: invalid preference values are rejected."""
    token = authed_user["access_token"]
    resp = await client.post(
        "/api/v1/trips",
        json={
            "title": "Pref Trip",
            "destination": "Rome",
            "start_date": "2026-07-01",
            "end_date": "2026-07-05",
            "preferences": {"budget_level": "extreme"},
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_trip_creation_is_atomic_owner_membership(
    client: AsyncClient, session: AsyncSession, authed_user: dict, monkeypatch
):
    """If member creation fails, no orphan trip is left behind."""
    token = authed_user["access_token"]

    # Patch MemberService.add_member to raise after the trip is flushed.
    from app.services.member_service import MemberService

    original_add = MemberService.add_member

    async def _boom(*args, **kwargs):
        raise RuntimeError("simulated failure")

    monkeypatch.setattr(MemberService, "add_member", _boom)

    # ASGITransport re-raises server exceptions; the trip must be rolled back.
    with pytest.raises(RuntimeError, match="simulated failure"):
        await client.post(
            "/api/v1/trips",
            json={
                "title": "Orphan Trip",
                "destination": "Rome",
                "start_date": "2026-07-01",
                "end_date": "2026-07-05",
            },
            headers={"Authorization": f"Bearer {token}"},
        )

    # Restore and verify no trip rows exist for this user.
    monkeypatch.setattr(MemberService, "add_member", original_add)
    from app.models.trips import Trip

    result = await session.execute(select(Trip).where(Trip.title == "Orphan Trip"))
    assert len(list(result.scalars().all())) == 0


@pytest.mark.asyncio
async def test_non_uuid_trip_id_returns_404_not_500(client: AsyncClient, authed_user: dict):
    """Legacy/malformed ids (e.g. stale ``trip_1796484434534`` mock ids) must
    yield a clean 404 instead of a 500 ``DataError`` from the Postgres ``uuid``
    column. Covers both the role-gated routes and the direct GET handler."""
    token = authed_user["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    for bad_id in ("trip_1796484434534", "not-a-uuid", "123"):
        # Direct GET handler (get_current_user path).
        r = await client.get(f"/api/v1/trips/{bad_id}", headers=headers)
        assert r.status_code == 404, (bad_id, r.status_code, r.text)

        # Role-gated sub-resource (require_role path).
        r2 = await client.get(f"/api/v1/trips/{bad_id}/members", headers=headers)
        assert r2.status_code == 404, (bad_id, r2.status_code, r2.text)


@pytest.mark.asyncio
async def test_valid_but_missing_uuid_returns_404(client: AsyncClient, authed_user: dict):
    """A well-formed UUID that does not exist returns 404 (not 500)."""
    token = authed_user["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    missing = "00000000-0000-0000-0000-000000000000"
    r = await client.get(f"/api/v1/trips/{missing}", headers=headers)
    assert r.status_code == 404, r.text
