"""Tests for the AI Smart Packing List & Shared Group Checklist
(/api/v1/trips/{id}/packing, /packing/generate, /packing/{item_id}).

Membership is enforced by ``require_role("member")`` (SQLAlchemy primary).
owner/editor pass, viewer -> 403, non-member -> 404.
"""

from __future__ import annotations

from datetime import date
from unittest.mock import patch

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


async def _setup(session: AsyncSession):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("A", "B", "C", "non_member"):
        u = User(email=f"{key}@pack2.com", display_name=f"User{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["A"].id,
        title="Packing Trip",
        destination="Goa",
        start_date=date(2026, 11, 1),
        end_date=date(2026, 11, 5),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["A"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["B"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["C"].id, role=MemberRole.VIEWER))

    # Itinerary + one activity so the AI generator has some context.
    from app.services.itinerary_service import ItineraryService

    it = ItineraryService(session)
    version = await it.create_version(trip.id)
    day = await it.add_day(version.id, date_str="2026-11-02", theme="Beach")
    await it.add_activity(trip.id, day.id, {"name": "Snorkeling at the beach"})
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


def _base(s: dict) -> str:
    return f"/api/v1/trips/{s['trip_id']}/packing"


class _FakeLLM:
    def __init__(self, payload):
        self._payload = payload

    async def generate(self, system_prompt: str, user_prompt: str):
        return self._payload


@pytest.mark.asyncio
async def test_generate_list(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    fake = _FakeLLM(
        {
            "personal": [
                {"category": "clothing", "item_name": "Linen shirts", "quantity": 3},
                {"category": "electronics", "item_name": "Charger", "quantity": 1},
            ],
            "group": [
                {"category": "group_gear", "item_name": "First-aid kit", "quantity": 1},
            ],
        }
    )
    with patch("app.services.trip_packing_service.get_llm_provider", return_value=fake):
        resp = await client.post(f"{_base(s)}/generate", headers=_auth("A", s["tokens"]))
    assert resp.status_code == 201, resp.text
    body = resp.json()
    names = {i["item_name"] for i in body["personal_items"]}
    assert "Linen shirts" in names
    assert any(i["item_name"] == "First-aid kit" for i in body["group_items"])


@pytest.mark.asyncio
async def test_generate_fallback_when_llm_fails(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)

    class _Boom:
        async def generate(self, *_a, **_k):
            raise RuntimeError("provider down")

    with patch("app.services.trip_packing_service.get_llm_provider", return_value=_Boom()):
        resp = await client.post(f"{_base(s)}/generate", headers=_auth("A", s["tokens"]))
    assert resp.status_code == 201, resp.text
    body = resp.json()
    # Fallback yields a healthy list (>=15 personal, 4-6 group).
    assert len(body["personal_items"]) >= 15
    assert 4 <= len(body["group_items"]) <= 6


@pytest.mark.asyncio
async def test_generate_avoids_duplicates(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    # Pre-add an item the generator would also produce.
    await client.post(
        _base(s),
        json={"item_name": "Sunscreen", "category": "toiletries", "scope": "personal"},
        headers=_auth("A", s["tokens"]),
    )

    class _Boom:
        async def generate(self, *_a, **_k):
            raise RuntimeError("down")

    with patch("app.services.trip_packing_service.get_llm_provider", return_value=_Boom()):
        resp = await client.post(f"{_base(s)}/generate", headers=_auth("A", s["tokens"]))
    body = resp.json()
    sunscreen = [i for i in body["personal_items"] if i["item_name"] == "Sunscreen"]
    assert sunscreen == []  # not duplicated


@pytest.mark.asyncio
async def test_manual_add_and_list(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    add = await client.post(
        _base(s),
        json={"item_name": "Passport", "category": "documents", "quantity": 1, "scope": "personal"},
        headers=_auth("A", s["tokens"]),
    )
    assert add.status_code == 201, add.text

    listing = await client.get(_base(s), headers=_auth("A", s["tokens"]))
    assert listing.status_code == 200, listing.text
    body = listing.json()
    assert any(i["item_name"] == "Passport" for i in body["personal_items"])


@pytest.mark.asyncio
async def test_personal_privacy_isolation(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    # A adds a personal item.
    await client.post(
        _base(s),
        json={"item_name": "A secret item", "category": "essentials", "scope": "personal"},
        headers=_auth("A", s["tokens"]),
    )
    # B must NOT see A's personal item.
    listing = await client.get(_base(s), headers=_auth("B", s["tokens"]))
    assert listing.status_code == 200, listing.text
    names = {i["item_name"] for i in listing.json()["personal_items"]}
    assert "A secret item" not in names


@pytest.mark.asyncio
async def test_group_item_claim_and_unclaim(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    add = await client.post(
        _base(s),
        json={"item_name": "Board games", "category": "group_gear", "scope": "group"},
        headers=_auth("A", s["tokens"]),
    )
    item_id = add.json()["id"]
    url = f"{_base(s)}/{item_id}"

    # B claims it.
    claim = await client.patch(url, json={"claim": True}, headers=_auth("B", s["tokens"]))
    assert claim.status_code == 200, claim.text
    body = claim.json()
    assert body["claimed_by_id"] == s["users"]["B"].id
    assert body["claimed_by_name"] == "UserB"

    # Group item visible to A with the claim reflected.
    listing = await client.get(_base(s), headers=_auth("A", s["tokens"]))
    group = {i["id"]: i for i in listing.json()["group_items"]}
    assert group[item_id]["claimed_by_id"] == s["users"]["B"].id

    # B unclaims.
    unclaim = await client.patch(url, json={"claim": False}, headers=_auth("B", s["tokens"]))
    assert unclaim.status_code == 200, unclaim.text
    assert unclaim.json()["claimed_by_id"] is None


@pytest.mark.asyncio
async def test_toggle_packed_and_quantity(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    add = await client.post(
        _base(s),
        json={"item_name": "Towel", "category": "essentials", "scope": "personal"},
        headers=_auth("A", s["tokens"]),
    )
    item_id = add.json()["id"]
    url = f"{_base(s)}/{item_id}"

    patch = await client.patch(
        url, json={"is_packed": True, "quantity": 2}, headers=_auth("A", s["tokens"])
    )
    assert patch.status_code == 200, patch.text
    body = patch.json()
    assert body["is_packed"] is True and body["quantity"] == 2


@pytest.mark.asyncio
async def test_delete_permissions(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    # A (owner) can delete B's group item.
    add = await client.post(
        _base(s),
        json={"item_name": "Trip speaker", "category": "group_gear", "scope": "group"},
        headers=_auth("B", s["tokens"]),
    )
    item_id = add.json()["id"]
    url = f"{_base(s)}/{item_id}"

    # C (viewer) cannot even reach the handler (403).
    forbidden = await client.delete(url, headers=_auth("C", s["tokens"]))
    assert forbidden.status_code == 403, forbidden.text

    # Owner A deletes it -> 204.
    ok = await client.delete(url, headers=_auth("A", s["tokens"]))
    assert ok.status_code == 204, ok.text


@pytest.mark.asyncio
async def test_rbac_gating(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    base = _base(s)

    ok = await client.get(base, headers=_auth("A", s["tokens"]))
    assert ok.status_code == 200, ok.text

    forbidden = await client.get(base, headers=_auth("C", s["tokens"]))
    assert forbidden.status_code == 403, forbidden.text

    missing = await client.get(base, headers=_auth("non_member", s["tokens"]))
    assert missing.status_code == 404, missing.text

    viewer_add = await client.post(
        base,
        json={"item_name": "X", "category": "essentials", "scope": "personal"},
        headers=_auth("C", s["tokens"]),
    )
    assert viewer_add.status_code == 403, viewer_add.text