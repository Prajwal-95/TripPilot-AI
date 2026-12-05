"""Tests for the AI Trip Story & Social Caption Generator.

Covers:
  * All three formats (instagram / whatsapp / blog) with a mocked LLM.
  * Deterministic fallback when the LLM provider fails.
  * ``shared_drive_url`` included when ``include_drive_link=True`` and omitted
    when ``False``.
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

DRIVE_URL = "https://drive.google.com/drive/folders/abc123"


async def _setup(session: AsyncSession):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("A", "B", "C", "non_member"):
        u = User(email=f"{key}@story.com", display_name=f"Traveler{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["A"].id,
        title="Bengaluru Escape",
        destination="Bengaluru, India",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 3),
        shared_drive_url=DRIVE_URL,
        shared_drive_label="Trip Album",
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
        {
            "name": "Bangalore Fort",
            "start_time": "09:00",
            "duration_min": 60,
            "category": "sightseeing",
            "lat": 12.97,
            "lng": 77.59,
            "priority": "must_see",
            "notes": "Go early to beat the crowds",
        },
    )
    await it.add_activity(
        trip.id,
        day1.id,
        {
            "name": "Filter Coffee Stop",
            "start_time": "11:00",
            "duration_min": 30,
            "category": "food",
            "lat": 12.97,
            "lng": 77.59,
            "priority": "flexible",
        },
    )
    await it.add_activity(
        trip.id,
        day2.id,
        {
            "name": "Lalbagh Gardens",
            "start_time": "08:30",
            "duration_min": 90,
            "category": "nature",
            "lat": 12.95,
            "lng": 77.58,
            "priority": "must_see",
        },
    )
    await session.commit()
    return {"trip_id": trip.id, "users": users, "tokens": tokens}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


def _url(s: dict) -> str:
    return f"/api/v1/trips/{s['trip_id']}/story/generate"


class _FakeLLM:
    def __init__(self, result):
        self._result = result

    async def generate(self, *_a, **_k):
        return self._result


class _BoomLLM:
    async def generate(self, *_a, **_k):
        raise RuntimeError("offline")


# --------------------------------------------------------------------------- #
# LLM-backed generation (all 3 formats)
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_generate_instagram_with_llm(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    tags = [f"#tag{i}" for i in range(15)]
    fake = _FakeLLM(
        {
            "title": "Bengaluru Escape",
            "content": "Hook line!\n\nSlide 1: Day 1\nSlide 2: Day 2\n\n" + " ".join(tags),
            "hashtags": tags,
        }
    )
    with patch("app.services.trip_story_service.get_llm_provider", return_value=fake):
        resp = await client.post(
            _url(s),
            json={"format": "instagram", "tone": "adventurous"},
            headers=_auth("A", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["format"] == "instagram"
    assert body["tone"] == "adventurous"
    assert body["title"]
    assert "Slide 1" in body["content"]
    assert 12 <= len(body["hashtags"]) <= 15
    assert body["word_count"] > 0


@pytest.mark.asyncio
async def test_generate_whatsapp_with_llm(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    fake = _FakeLLM(
        {
            "title": "Bengaluru Escape",
            "content": f"Recap!\n\nAlbum: {DRIVE_URL}",
            "hashtags": [],
        }
    )
    with patch("app.services.trip_story_service.get_llm_provider", return_value=fake):
        resp = await client.post(
            _url(s),
            json={"format": "whatsapp", "tone": "heartfelt", "include_drive_link": True},
            headers=_auth("A", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["format"] == "whatsapp"
    assert body["tone"] == "heartfelt"
    assert DRIVE_URL in body["content"]


@pytest.mark.asyncio
async def test_generate_blog_with_llm(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    fake = _FakeLLM(
        {
            "title": "Bengaluru Escape",
            "content": "# Title\n\n## Day 1\n\nStory paragraph.",
            "hashtags": [],
        }
    )
    with patch("app.services.trip_story_service.get_llm_provider", return_value=fake):
        resp = await client.post(
            _url(s),
            json={"format": "blog", "tone": "aesthetic"},
            headers=_auth("A", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["format"] == "blog"
    assert "## " in body["content"]


# --------------------------------------------------------------------------- #
# Deterministic fallback (LLM fails)
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_fallback_whatsapp_includes_drive_and_members(
    client: AsyncClient, session: AsyncSession
):
    s = await _setup(session)
    with patch("app.services.trip_story_service.get_llm_provider", return_value=_BoomLLM()):
        resp = await client.post(
            _url(s),
            json={"format": "whatsapp", "tone": "funny", "include_drive_link": True},
            headers=_auth("A", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["format"] == "whatsapp"
    assert DRIVE_URL in body["content"]
    # Co-traveler shoutout present.
    assert "Traveler" in body["content"]
    # Must-see highlight surfaced.
    assert "Bangalore Fort" in body["content"]


@pytest.mark.asyncio
async def test_fallback_omits_drive_when_disabled(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch("app.services.trip_story_service.get_llm_provider", return_value=_BoomLLM()):
        resp = await client.post(
            _url(s),
            json={"format": "blog", "tone": "adventurous", "include_drive_link": False},
            headers=_auth("A", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["format"] == "blog"
    assert DRIVE_URL not in body["content"]
    # Blog fallback uses subheadings.
    assert "## " in body["content"]


@pytest.mark.asyncio
async def test_fallback_instagram_hashtags(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    with patch("app.services.trip_story_service.get_llm_provider", return_value=_BoomLLM()):
        resp = await client.post(
            _url(s),
            json={"format": "instagram", "tone": "adventurous"},
            headers=_auth("A", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert 12 <= len(body["hashtags"]) <= 15
    assert "Slide 1" in body["content"]


# --------------------------------------------------------------------------- #
# RBAC
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_story_rbac(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = _url(s)
    body = {"format": "instagram", "tone": "adventurous"}

    # Non-member -> 404.
    non_member = await client.post(url, json=body, headers=_auth("non_member", s["tokens"]))
    assert non_member.status_code == 404, non_member.text

    # Viewer -> 403.
    viewer = await client.post(url, json=body, headers=_auth("C", s["tokens"]))
    assert viewer.status_code == 403, viewer.text

    # Member (editor) -> 200.
    editor = await client.post(url, json=body, headers=_auth("B", s["tokens"]))
    assert editor.status_code == 200, editor.text