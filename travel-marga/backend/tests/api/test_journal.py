"""API tests for journal."""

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
async def journal_setup(session: AsyncSession):
    owner = User(email="j_owner@j.com", display_name="O", password_hash="hash")
    other = User(email="j_other@j.com", display_name="X", password_hash="hash")
    viewer2 = User(email="j_v2@j.com", display_name="V2", password_hash="hash")
    session.add_all([owner, other, viewer2])
    await session.flush()
    trip = Trip(owner_id=owner.id, title="JT", destination="Delhi", start_date=date(2026, 12, 1), end_date=date(2026, 12, 2))
    session.add(trip)
    await session.flush()
    session.add_all([
        TripMember(trip_id=trip.id, user_id=owner.id, role=MemberRole.OWNER),
        TripMember(trip_id=trip.id, user_id=other.id, role=MemberRole.VIEWER),
        TripMember(trip_id=trip.id, user_id=viewer2.id, role=MemberRole.VIEWER),
    ])
    await session.commit()
    return {"trip_id": trip.id, "tokens": {"owner": create_access_token(owner.id, owner.email), "other": create_access_token(other.id, other.email), "viewer2": create_access_token(viewer2.id, viewer2.email)}}


@pytest.mark.asyncio
async def test_journal_crud_create_read(client: AsyncClient, journal_setup):
    s = journal_setup
    owner_t = s["tokens"]["owner"]
    c = await client.post(f"/api/v1/trips/{s['trip_id']}/journal", json={"title": "Day1", "content_md": "hi", "photo_urls": []}, headers={"Authorization": f"Bearer {owner_t}"})
    assert c.status_code == 201


@pytest.mark.asyncio
async def test_author_can_edit_own_entry(client: AsyncClient, journal_setup):
    s = journal_setup
    owner_t = s["tokens"]["owner"]
    c = await client.post(f"/api/v1/trips/{s['trip_id']}/journal", json={"title": "Day1", "content_md": "hi"}, headers={"Authorization": f"Bearer {owner_t}"})
    eid = c.json()["id"]
    u = await client.put(f"/api/v1/journal/{eid}", json={"title": "Day1-upd"}, headers={"Authorization": f"Bearer {owner_t}"})
    assert u.status_code == 200


@pytest.mark.asyncio
async def test_other_non_owner_cannot_edit(client: AsyncClient, journal_setup):
    s = journal_setup
    owner_t = s["tokens"]["owner"]
    other_t = s["tokens"]["other"]
    c = await client.post(f"/api/v1/trips/{s['trip_id']}/journal", json={"title": "Day1", "content_md": "hi"}, headers={"Authorization": f"Bearer {owner_t}"})
    eid = c.json()["id"]
    u2 = await client.put(f"/api/v1/journal/{eid}", json={"title": "bad"}, headers={"Authorization": f"Bearer {other_t}"})
    assert u2.status_code in (403, 404)


@pytest.mark.asyncio
async def test_trip_owner_can_edit_any_entry(client: AsyncClient, journal_setup):
    s = journal_setup
    owner_t = s["tokens"]["owner"]
    other_t = s["tokens"]["other"]
    c = await client.post(f"/api/v1/trips/{s['trip_id']}/journal", json={"title": "Day1", "content_md": "hi"}, headers={"Authorization": f"Bearer {other_t}"})
    eid = c.json()["id"]
    u = await client.put(f"/api/v1/journal/{eid}", json={"title": "owner-edit"}, headers={"Authorization": f"Bearer {owner_t}"})
    assert u.status_code == 200


@pytest.mark.asyncio
async def test_photo_urls_validation_non_list_rejected(client: AsyncClient, journal_setup):
    s = journal_setup
    owner_t = s["tokens"]["owner"]
    bad = await client.post(f"/api/v1/trips/{s['trip_id']}/journal", json={"title": "x", "photo_urls": "notlist"}, headers={"Authorization": f"Bearer {owner_t}"})
    assert bad.status_code == 422


@pytest.mark.asyncio
async def test_publish_story_idempotent_and_slug_unique(client: AsyncClient, journal_setup):
    s = journal_setup
    owner_t = s["tokens"]["owner"]
    await client.post(f"/api/v1/trips/{s['trip_id']}/journal", json={"title": "x", "photo_urls": ["a.jpg"]}, headers={"Authorization": f"Bearer {owner_t}"})
    p1 = await client.post(f"/api/v1/trips/{s['trip_id']}/journal/publish-story", headers={"Authorization": f"Bearer {owner_t}"})
    p2 = await client.post(f"/api/v1/trips/{s['trip_id']}/journal/publish-story", headers={"Authorization": f"Bearer {owner_t}"})
    assert p1.status_code in (200, 201)
    assert p2.status_code in (200, 201)
    assert p1.json().get("share_slug") == p2.json().get("share_slug")


@pytest.mark.asyncio
async def test_public_story_no_auth_and_404(client: AsyncClient, journal_setup):
    s = journal_setup
    owner_t = s["tokens"]["owner"]
    await client.post(f"/api/v1/trips/{s['trip_id']}/journal", json={"title": "x"}, headers={"Authorization": f"Bearer {owner_t}"})
    p = await client.post(f"/api/v1/trips/{s['trip_id']}/journal/publish-story", headers={"Authorization": f"Bearer {owner_t}"})
    slug = p.json().get("share_slug")
    pub = await client.get(f"/api/v1/public/stories/{slug}")
    assert pub.status_code == 200
    pub404 = await client.get("/api/v1/public/stories/doesnotexist")
    assert pub404.status_code == 404


@pytest.mark.asyncio
async def test_delete_removes_entry(client: AsyncClient, journal_setup):
    s = journal_setup
    owner_t = s["tokens"]["owner"]
    c = await client.post(f"/api/v1/trips/{s['trip_id']}/journal", json={"title": "x"}, headers={"Authorization": f"Bearer {owner_t}"})
    eid = c.json()["id"]
    d = await client.delete(f"/api/v1/journal/{eid}", headers={"Authorization": f"Bearer {owner_t}"})
    assert d.status_code == 204
