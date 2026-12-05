"""Tests for Adaptive GPS: live location delay detection + priority-aware
AI schedule re-organization (/api/v1/trips/{id}/live/location-ping,
/live/reorganize, /live/apply-reorganization).

Membership is enforced by ``require_role``: tracking/preview require member+
(viewer -> 403, non-member -> 404); applying requires editor+ (member/viewer ->
403, non-member -> 404).
"""

from __future__ import annotations

from datetime import date
from unittest.mock import patch

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.activities import Activity
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User
from app.services.itinerary_service import ItineraryService


async def _setup(session: AsyncSession):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("A", "B", "C", "non_member"):
        u = User(email=f"{key}@gps.com", display_name=f"User{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["A"].id,
        title="GPS Trip",
        destination="Bengaluru, India",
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
    day1 = await it.add_day(version.id, date_str="2026-07-02", theme="Day 1")
    day2 = await it.add_day(version.id, date_str="2026-07-03", theme="Day 2")
    await session.commit()
    return {"trip_id": trip.id, "users": users, "tokens": tokens, "day1": day1.id, "day2": day2.id, "svc": it}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


def _base(s: dict) -> str:
    return f"/api/v1/trips/{s['trip_id']}/live"


# --------------------------------------------------------------------------- #
# Delay detection
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_location_ping_detects_delay(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    # A stop scheduled late in the day, far from the user's current position.
    await s["svc"].add_activity(
        s["trip_id"],
        s["day1"],
        {
            "name": "Late Lookout",
            "start_time": "20:30",
            "duration_min": 60,
            "lat": 12.97,
            "lng": 77.59,
            "location_name": "Lookout, Bengaluru",
            "priority": "must_see",
        },
    )
    await session.commit()

    resp = await client.post(
        f"{_base(s)}/location-ping",
        json={
            "lat": 13.5,
            "lng": 78.5,
            "current_time_iso": "2026-07-02T20:00:00",
            "day_number": 1,
        },
        headers=_auth("A", s["tokens"]),
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["is_delayed"] is True
    assert body["delay_minutes"] > 15
    assert body["next_stop_id"]
    assert "behind" in body["reason"].lower()

    # The live location row was upserted.
    from app.models.trip_live_locations import TripLiveLocation

    row = (
        await session.execute(
            select(TripLiveLocation).where(
                TripLiveLocation.trip_id == s["trip_id"],
                TripLiveLocation.user_id == s["users"]["A"].id,
            )
        )
    ).scalar_one_or_none()
    assert row is not None
    assert row.delay_minutes > 15


@pytest.mark.asyncio
async def test_location_ping_on_track(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    await s["svc"].add_activity(
        s["trip_id"],
        s["day1"],
        {
            "name": "Nearby Cafe",
            "start_time": "20:30",
            "duration_min": 45,
            "lat": 12.97,
            "lng": 77.59,
            "location_name": "Cafe, Bengaluru",
        },
    )
    await session.commit()

    resp = await client.post(
        f"{_base(s)}/location-ping",
        json={
            "lat": 12.97,
            "lng": 77.59,
            "current_time_iso": "2026-07-02T20:00:00",
            "day_number": 1,
        },
        headers=_auth("A", s["tokens"]),
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["is_delayed"] is False
    assert body["delay_minutes"] == 0


# --------------------------------------------------------------------------- #
# Priority-aware re-organization (fallback)
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_reorganize_fallback_preserves_must_see(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    svc = s["svc"]
    must = await svc.add_activity(
        s["trip_id"], s["day1"],
        {"name": "Iconic Fort", "start_time": "18:00", "duration_min": 60, "lat": 12.97, "lng": 77.59, "priority": "must_see"},
    )
    flex = await svc.add_activity(
        s["trip_id"], s["day1"],
        {"name": "Shopping Street", "start_time": "19:00", "duration_min": 60, "lat": 12.97, "lng": 77.59, "priority": "flexible"},
    )
    opt = await svc.add_activity(
        s["trip_id"], s["day1"],
        {"name": "Minor Park", "start_time": "20:00", "duration_min": 60, "lat": 12.97, "lng": 77.59, "priority": "optional"},
    )
    opt2 = await svc.add_activity(
        s["trip_id"], s["day1"],
        {"name": "Souvenir Stall", "start_time": "21:00", "duration_min": 60, "lat": 12.97, "lng": 77.59, "priority": "optional"},
    )
    await session.commit()

    class _Boom:
        async def generate(self, *_a, **_k):
            raise RuntimeError("offline")

    with patch("app.services.live_safety_service.get_llm_provider", return_value=_Boom()):
        resp = await client.post(
            f"{_base(s)}/reorganize",
            json={
                "lat": 12.97,
                "lng": 77.59,
                "current_time_iso": "2026-07-02T18:00:00",
                "day_number": 1,
                "visited_activity_ids": [],
                "delay_minutes": 30,
            },
            headers=_auth("A", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()

    kept_ids = {a["id"] for a in body["updated_today_activities"]}
    dropped_ids = {a["id"] for a in body["dropped_activities"]}
    moved_ids = {a["id"] for a in body["moved_to_tomorrow"]}

    # must_see is preserved (kept or moved to tomorrow, never dropped).
    assert must.id in kept_ids or must.id in moved_ids
    assert must.id not in dropped_ids
    # optional stops are trimmed first (dropped before the flexible stop).
    assert opt.id in dropped_ids
    assert opt2.id in dropped_ids
    assert flex.id not in dropped_ids
    # summary mentions the reorganization.
    assert body["summary_reason"]


@pytest.mark.asyncio
async def test_reorganize_with_mocked_llm(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    svc = s["svc"]
    must = await svc.add_activity(
        s["trip_id"], s["day1"],
        {"name": "Iconic Fort", "start_time": "20:00", "duration_min": 60, "lat": 12.97, "lng": 77.59, "priority": "must_see"},
    )
    opt = await svc.add_activity(
        s["trip_id"], s["day1"],
        {"name": "Minor Park", "start_time": "21:00", "duration_min": 45, "lat": 12.97, "lng": 77.59, "priority": "optional"},
    )
    await session.commit()

    class _FakeLLM:
        async def generate(self, *_a, **_k):
            return {
                "summary_reason": "Tightened the must-see and dropped the optional park.",
                "updated_today_activities": [
                    {"id": must.id, "start_time": "20:00", "duration_min": 45, "priority": "must_see"}
                ],
                "moved_to_tomorrow": [],
                "dropped_activities": [{"id": opt.id}],
            }

    with patch("app.services.live_safety_service.get_llm_provider", return_value=_FakeLLM()):
        resp = await client.post(
            f"{_base(s)}/reorganize",
            json={
                "lat": 12.97,
                "lng": 77.59,
                "current_time_iso": "2026-07-02T20:00:00",
                "day_number": 1,
                "visited_activity_ids": [],
                "delay_minutes": 20,
            },
            headers=_auth("A", s["tokens"]),
        )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert any(a["id"] == must.id for a in body["updated_today_activities"])
    assert any(a["id"] == opt.id for a in body["dropped_activities"])


# --------------------------------------------------------------------------- #
# Apply re-organization + RBAC
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_apply_reorganization_updates_day(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    svc = s["svc"]
    a1 = await svc.add_activity(
        s["trip_id"], s["day1"],
        {"name": "Stop 1", "start_time": "09:00", "duration_min": 60, "lat": 12.97, "lng": 77.59, "priority": "must_see"},
    )
    a2 = await svc.add_activity(
        s["trip_id"], s["day1"],
        {"name": "Stop 2", "start_time": "11:00", "duration_min": 60, "lat": 12.97, "lng": 77.59, "priority": "optional"},
    )
    await session.commit()

    resp = await client.post(
        f"{_base(s)}/apply-reorganization",
        json={
            "day_number": 1,
            "updated_today_activities": [
                {"id": a2.id, "start_time": "10:15", "duration_min": 45, "priority": "optional"}
            ],
            "moved_to_tomorrow": [],
        },
        headers=_auth("B", s["tokens"]),  # editor
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["applied"] is True

    refreshed = await session.get(Activity, a2.id, populate_existing=True)
    assert refreshed is not None
    assert refreshed.start_time == "10:15"
    assert refreshed.duration_min == 45


@pytest.mark.asyncio
async def test_apply_rbac(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    body = {"day_number": 1, "updated_today_activities": [], "moved_to_tomorrow": []}
    url = f"{_base(s)}/apply-reorganization"

    # Viewer (member-level below editor) -> 403.
    viewer = await client.post(url, json=body, headers=_auth("C", s["tokens"]))
    assert viewer.status_code == 403, viewer.text

    # Non-member -> 404.
    non_member = await client.post(url, json=body, headers=_auth("non_member", s["tokens"]))
    assert non_member.status_code == 404, non_member.text

    # Editor -> 200.
    editor = await client.post(url, json=body, headers=_auth("B", s["tokens"]))
    assert editor.status_code == 200, editor.text


@pytest.mark.asyncio
async def test_tracking_rbac(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    ping = {
        "lat": 12.97,
        "lng": 77.59,
        "current_time_iso": "2026-07-02T09:00:00",
        "day_number": 1,
    }
    # Viewer -> 403.
    viewer = await client.post(f"{_base(s)}/location-ping", json=ping, headers=_auth("C", s["tokens"]))
    assert viewer.status_code == 403, viewer.text
    # Non-member -> 404.
    non_member = await client.post(f"{_base(s)}/location-ping", json=ping, headers=_auth("non_member", s["tokens"]))
    assert non_member.status_code == 404, non_member.text
    # Member (editor) -> 200.
    editor = await client.post(f"{_base(s)}/location-ping", json=ping, headers=_auth("B", s["tokens"]))
    assert editor.status_code == 200, editor.text