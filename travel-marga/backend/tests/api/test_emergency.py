"""API tests for /api/v1/trips/{trip_id}/emergency/*."""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def emergency_setup(session):
    users = {}
    tokens = {}
    for r in ["owner", "editor", "viewer", "other_viewer", "non_member"]:
        u = User(email=f"{r}@emerg.com", display_name=r.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[r] = u
        tokens[r] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="Tokyo Trip",
        destination="Tokyo, JP",
        start_date=date(2026, 10, 1),
        end_date=date(2026, 10, 7),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["editor"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))
    session.add(TripMember(trip_id=trip.id, user_id=users["other_viewer"].id, role=MemberRole.VIEWER))
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


def _profile_payload(**overrides):
    payload = {
        "blood_type": "O+",
        "allergies": "peanuts",
        "medications": "none",
        "medical_conditions": "",
        "emergency_contact_name": "Jane Doe",
        "emergency_contact_relationship": "sister",
        "emergency_contact_phone": "+1-555-0100",
        "insurance_provider": "Globex Travel",
        "insurance_policy_number": "POL-123",
        "insurance_contact_phone": "+1-555-0101",
    }
    payload.update(overrides)
    return payload


@pytest.mark.asyncio
async def test_directory_auto_population(client: AsyncClient, emergency_setup):
    s = emergency_setup
    resp = await client.get(
        f"/api/v1/trips/{s['trip_id']}/emergency/directory",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    # Destination "Tokyo, JP" -> country code JP -> 110 / 119 / 119
    assert data["country_code"] == "JP"
    assert data["police_number"] == "110"
    assert data["ambulance_number"] == "119"
    assert data["fire_number"] == "119"
    assert data["trip_id"] == s["trip_id"]


@pytest.mark.asyncio
async def test_directory_auto_population_fallback(client: AsyncClient, emergency_setup, session):
    s = emergency_setup
    # Second trip with an unrecognised destination falls back to 112.
    trip2 = Trip(
        owner_id=s["users"]["owner"].id,
        title="Mystery Trip",
        destination="Neverland",
        start_date=date(2026, 11, 1),
        end_date=date(2026, 11, 3),
    )
    session.add(trip2)
    await session.flush()
    session.add(TripMember(trip_id=trip2.id, user_id=s["users"]["owner"].id, role=MemberRole.OWNER))
    await session.commit()

    resp = await client.get(
        f"/api/v1/trips/{trip2.id}/emergency/directory",
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["police_number"] == "112"
    assert data["ambulance_number"] == "112"
    assert data["fire_number"] == "112"


@pytest.mark.asyncio
async def test_update_directory_editor_ok_viewer_forbidden(client: AsyncClient, emergency_setup):
    s = emergency_setup
    # Editor updates the directory.
    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/emergency/directory",
        json={
            "nearest_hospital_name": "St. Tokyo General",
            "nearest_hospital_address": "1-2-3 Chiyoda, Tokyo",
            "nearest_hospital_phone": "+81-3-1234-5678",
            "notes": "Open 24/7",
        },
        headers={"Authorization": f"Bearer {s['tokens']['editor']}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["nearest_hospital_name"] == "St. Tokyo General"
    assert data["notes"] == "Open 24/7"
    # Country-derived numbers are preserved.
    assert data["police_number"] == "110"

    # Viewer cannot update -> 403.
    resp = await client.patch(
        f"/api/v1/trips/{s['trip_id']}/emergency/directory",
        json={"notes": "nope"},
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 403
@pytest.mark.asyncio
async def test_safety_profile_lifecycle(client: AsyncClient, emergency_setup):
    s = emergency_setup
    token = s["tokens"]["viewer"]
    base = f"/api/v1/trips/{s['trip_id']}/emergency/profiles/me"

    # Not created yet -> 404.
    resp = await client.get(base, headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 404

    # Create.
    resp = await client.put(
        base,
        json=_profile_payload(),
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["user_id"] == s["users"]["viewer"].id
    assert data["blood_type"] == "O+"
    assert data["insurance_policy_number"] == "POL-123"
    assert data["is_shared_with_group"] is True

    # Read back.
    resp = await client.get(base, headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json()["emergency_contact_name"] == "Jane Doe"

    # Upsert (update) the same profile.
    resp = await client.put(
        base,
        json=_profile_payload(blood_type="A-", is_shared_with_group=False),
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert resp.json()["blood_type"] == "A-"
    assert resp.json()["is_shared_with_group"] is False

    # Delete.
    resp = await client.delete(base, headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 204

    # Gone now.
    resp = await client.get(base, headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_group_cards_privacy(client: AsyncClient, emergency_setup):
    s = emergency_setup
    trip_id = s["trip_id"]

    # Viewer creates a profile shared with the group.
    await client.put(
        f"/api/v1/trips/{trip_id}/emergency/profiles/me",
        json=_profile_payload(),
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    # Owner creates a shared profile.
    await client.put(
        f"/api/v1/trips/{trip_id}/emergency/profiles/me",
        json=_profile_payload(emergency_contact_name="Owner Contact"),
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    # Other viewer creates a NON-shared profile.
    resp = await client.put(
        f"/api/v1/trips/{trip_id}/emergency/profiles/me",
        json=_profile_payload(
            emergency_contact_name="Secret Contact", is_shared_with_group=False
        ),
        headers={"Authorization": f"Bearer {s['tokens']['other_viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    secret_user_id = resp.json()["user_id"]

    # The regular viewer must NOT see the non-shared profile.
    resp = await client.get(
        f"/api/v1/trips/{trip_id}/emergency/group-cards",
        headers={"Authorization": f"Bearer {s['tokens']['viewer']}"},
    )
    assert resp.status_code == 200, resp.text
    cards = resp.json()
    visible_user_ids = {c["user_id"] for c in cards}
    assert secret_user_id not in visible_user_ids
    assert s["users"]["viewer"].id in visible_user_ids  # own profile always visible
    assert s["users"]["owner"].id in visible_user_ids  # shared profile visible
    # Cards never expose insurance details.
    for c in cards:
        assert "insurance_provider" not in c
        assert "insurance_policy_number" not in c

    # The owner sees everyone, including the non-shared profile.
    resp = await client.get(
        f"/api/v1/trips/{trip_id}/emergency/group-cards",
        headers={"Authorization": f"Bearer {s['tokens']['owner']}"},
    )
    assert resp.status_code == 200
    cards = resp.json()
    visible_user_ids = {c["user_id"] for c in cards}
    assert secret_user_id in visible_user_ids
    assert len(cards) == 3


@pytest.mark.asyncio
async def test_non_member_gets_404(client: AsyncClient, emergency_setup):
    s = emergency_setup
    token = s["tokens"]["non_member"]
    base = f"/api/v1/trips/{s['trip_id']}/emergency"
    for url in (
        f"{base}/directory",
        f"{base}/profiles/me",
        f"{base}/group-cards",
    ):
        resp = await client.get(url, headers={"Authorization": f"Bearer {token}"})
        assert resp.status_code == 404
    resp = await client.patch(
        f"{base}/directory",
        json={"notes": "x"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 404
    resp = await client.put(
        f"{base}/profiles/me",
        json=_profile_payload(),
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 404
    resp = await client.delete(
        f"{base}/profiles/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_unauthenticated_gets_401(client: AsyncClient, emergency_setup):
    s = emergency_setup
    base = f"/api/v1/trips/{s['trip_id']}/emergency"
    resp = await client.get(f"{base}/directory")
    assert resp.status_code == 401
    resp = await client.get(f"{base}/group-cards")
    assert resp.status_code == 401