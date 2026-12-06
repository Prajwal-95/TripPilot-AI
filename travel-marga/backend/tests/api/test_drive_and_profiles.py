"""Tests for the shared Google Drive album + verified traveler profiles.

Covers:
- Drive URL validation (valid Drive/Photos OK, bad domain / javascript: -> 422,
  viewer -> 403, non-member -> 404).
- Profile auto-creation, PUT /profiles/me, public GET /profiles/{user_id} with
  computed trip counts, verify-phone badge.
- Enriched applicant_profile inside GET /trips/{id}/applications.
"""

from __future__ import annotations

from datetime import date
from types import SimpleNamespace

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_supabase_service_client_dep
from app.core.security import create_access_token
from app.main import app
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.traveler_profiles import TravelerProfile
from app.models.users import User


# --------------------------------------------------------------------------- #
# Minimal in-memory fake Supabase (only what the applications route needs)
# --------------------------------------------------------------------------- #
class _FakeQuery:
    def __init__(self, store, table):
        self.store = store
        self.table = table
        self.action = None
        self.payload = None
        self.filters = []
        self._mode = None
        self._desc = False

    def select(self, *a, **k):
        return self

    def eq(self, col, val):
        self.filters.append(("eq", col, val))
        return self

    def is_(self, col, val):
        self.filters.append(("is", col, val))
        return self

    def maybe_single(self):
        self._mode = "maybe_single"
        return self

    def single(self):
        self._mode = "single"
        return self

    def order(self, *a, **k):
        self._desc = k.get("desc", False)
        return self

    def insert(self, payload):
        self.action = "insert"
        self.payload = dict(payload)
        return self

    def update(self, payload):
        self.action = "update"
        self.payload = dict(payload)
        return self

    def _matches(self, row):
        for kind, col, val in self.filters:
            if kind == "eq" and row.get(col) != val:
                return False
            if kind == "is":
                if val == "null" and row.get(col) is not None:
                    return False
                if val != "null" and row.get(col) != val:
                    return False
        return True

    def execute(self):
        rows = list(self.store.get(self.table, []))
        if self.action == "insert":
            row = dict(self.payload)
            row.setdefault("id", "app-1")
            row.setdefault("created_at", "2026-07-01T00:00:00+00:00")
            row.setdefault("updated_at", "2026-07-01T00:00:00+00:00")
            self.store.setdefault(self.table, []).append(row)
            return SimpleNamespace(data=row, error=None)
        rows = [r for r in rows if self._matches(r)]
        if self._desc:
            rows.sort(key=lambda r: r.get("created_at", ""), reverse=True)
        if self._mode in ("single", "maybe_single"):
            return SimpleNamespace(data=(rows[0] if rows else None), error=None)
        return SimpleNamespace(data=rows, error=None)


class _FakeSupabase:
    def __init__(self, store):
        self.store = store

    def from_(self, table):
        return _FakeQuery(self.store, table)


async def _setup(session: AsyncSession):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("A", "B", "C", "G", "non_member"):
        u = User(email=f"{key}@dp.com", display_name=f"User{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(
            u.id, u.email, extra_claims={"display_name": f"User{key}"}
        )

    trip = Trip(
        owner_id=users["A"].id,
        title="Drive Trip",
        destination="Tokyo, Japan",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 5),
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["A"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["B"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["C"].id, role=MemberRole.VIEWER))
    session.add(TripMember(trip_id=trip.id, user_id=users["G"].id, role=MemberRole.VIEWER))

    # A traveler profile for the guest (applicant) with some badges.
    session.add(
        TravelerProfile(
            user_id=users["G"].id,
            display_name="Guest Traveler",
            bio="Foodie & photographer",
            home_city="Bengaluru, India",
            travel_styles=["Foodie", "Photography"],
            languages=["English", "Kannada"],
            is_email_verified=True,
            is_phone_verified=True,
        )
    )
    await session.commit()
    return {"trip_id": trip.id, "users": users, "tokens": tokens}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


