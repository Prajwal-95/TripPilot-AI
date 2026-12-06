"""Tests for the verified traveler profile endpoints (``/api/v1/profiles``).

These lock in the live-Supabase contract:

* There is **no** ``public.users`` table. Identity (``id``, ``email`` and a
  fallback ``display_name``) comes from the verified JWT / ``current_user``.
* ``GET /profiles/me`` and ``PUT /profiles/me`` read identity from
  ``current_user`` and only touch ``traveler_profiles`` — they never query
  ``users`` (so they work even when no ``users`` row exists).
* If ``traveler_profiles`` has not been created yet, the endpoints catch the
  ``ProgrammingError`` and return a clean default profile (``200 OK``) instead
  of crashing with a ``500``.
"""

from __future__ import annotations

import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models import Base as ModelsBase


def _token(*, email: str, display_name: str | None = None, user_id: str | None = None) -> tuple[str, dict[str, str]]:
    uid = user_id or str(uuid.uuid4())
    claims: dict[str, object] = {}
    if display_name is not None:
        claims["display_name"] = display_name
    token = create_access_token(uid, email, extra_claims=claims or None)
    return uid, {"Authorization": f"Bearer {token}"}


# --------------------------------------------------------------------------- #
# Happy path — identity from current_user, persisted in traveler_profiles
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_get_me_uses_current_user_without_users_row(client: AsyncClient):
    """A brand-new identity with NO users row still gets a 200 default profile."""
    uid, headers = _token(email="solo@example.com", display_name="Solo Traveler")

    res = await client.get("/api/v1/profiles/me", headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["user_id"] == uid
    assert body["display_name"] == "Solo Traveler"
    assert body["trust_badges"]["email_verified"] is True
    assert body["travel_styles"] == []
    assert body["languages"] == []
    # Extended fields are present (default null).
    assert body["emergency_contact_name"] is None
    assert body["emergency_contact_phone"] is None


@pytest.mark.asyncio
async def test_get_me_display_name_falls_back_to_email(client: AsyncClient):
    uid, headers = _token(email="fallback@example.com")  # no display_name claim
    res = await client.get("/api/v1/profiles/me", headers=headers)
    assert res.status_code == 200, res.text
    assert res.json()["display_name"] == "fallback"


@pytest.mark.asyncio
async def test_put_me_persists_extended_profile(client: AsyncClient, session: AsyncSession):
    uid, headers = _token(email="edit@example.com", display_name="Editor")

    # First read auto-creates the row.
    first = await client.get("/api/v1/profiles/me", headers=headers)
    assert first.status_code == 200, first.text

    res = await client.put(
        "/api/v1/profiles/me",
        json={
            "display_name": "Editor Updated",
            "avatar_url": "https://cdn.example.com/me.png",
            "bio": "Slow traveler & foodie",
            "home_city": "Goa, India",
            "gender": "prefer_not_to_say",
            "travel_styles": ["Backpacking", "Cultural"],
            "languages": ["English", "Hindi"],
            "emergency_contact_name": "Alex",
            "emergency_contact_phone": "+91 98765 43210",
        },
        headers=headers,
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["display_name"] == "Editor Updated"
    assert body["avatar_url"] == "https://cdn.example.com/me.png"
    assert body["home_city"] == "Goa, India"
    assert "Backpacking" in body["travel_styles"]
    assert body["emergency_contact_name"] == "Alex"
    assert body["emergency_contact_phone"] == "+91 98765 43210"

    # A second GET reflects the persisted values.
    again = await client.get("/api/v1/profiles/me", headers=headers)
    assert again.status_code == 200, again.text
    assert again.json()["home_city"] == "Goa, India"


@pytest.mark.asyncio
async def test_put_me_updates_avatar_only(client: AsyncClient):
    """Photo upload path: PUT with only avatar_url keeps the user on the page."""
    uid, headers = _token(email="photo@example.com", display_name="Photo User")
    await client.get("/api/v1/profiles/me", headers=headers)

    res = await client.put(
        "/api/v1/profiles/me",
        json={"avatar_url": "https://cdn.example.com/avatar.jpg"},
        headers=headers,
    )
    assert res.status_code == 200, res.text
    assert res.json()["avatar_url"] == "https://cdn.example.com/avatar.jpg"


@pytest.mark.asyncio
async def test_put_me_data_uri_avatar_round_trips(client: AsyncClient):
    """A compressed ``data:image/jpeg;base64,...`` avatar persists intact.

    The JWT carries NO avatar (``current_user.avatar_url`` is ``None``), so the
    stored ``traveler_profiles.avatar_url`` must win and be returned verbatim on
    a subsequent GET — no truncation, no 422, no loss after navigating away.
    """
    _uid, headers = _token(email="datauri@example.com", display_name="Data URI User")
    # A >1000-char base64 payload (larger than the old String(1000) cap).
    base64_blob = "A" * 2048
    data_uri = f"data:image/jpeg;base64,{base64_blob}"
    assert len(data_uri) > 1000

    # First read auto-creates the row with avatar_url = None (JWT has none).
    first = await client.get("/api/v1/profiles/me", headers=headers)
    assert first.status_code == 200, first.text
    assert first.json()["avatar_url"] is None

    put = await client.put(
        "/api/v1/profiles/me",
        json={"avatar_url": data_uri},
        headers=headers,
    )
    assert put.status_code == 200, put.text
    assert put.json()["avatar_url"] == data_uri

    # A fresh GET (as happens after navigating away and back) returns it intact.
    again = await client.get("/api/v1/profiles/me", headers=headers)
    assert again.status_code == 200, again.text
    assert again.json()["avatar_url"] == data_uri


@pytest.mark.asyncio
async def test_put_me_keeps_avatar_when_saving_other_fields(client: AsyncClient):
    """Saving other fields must NOT overwrite an existing avatar with null."""
    _uid, headers = _token(email="keepavatar@example.com", display_name="Keep Avatar")
    data_uri = "data:image/webp;base64," + ("B" * 1500)
    await client.put("/api/v1/profiles/me", json={"avatar_url": data_uri}, headers=headers)

    # Save profile fields WITHOUT avatar_url (key omitted → exclude_unset).
    res = await client.put(
        "/api/v1/profiles/me",
        json={"bio": "Updated bio", "home_city": "Paris, France"},
        headers=headers,
    )
    assert res.status_code == 200, res.text
    assert res.json()["avatar_url"] == data_uri
    assert res.json()["bio"] == "Updated bio"


# --------------------------------------------------------------------------- #
# Graceful degradation — traveler_profiles missing → 200, never 500
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_get_me_graceful_when_table_missing(client: AsyncClient, _shared_engine):
    uid, headers = _token(email="notable@example.com", display_name="No Table")

    async with _shared_engine.begin() as conn:
        await conn.execute(text('DROP TABLE IF EXISTS "traveler_profiles" CASCADE'))
    try:
        res = await client.get("/api/v1/profiles/me", headers=headers)
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["user_id"] == uid
        assert body["display_name"] == "No Table"
        assert body["trust_badges"]["email_verified"] is True
    finally:
        async with _shared_engine.begin() as conn:
            await conn.run_sync(ModelsBase.metadata.create_all)


@pytest.mark.asyncio
async def test_put_me_graceful_when_table_missing(client: AsyncClient, _shared_engine):
    uid, headers = _token(email="notable2@example.com", display_name="No Table 2")

    async with _shared_engine.begin() as conn:
        await conn.execute(text('DROP TABLE IF EXISTS "traveler_profiles" CASCADE'))
    try:
        res = await client.put(
            "/api/v1/profiles/me",
            json={"bio": "should not crash"},
            headers=headers,
        )
        assert res.status_code == 200, res.text
        assert res.json()["user_id"] == uid
    finally:
        async with _shared_engine.begin() as conn:
            await conn.run_sync(ModelsBase.metadata.create_all)