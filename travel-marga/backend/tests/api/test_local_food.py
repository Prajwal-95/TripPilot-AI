"""Tests for the AI Local Food & Must-Try Dishes Guide.

Covers:
  * Whole-trip vs. specific ``day_number`` generation with a mocked LLM.
  * Dietary filters (veg / non_veg / street_food) via the deterministic fallback.
  * Deterministic offline fallback when the LLM provider fails / returns invalid JSON.
  * In-memory caching (one LLM call for repeated identical requests).
  * RBAC gating (non-member -> 404, viewer -> 403, member -> 200).

No database migrations are needed; the feature reads existing tables only.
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
from app.services.itinerary_service import ItineraryService


@pytest.fixture(autouse=True)
def _clear_cache():
    """The service caches in-memory by (destination, day, dietary); isolate tests."""
    from app.services import local_food_service as mod

    mod._CACHE.clear()
    yield
    mod._CACHE.clear()


async def _setup(session: AsyncSession, *, destination: str = "Bengaluru, India"):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("A", "B", "C", "non_member"):
        u = User(email=f"{key}@food.com", display_name=f"Traveler{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["A"].id,
        title="Food Trip",
        destination=destination,
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 3),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["A"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["B"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["C"].id, role=MemberRole.VIEWER))

    it = ItineraryService(session)
    version = await it.create_version(trip.id)
    day1 = await it.add_day(version.id, date_str="2026-07-01", theme="City Highlights")
    day2 = await it.add_day(version.id, date_str="2026-07-02", theme="Nature & Cafes")
    await it.add_activity(
        trip.id,
        day1.id,
        {"name": "Bangalore Fort", "start_time": "09:00", "duration_min": 60, "category": "sightseeing", "location_name": "KR Market"},
    )
    await it.add_activity(
        trip.id,
        day2.id,
        {"name": "Lalbagh Gardens", "start_time": "08:30", "duration_min": 90, "category": "nature", "location_name": "Jayanagar"},
    )
    await session.commit()
    return {"trip_id": trip.id, "users": users, "tokens": tokens}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


def _url(s: dict) -> str:
    return f"/api/v1/trips/{s['trip_id']}/local-food/generate"


class _FakeLLM:
    def __init__(self, result):
        self._result = result

    async def generate(self, *_a, **_k):
        return self._result


class _BoomLLM:
    async def generate(self, *_a, **_k):
        raise RuntimeError("offline")


_LLM_GUIDE = {
    "must_try_dishes": [
        {
            "name": "Masala Dosa",
            "description": "Crisp crepe with potato filling.",
            "dietary_tag": "veg",
            "spice_level": "Medium",
            "best_time": "Breakfast",
            "estimated_price": "₹80–₹150",
        }
    ],
    "recommended_spots": [
        {
            "spot_name": "Local Diner",
            "specialty_dish": "Dosa",
            "neighborhood": "KR Market",
            "price_tier": "Budget",
            "dietary_tag": "veg",
            "why_go": "Authentic and cheap.",
        }
    ],
}


# --------------------------------------------------------------------------- #
# LLM-backed generation
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_generate_whole_trip_with_llm(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.local_food_service.get_llm_provider",
        return_value=_FakeLLM(_LLM_GUIDE),
    ):
        resp = await client.post(
            _url(s), json={"dietary": "all"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["source"] == "llm"
    assert body["day_number"] is None
    assert body["dietary"] == "all"
    assert body["must_try_dishes"][0]["name"] == "Masala Dosa"
    assert body["must_try_dishes"][0]["dietary_tag"] == "veg"
    assert body["recommended_spots"][0]["spot_name"] == "Local Diner"


@pytest.mark.asyncio
async def test_generate_specific_day_with_llm(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.local_food_service.get_llm_provider",
        return_value=_FakeLLM(_LLM_GUIDE),
    ):
        resp = await client.post(
            _url(s), json={"day_number": 2, "dietary": "veg"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["day_number"] == 2
    assert body["dietary"] == "veg"
    assert body["source"] == "llm"


# --------------------------------------------------------------------------- #
# Deterministic fallback + dietary filters
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_fallback_when_llm_fails(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.local_food_service.get_llm_provider", return_value=_BoomLLM()
    ):
        resp = await client.post(
            _url(s), json={"dietary": "all"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["source"] == "fallback"
    assert 4 <= len(body["must_try_dishes"]) <= 5
    assert 4 <= len(body["recommended_spots"]) <= 5
    for dish in body["must_try_dishes"]:
        assert set(dish) == {
            "name",
            "description",
            "dietary_tag",
            "spice_level",
            "best_time",
            "estimated_price",
        }
        assert dish["dietary_tag"] in ("veg", "non_veg", "eggetarian")
    for spot in body["recommended_spots"]:
        assert set(spot) == {
            "spot_name",
            "specialty_dish",
            "neighborhood",
            "price_tier",
            "dietary_tag",
            "why_go",
        }


@pytest.mark.asyncio
async def test_fallback_veg_only(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.local_food_service.get_llm_provider", return_value=_BoomLLM()
    ):
        resp = await client.post(
            _url(s), json={"dietary": "veg"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["dietary"] == "veg"
    # Pure-veg filter: every dish and spot is veg.
    assert all(d["dietary_tag"] == "veg" for d in body["must_try_dishes"])
    assert all(s["dietary_tag"] == "veg" for s in body["recommended_spots"])


@pytest.mark.asyncio
async def test_fallback_non_veg(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.local_food_service.get_llm_provider", return_value=_BoomLLM()
    ):
        resp = await client.post(
            _url(s), json={"dietary": "non_veg"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["dietary"] == "non_veg"
    assert any(d["dietary_tag"] == "non_veg" for d in body["must_try_dishes"])


@pytest.mark.asyncio
async def test_fallback_street_food(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.local_food_service.get_llm_provider", return_value=_BoomLLM()
    ):
        resp = await client.post(
            _url(s), json={"dietary": "street_food"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["dietary"] == "street_food"
    assert body["must_try_dishes"] and body["recommended_spots"]


@pytest.mark.asyncio
async def test_fallback_invalid_llm_json(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.local_food_service.get_llm_provider",
        return_value=_FakeLLM({"garbage": True}),
    ):
        resp = await client.post(
            _url(s), json={"dietary": "all"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    assert resp.json()["source"] == "fallback"


@pytest.mark.asyncio
async def test_international_fallback(client: AsyncClient, session: AsyncSession):
    s = await _setup(session, destination="Paris, France")
    with patch(
        "app.services.local_food_service.get_llm_provider", return_value=_BoomLLM()
    ):
        resp = await client.post(
            _url(s), json={"dietary": "all"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["source"] == "fallback"
    assert body["must_try_dishes"] and body["recommended_spots"]


# --------------------------------------------------------------------------- #
# Caching
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_cache_reused_within_ttl(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    calls = {"n": 0}

    class _CountingLLM:
        async def generate(self, *_a, **_k):
            calls["n"] += 1
            return _LLM_GUIDE

    with patch(
        "app.services.local_food_service.get_llm_provider", return_value=_CountingLLM()
    ):
        r1 = await client.post(_url(s), json={"dietary": "all"}, headers=_auth("A", s["tokens"]))
        r2 = await client.post(_url(s), json={"dietary": "all"}, headers=_auth("A", s["tokens"]))
    assert r1.status_code == 200 and r2.status_code == 200
    # Second identical request served from cache -> LLM invoked once.
    assert calls["n"] == 1


@pytest.mark.asyncio
async def test_cache_keyed_by_day_and_dietary(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    calls = {"n": 0}

    class _CountingLLM:
        async def generate(self, *_a, **_k):
            calls["n"] += 1
            return _LLM_GUIDE

    with patch(
        "app.services.local_food_service.get_llm_provider", return_value=_CountingLLM()
    ):
        await client.post(_url(s), json={"dietary": "all", "day_number": 1}, headers=_auth("A", s["tokens"]))
        await client.post(_url(s), json={"dietary": "veg", "day_number": 1}, headers=_auth("A", s["tokens"]))
        await client.post(_url(s), json={"dietary": "all", "day_number": 2}, headers=_auth("A", s["tokens"]))
    # Three distinct cache keys -> three LLM calls.
    assert calls["n"] == 3


# --------------------------------------------------------------------------- #
# RBAC
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_local_food_rbac(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = _url(s)
    body = {"dietary": "all"}

    # Non-member -> 404.
    non_member = await client.post(url, json=body, headers=_auth("non_member", s["tokens"]))
    assert non_member.status_code == 404, non_member.text

    # Viewer -> 403.
    viewer = await client.post(url, json=body, headers=_auth("C", s["tokens"]))
    assert viewer.status_code == 403, viewer.text

    # Member (editor) -> 200.
    editor = await client.post(url, json=body, headers=_auth("B", s["tokens"]))
    assert editor.status_code == 200, editor.text