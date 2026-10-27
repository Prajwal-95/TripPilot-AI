"""API tests for /api/v1/trips/{trip_id}/itinerary/* (M3)."""

from __future__ import annotations

import pytest
from httpx import AsyncClient


async def _create_trip(client: AsyncClient, token: str, **kwargs) -> str:
    body = {
        "title": "Itinerary Trip",
        "destination": "Lisbon",
        "start_date": "2026-09-01",
        "end_date": "2026-09-05",
    }
    body.update(kwargs)
    headers = {"Authorization": f"Bearer {token}"}
    res = await client.post("/api/v1/trips", json=body, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()["id"]


async def _positions(
    client: AsyncClient, token: str, trip_id: str, day_id: str
) -> list[str]:
    res = await client.get(
        f"/api/v1/trips/{trip_id}/itinerary/days/{day_id}/activities",
        headers={"Authorization": f"Bearer {token}"},
    )
    return [a["id"] for a in res.json()]


# ---------------------------------------------------------------------------
# Day CRUD
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_day_create_and_list(client: AsyncClient, authed_user: dict):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    res = await client.post(
        f"/api/v1/trips/{trip_id}/itinerary/days",
        json={"date": "2026-09-01", "theme": "Arrival"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 201
    day = res.json()
    assert day["date"] == "2026-09-01"
    assert day["theme"] == "Arrival"
    assert day["day_index"] == 1
    assert day["version"] == 1

    list_res = await client.get(
        f"/api/v1/trips/{trip_id}/itinerary/days",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1


@pytest.mark.asyncio
async def test_day_get_and_update_with_optimistic_lock(
    client: AsyncClient, authed_user: dict
):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    created = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-01"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()

    get_res = await client.get(
        f"/api/v1/trips/{trip_id}/itinerary/days/{created['id']}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert get_res.status_code == 200
    assert get_res.json()["id"] == created["id"]

    patch = await client.patch(
        f"/api/v1/trips/{trip_id}/itinerary/days/{created['id']}",
        json={"expected_version": 1, "theme": "Exploring"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert patch.status_code == 200
    patched = patch.json()
    assert patched["theme"] == "Exploring"
    assert patched["version"] == 2

    conflict = await client.patch(
        f"/api/v1/trips/{trip_id}/itinerary/days/{created['id']}",
        json={"expected_version": 1, "theme": "Late"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "VERSION_CONFLICT"


@pytest.mark.asyncio
async def test_day_delete(client: AsyncClient, authed_user: dict):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    day = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-01"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()

    del_res = await client.delete(
        f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert del_res.status_code == 204

    get_res = await client.get(
        f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert get_res.status_code == 404


@pytest.mark.asyncio
async def test_day_reorder(client: AsyncClient, authed_user: dict):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    d1 = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-01"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()
    d2 = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-02"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()

    reorder = await client.put(
        f"/api/v1/trips/{trip_id}/itinerary/days/reorder",
        json={"expected_version": 1, "ordered_ids": [d2["id"], d1["id"]]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert reorder.status_code == 200
    ordered = reorder.json()
    assert [d["id"] for d in ordered] == [d2["id"], d1["id"]]
    assert ordered[0]["day_index"] == 1
    assert ordered[1]["day_index"] == 2
# ---------------------------------------------------------------------------
# Activity CRUD
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_activity_create_and_list(client: AsyncClient, authed_user: dict):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    day = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-01"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()

    act = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}/activities",
            json={
                "name": "Belem Tower",
                "start_time": "10:00",
                "duration_min": 90,
                "lat": 38.6916,
                "lng": -9.2160,
            },
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()
    assert act["day_id"] == day["id"]
    assert act["position"] == 1000
    assert act["version"] == 1

    act2 = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}/activities",
            json={"name": "Pastéis de Belém", "duration_min": 30},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()
    assert act2["position"] == 2000

    list_res = await client.get(
        f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}/activities",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert [a["id"] for a in list_res.json()] == [act["id"], act2["id"]]


@pytest.mark.asyncio
async def test_activity_update_optimistic_lock_and_delete(
    client: AsyncClient, authed_user: dict
):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    day = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-01"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()
    act = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}/activities",
            json={"name": "Original Name"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()

    got = await client.get(
        f"/api/v1/trips/{trip_id}/itinerary/activities/{act['id']}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert got.status_code == 200
    assert got.json()["name"] == "Original Name"

    patched = await client.patch(
        f"/api/v1/trips/{trip_id}/itinerary/activities/{act['id']}",
        json={"expected_version": 1, "name": "Renamed", "notes": "updated"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "Renamed"
    assert patched.json()["version"] == 2

    conflict = await client.patch(
        f"/api/v1/trips/{trip_id}/itinerary/activities/{act['id']}",
        json={"expected_version": 1, "name": "Stale"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert conflict.status_code == 409

    del_res = await client.delete(
        f"/api/v1/trips/{trip_id}/itinerary/activities/{act['id']}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert del_res.status_code == 204
    gone = await client.get(
        f"/api/v1/trips/{trip_id}/itinerary/activities/{act['id']}",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert gone.status_code == 404
# ---------------------------------------------------------------------------
# Gap-based move
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_activity_move_within_day_uses_gap(
    client: AsyncClient, authed_user: dict
):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    day = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-01"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()

    ids = []
    for name in ("A", "B", "C"):
        act = (
            await client.post(
                f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}/activities",
                json={"name": name},
                headers={"Authorization": f"Bearer {token}"},
            )
        ).json()
        ids.append(act["id"])

    moved = await client.post(
        f"/api/v1/trips/{trip_id}/itinerary/activities/{ids[2]}/move",
        json={"day_id": day["id"], "position": 0},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert moved.status_code == 200
    assert moved.json()["position"] == 0
    assert await _positions(client, token, trip_id, day["id"]) == [
        ids[2],
        ids[0],
        ids[1],
    ]


@pytest.mark.asyncio
async def test_activity_move_between_neighbours_rewrites_day(
    client: AsyncClient, authed_user: dict
):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    day = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-01"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()

    ids = []
    for name in ("A", "B", "C"):
        act = (
            await client.post(
                f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}/activities",
                json={"name": name},
                headers={"Authorization": f"Bearer {token}"},
            )
        ).json()
        ids.append(act["id"])

    moved = await client.post(
        f"/api/v1/trips/{trip_id}/itinerary/activities/{ids[0]}/move",
        json={"day_id": day["id"], "position": 1},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert moved.status_code == 200
    assert moved.json()["position"] == 2000
    assert await _positions(client, token, trip_id, day["id"]) == [
        ids[1],
        ids[0],
        ids[2],
    ]


@pytest.mark.asyncio
async def test_cross_day_move_compacts_source(
    client: AsyncClient, authed_user: dict
):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    day1 = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-01"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()
    day2 = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-02"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()

    d1_ids = []
    for name in ("A", "B", "C"):
        act = (
            await client.post(
                f"/api/v1/trips/{trip_id}/itinerary/days/{day1['id']}/activities",
                json={"name": name},
                headers={"Authorization": f"Bearer {token}"},
            )
        ).json()
        d1_ids.append(act["id"])

    moved = await client.post(
        f"/api/v1/trips/{trip_id}/itinerary/activities/{d1_ids[2]}/move",
        json={"day_id": day2["id"], "position": 0},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert moved.status_code == 200
    assert moved.json()["day_id"] == day2["id"]

    acts1 = (
        await client.get(
            f"/api/v1/trips/{trip_id}/itinerary/days/{day1['id']}/activities",
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()
    assert [a["position"] for a in acts1] == [1000, 2000]

    acts2 = (
        await client.get(
            f"/api/v1/trips/{trip_id}/itinerary/days/{day2['id']}/activities",
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()
    assert [a["id"] for a in acts2] == [d1_ids[2]]
# ---------------------------------------------------------------------------
# Audit Logs and Route Summary
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_audit_logs_created_same_transaction(
    client: AsyncClient, authed_user: dict
):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    day = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-01", "theme": "Theme 1"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()

    await client.post(
        f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}/activities",
        json={"name": "Audit Act"},
        headers={"Authorization": f"Bearer {token}"},
    )

    logs_res = await client.get(
        f"/api/v1/trips/{trip_id}/itinerary/audit",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert logs_res.status_code == 200
    logs = logs_res.json()
    actions = [entry["action"] for entry in logs]
    assert "day_created" in actions
    assert "activity_created" in actions


@pytest.mark.asyncio
async def test_route_summary(client: AsyncClient, authed_user: dict):
    token = authed_user["access_token"]
    trip_id = await _create_trip(client, token)
    day = (
        await client.post(
            f"/api/v1/trips/{trip_id}/itinerary/days",
            json={"date": "2026-09-01"},
            headers={"Authorization": f"Bearer {token}"},
        )
    ).json()

    await client.post(
        f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}/activities",
        json={
            "name": "Loc 1",
            "duration_min": 60,
            "estimated_cost_minor": 1000,
            "lat": 38.7167,
            "lng": -9.1390,
        },
        headers={"Authorization": f"Bearer {token}"},
    )
    await client.post(
        f"/api/v1/trips/{trip_id}/itinerary/days/{day['id']}/activities",
        json={
            "name": "Loc 2",
            "duration_min": 30,
            "estimated_cost_minor": 500,
            "lat": 38.6916,
            "lng": -9.2160,
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    summary_res = await client.get(
        f"/api/v1/trips/{trip_id}/itinerary/route-summary",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert summary_res.status_code == 200
    summary = summary_res.json()
    assert summary["total_duration_min"] == 90
    assert summary["estimated_cost_minor"] == 1500
    assert summary["total_distance_km"] > 0
    assert len(summary["stops"]) == 2
