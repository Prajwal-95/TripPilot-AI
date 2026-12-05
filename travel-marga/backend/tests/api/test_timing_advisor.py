"""Tests for the AI "Golden Hour & Crowd-Beat" Smart Timing Advisor.

Covers:
  * Analyzing a day's stops with a mocked LLM (structure + id preservation).
  * Deterministic offline fallback (outdoor/fort/beach stops -> golden-hour /
    morning slots with golden-hour picks; indoor/cafe stops -> midday, with
    midday heat warnings for outdoor stops).
  * In-memory caching (one LLM call for repeated identical requests).
  * RBAC gating (non-member -> 404, viewer -> 403, member -> 200) and a
    missing-day -> 404.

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
    from app.services import timing_advisor_service as mod

    mod._CACHE.clear()
    yield
    mod._CACHE.clear()


async def _setup(session: AsyncSession, *, destination: str = "Goa, India"):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("A", "B", "C", "non_member"):
        u = User(email=f"{key}@timing.com", display_name=f"Traveler{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["A"].id,
        title="Timing Trip",
        destination=destination,
        start_date=date(2026, 8, 1),
        end_date=date(2026, 8, 3),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["A"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["B"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["C"].id, role=MemberRole.VIEWER))

    it = ItineraryService(session)
    version = await it.create_version(trip.id)
    day1 = await it.add_day(version.id, date_str="2026-08-01", theme="Coastal Highlights")
    await it.add_activity(
        trip.id,
        day1.id,
        {"name": "Fort Aguada", "start_time": "13:00", "duration_min": 60, "category": "sightseeing", "location_name": "Sinquerim"},
    )
    await it.add_activity(
        trip.id,
        day1.id,
        {"name": "Calangute Beach", "start_time": "14:00", "duration_min": 90, "category": "nature", "location_name": "Calangute"},
    )
    await it.add_activity(
        trip.id,
        day1.id,
        {"name": "Goa State Museum", "start_time": "15:00", "duration_min": 60, "category": "culture", "location_name": "Panaji"},
    )
    await it.add_activity(
        trip.id,
        day1.id,
        {"name": "Cafe Coffee Day", "start_time": "16:00", "duration_min": 45, "category": "food", "location_name": "Panaji"},
    )
    await session.commit()
    return {"trip_id": trip.id, "users": users, "tokens": tokens, "day1_id": day1.id}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


def _url(s: dict) -> str:
    return f"/api/v1/trips/{s['trip_id']}/timing-advisor/analyze"


class _FakeLLM:
    def __init__(self, result):
        self._result = result

    async def generate(self, *_a, **_k):
        return self._result


class _BoomLLM:
    async def generate(self, *_a, **_k):
        raise RuntimeError("offline")


_LLM_ANALYSIS = {
    "golden_hour_window": "05:30 PM – 06:15 PM",
    "morning_golden_hour_window": "06:15 AM – 07:00 AM",
    "headline_insight": "Move Fort Aguada to 5:15 PM for sunset golden hour.",
    "stop_insights": [
        {
            "activity_id": "act_fort",
            "title": "Fort Aguada",
            "current_slot": "13:00 – 14:00",
            "recommended_slot": "05:15 PM – 06:15 PM",
            "crowd_level": "peak",
            "heat_risk": "moderate",
            "is_golden_hour_pick": True,
            "tip": "Best sunset lighting at 5:45 PM.",
        }
    ],
    "optimized_activities": [
        {"activity_id": "act_fort", "start_time": "17:15", "end_time": "18:15"},
    ],
}


# --------------------------------------------------------------------------- #
# LLM-backed analysis
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_analyze_with_llm(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    # Patch the activity ids the mocked LLM references by rewriting them to real ids.
    with patch(
        "app.services.timing_advisor_service.get_llm_provider",
        return_value=_FakeLLM(_LLM_ANALYSIS),
    ):
        resp = await client.post(_url(s), json={"day_number": 1}, headers=_auth("A", s["tokens"]))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["source"] == "llm"
    assert body["day_number"] == 1
    assert body["golden_hour_window"]
    assert body["morning_golden_hour_window"]
    assert body["headline_insight"]
    # An insight exists for every activity on the day (LLM omitted 3 -> filled).
    assert len(body["stop_insights"]) == 4
    # Optimized activities preserve every activity id + required fields.
    opt_ids = {a["id"] for a in body["optimized_activities"]}
    assert len(opt_ids) == 4
    for a in body["optimized_activities"]:
        assert set(a) >= {"id", "title", "start_time", "end_time", "priority", "lat", "lng", "notes"}


# --------------------------------------------------------------------------- #
# Deterministic fallback
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_fallback_golden_hour_and_midday(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.timing_advisor_service.get_llm_provider", return_value=_BoomLLM()
    ):
        resp = await client.post(_url(s), json={"day_number": 1}, headers=_auth("A", s["tokens"]))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["source"] == "fallback"
    assert body["golden_hour_window"] and body["morning_golden_hour_window"]
    assert body["headline_insight"]

    by_title = {i["title"]: i for i in body["stop_insights"]}
    # Outdoor fort + beach are golden-hour picks with sunset/peak classification.
    assert by_title["Fort Aguada"]["is_golden_hour_pick"] is True
    assert by_title["Calangute Beach"]["is_golden_hour_pick"] is True
    assert by_title["Fort Aguada"]["crowd_level"] in ("moderate", "peak")
    # Indoor museum + cafe are NOT golden-hour picks and are midday.
    assert by_title["Goa State Museum"]["is_golden_hour_pick"] is False
    assert by_title["Cafe Coffee Day"]["is_golden_hour_pick"] is False
    # Every stop has a current + recommended slot.
    for i in body["stop_insights"]:
        assert i["current_slot"] and i["recommended_slot"]
        assert i["crowd_level"] in ("low", "moderate", "peak")
        assert i["heat_risk"] in ("low", "moderate", "high")

    # Optimized plan keeps all four activities with valid HH:MM slots.
    assert len(body["optimized_activities"]) == 4
    for a in body["optimized_activities"]:
        assert len(a["start_time"]) == 5 and a["start_time"][2] == ":"


@pytest.mark.asyncio
async def test_fallback_invalid_llm_json(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch(
        "app.services.timing_advisor_service.get_llm_provider",
        return_value=_FakeLLM({"garbage": True}),
    ):
        resp = await client.post(_url(s), json={"day_number": 1}, headers=_auth("A", s["tokens"]))
    assert resp.status_code == 200, resp.text
    assert resp.json()["source"] == "fallback"


@pytest.mark.asyncio
async def test_day_not_found(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    resp = await client.post(_url(s), json={"day_number": 9}, headers=_auth("A", s["tokens"]))
    assert resp.status_code == 404, resp.text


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
            return _LLM_ANALYSIS

    with patch(
        "app.services.timing_advisor_service.get_llm_provider", return_value=_CountingLLM()
    ):
        r1 = await client.post(_url(s), json={"day_number": 1}, headers=_auth("A", s["tokens"]))
        r2 = await client.post(_url(s), json={"day_number": 1}, headers=_auth("A", s["tokens"]))
    assert r1.status_code == 200 and r2.status_code == 200
    # Second identical request served from cache -> LLM invoked once.
    assert calls["n"] == 1


# --------------------------------------------------------------------------- #
# RBAC
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_timing_advisor_rbac(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = _url(s)
    body = {"day_number": 1}

    # Non-member -> 404.
    non_member = await client.post(url, json=body, headers=_auth("non_member", s["tokens"]))
    assert non_member.status_code == 404, non_member.text

    # Viewer -> 403.
    viewer = await client.post(url, json=body, headers=_auth("C", s["tokens"]))
    assert viewer.status_code == 403, viewer.text

    # Member (editor) -> 200.
    editor = await client.post(url, json=body, headers=_auth("B", s["tokens"]))
    assert editor.status_code == 200, editor.text