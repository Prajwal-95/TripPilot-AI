"""Tests for the AI Local Scam, Etiquette & Safety Briefing.

Covers:
  * Structured briefing generation with a mocked LLM (4 sections).
  * Deterministic offline fallback when the LLM provider fails.
  * Auto-selecting ``ladies_only`` focus when ``trip.group_preference ==
    "ladies_only"`` (read from the ``preferences`` JSON — zero migrations).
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
    """The service caches in-memory by (destination, focus); isolate tests."""
    from app.services import safety_briefing_service as mod

    mod._CACHE.clear()
    yield
    mod._CACHE.clear()


async def _setup(session: AsyncSession, *, group_preference: str = "both", destination: str = "Bengaluru, India"):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("A", "B", "C", "non_member"):
        u = User(email=f"{key}@briefing.com", display_name=f"Traveler{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["A"].id,
        title="Safety Briefing Trip",
        destination=destination,
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 3),
        preferences={"group_preference": group_preference},
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["A"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["B"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["C"].id, role=MemberRole.VIEWER))

    it = ItineraryService(session)
    version = await it.create_version(trip.id)
    day1 = await it.add_day(version.id, date_str="2026-07-01", theme="City Highlights")
    await it.add_activity(
        trip.id,
        day1.id,
        {"name": "Temple Visit", "start_time": "09:00", "duration_min": 60, "category": "culture"},
    )
    await it.add_activity(
        trip.id,
        day1.id,
        {"name": "Spice Market", "start_time": "11:00", "duration_min": 45, "category": "shopping"},
    )
    await session.commit()
    return {"trip_id": trip.id, "users": users, "tokens": tokens}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


def _url(s: dict) -> str:
    return f"/api/v1/trips/{s['trip_id']}/safety-briefing/generate"


class _FakeLLM:
    def __init__(self, result):
        self._result = result

    async def generate(self, *_a, **_k):
        return self._result


class _BoomLLM:
    async def generate(self, *_a, **_k):
        raise RuntimeError("offline")


_LLM_BRIEFING = {
    "common_scams": [
        {
            "title": "Unmetered auto",
            "how_it_works": "Driver refuses meter.",
            "how_to_avoid": "Use Uber/Ola.",
        }
    ],
    "cultural_etiquette": [{"title": "Temple dress", "detail": "Cover shoulders."}],
    "transport_and_women_safety": [{"title": "Use apps", "detail": "Share trip."}],
    "money_and_tipping": [{"title": "UPI", "detail": "Carry cash too."}],
}


# --------------------------------------------------------------------------- #
# LLM-backed generation
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_generate_with_llm(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.safety_briefing_service.get_llm_provider",
        return_value=_FakeLLM(_LLM_BRIEFING),
    ):
        resp = await client.post(
            _url(s), json={"focus": "general"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["source"] == "llm"
    assert body["focus"] == "general"
    assert body["destination"] == "Bengaluru, India"
    assert len(body["common_scams"]) >= 1
    assert body["common_scams"][0]["how_to_avoid"] == "Use Uber/Ola."
    assert body["cultural_etiquette"][0]["title"] == "Temple dress"
    assert body["transport_and_women_safety"]
    assert body["money_and_tipping"]
    assert body["ladies_only_tailored"] is False


# --------------------------------------------------------------------------- #
# Deterministic fallback
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_fallback_when_llm_fails(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.safety_briefing_service.get_llm_provider", return_value=_BoomLLM()
    ):
        resp = await client.post(
            _url(s), json={"focus": "general"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["source"] == "fallback"
    # India-aware deterministic content.
    assert 3 <= len(body["common_scams"]) <= 4
    assert 3 <= len(body["cultural_etiquette"]) <= 4
    assert 3 <= len(body["transport_and_women_safety"]) <= 4
    assert 2 <= len(body["money_and_tipping"]) <= 3
    # Each scam has the three required keys.
    for scam in body["common_scams"]:
        assert set(scam) == {"title", "how_it_works", "how_to_avoid"}


@pytest.mark.asyncio
async def test_fallback_invalid_llm_json(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    # LLM returns a dict missing required sections -> treated as invalid.
    with patch(
        "app.services.safety_briefing_service.get_llm_provider",
        return_value=_FakeLLM({"garbage": True}),
    ):
        resp = await client.post(
            _url(s), json={"focus": "general"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    assert resp.json()["source"] == "fallback"


@pytest.mark.asyncio
async def test_international_fallback(client: AsyncClient, session: AsyncSession):
    s = await _setup(session, destination="Paris, France")
    with patch(
        "app.services.safety_briefing_service.get_llm_provider", return_value=_BoomLLM()
    ):
        resp = await client.post(
            _url(s), json={"focus": "general"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["source"] == "fallback"
    # International fallback still has all sections populated.
    assert body["common_scams"] and body["money_and_tipping"]


# --------------------------------------------------------------------------- #
# Auto ladies_only focus
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_auto_ladies_only_focus(client: AsyncClient, session: AsyncSession):
    s = await _setup(session, group_preference="ladies_only")
    # No explicit focus -> auto-resolves to ladies_only.
    with patch(
        "app.services.safety_briefing_service.get_llm_provider", return_value=_BoomLLM()
    ):
        resp = await client.post(
            _url(s), json={}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["focus"] == "ladies_only"
    assert body["group_preference"] == "ladies_only"
    assert body["ladies_only_tailored"] is True
    # Tailored women's-safety tip present.
    titles = " ".join(t["title"] for t in body["transport_and_women_safety"]).lower()
    assert "ladies" in titles or "women" in titles


@pytest.mark.asyncio
async def test_explicit_focus_overrides_profile(client: AsyncClient, session: AsyncSession):
    s = await _setup(session, group_preference="ladies_only")
    with patch(
        "app.services.safety_briefing_service.get_llm_provider",
        return_value=_FakeLLM(_LLM_BRIEFING),
    ):
        resp = await client.post(
            _url(s), json={"focus": "nightlife"}, headers=_auth("A", s["tokens"])
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["focus"] == "nightlife"
    # ladies_only_tailored stays true because the group preference is ladies_only.
    assert body["ladies_only_tailored"] is True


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
            return _LLM_BRIEFING

    with patch(
        "app.services.safety_briefing_service.get_llm_provider",
        return_value=_CountingLLM(),
    ):
        r1 = await client.post(_url(s), json={"focus": "general"}, headers=_auth("A", s["tokens"]))
        r2 = await client.post(_url(s), json={"focus": "general"}, headers=_auth("A", s["tokens"]))
    assert r1.status_code == 200 and r2.status_code == 200
    # Second call served from cache -> LLM invoked only once.
    assert calls["n"] == 1


# --------------------------------------------------------------------------- #
# RBAC
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_briefing_rbac(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = _url(s)
    body = {"focus": "general"}

    # Non-member -> 404.
    non_member = await client.post(url, json=body, headers=_auth("non_member", s["tokens"]))
    assert non_member.status_code == 404, non_member.text

    # Viewer -> 403.
    viewer = await client.post(url, json=body, headers=_auth("C", s["tokens"]))
    assert viewer.status_code == 403, viewer.text

    # Member (editor) -> 200.
    editor = await client.post(url, json=body, headers=_auth("B", s["tokens"]))
    assert editor.status_code == 200, editor.text