# --------------------------------------------------------------------------- #
# Drive album
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_drive_album_valid(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = f"/api/v1/trips/{s['trip_id']}/drive-album"
    ok = await client.patch(
        url,
        json={"shared_drive_url": "https://drive.google.com/drive/folders/abc123", "shared_drive_label": "Trip Photos"},
        headers=_auth("B", s["tokens"]),
    )
    assert ok.status_code == 200, ok.text
    body = ok.json()
    assert body["shared_drive_url"].startswith("https://drive.google.com")
    assert body["shared_drive_label"] == "Trip Photos"

    # Photos domain also accepted.
    ok2 = await client.patch(
        url,
        json={"shared_drive_url": "https://photos.google.com/share/xyz"},
        headers=_auth("A", s["tokens"]),
    )
    assert ok2.status_code == 200, ok2.text


@pytest.mark.asyncio
async def test_drive_album_invalid(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = f"/api/v1/trips/{s['trip_id']}/drive-album"
    bad_domain = await client.patch(
        url, json={"shared_drive_url": "https://evil.com/x"}, headers=_auth("A", s["tokens"])
    )
    assert bad_domain.status_code == 422, bad_domain.text

    js = await client.patch(
        url, json={"shared_drive_url": "javascript:alert(1)"}, headers=_auth("A", s["tokens"])
    )
    assert js.status_code == 422, js.text


@pytest.mark.asyncio
async def test_drive_album_remove(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = f"/api/v1/trips/{s['trip_id']}/drive-album"
    await client.patch(
        url, json={"shared_drive_url": "https://drive.google.com/x"}, headers=_auth("A", s["tokens"])
    )
    removed = await client.patch(url, json={"shared_drive_url": ""}, headers=_auth("A", s["tokens"]))
    assert removed.status_code == 200, removed.text
    assert removed.json()["shared_drive_url"] is None


@pytest.mark.asyncio
async def test_drive_album_rbac(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = f"/api/v1/trips/{s['trip_id']}/drive-album"
    # Viewer cannot edit.
    forbidden = await client.patch(
        url, json={"shared_drive_label": "X"}, headers=_auth("C", s["tokens"])
    )
    assert forbidden.status_code == 403, forbidden.text
    # Non-member -> 404.
    missing = await client.patch(
        url, json={"shared_drive_label": "X"}, headers=_auth("non_member", s["tokens"])
    )
    assert missing.status_code == 404, missing.text


# --------------------------------------------------------------------------- #
# Profiles
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_profile_auto_create_and_update(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    me = await client.get("/api/v1/profiles/me", headers=_auth("A", s["tokens"]))
    assert me.status_code == 200, me.text
    body = me.json()
    assert body["display_name"] == "UserA"
    assert body["trust_badges"]["email_verified"] is True
    # A hosts 1 trip.
    assert body["hosted_trips_count"] == 1

    upd = await client.put(
        "/api/v1/profiles/me",
        json={
            "bio": "Slow traveler",
            "home_city": "Goa, India",
            "travel_styles": ["Backpacking", "Cultural"],
            "languages": ["English", "Hindi"],
            "gender": "prefer_not_to_say",
        },
        headers=_auth("A", s["tokens"]),
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["home_city"] == "Goa, India"
    assert "Backpacking" in upd.json()["travel_styles"]


@pytest.mark.asyncio
async def test_verify_phone_badge(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    await client.get("/api/v1/profiles/me", headers=_auth("A", s["tokens"]))
    res = await client.post("/api/v1/profiles/me/verify-phone", headers=_auth("A", s["tokens"]))
    assert res.status_code == 200, res.text
    assert res.json()["trust_badges"]["phone_verified"] is True


@pytest.mark.asyncio
async def test_public_profile_with_counts(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    gid = s["users"]["G"].id
    res = await client.get(f"/api/v1/profiles/{gid}", headers=_auth("A", s["tokens"]))
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["display_name"] == "Guest Traveler"
    assert body["home_city"] == "Bengaluru, India"
    assert body["trust_badges"]["phone_verified"] is True
    # G is a member of 1 trip.
    assert body["completed_trips_count"] >= 1
    assert body["hosted_trips_count"] == 0


@pytest.mark.asyncio
async def test_applications_include_applicant_profile(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    gid = s["users"]["G"].id
    store = {
        "trips": [{"id": s["trip_id"], "owner_id": s["users"]["A"].id}],
        "trip_applications": [
            {
                "id": "app-1",
                "trip_id": s["trip_id"],
                "applicant_id": gid,
                "applicant_name": "Guest Traveler",
                "applicant_email": "G@dp.com",
                "intro_message": "hi",
                "status": "pending",
                "created_at": "2026-07-01T00:00:00+00:00",
                "updated_at": "2026-07-01T00:00:00+00:00",
            }
        ],
    }
    fake = _FakeSupabase(store)
    app.dependency_overrides[get_supabase_service_client_dep] = lambda: fake
    try:
        res = await client.get(
            f"/api/v1/trips/{s['trip_id']}/applications", headers=_auth("A", s["tokens"])
        )
    finally:
        app.dependency_overrides.pop(get_supabase_service_client_dep, None)
    assert res.status_code == 200, res.text
    apps = res.json()
    assert len(apps) == 1
    profile = apps[0]["applicant_profile"]
    assert profile is not None
    assert profile["home_city"] == "Bengaluru, India"
    assert "Foodie" in profile["travel_styles"]
    assert profile["trust_badges"]["phone_verified"] is True
    assert profile["completed_trips_count"] >= 1