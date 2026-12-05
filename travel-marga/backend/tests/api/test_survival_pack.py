"""Tests for the Offline Zero-Signal Survival Pack exporter
(``GET /api/v1/trips/{trip_id}/survival-pack``).

Covers:
  * The endpoint returns a single self-contained ``.html`` attachment
    (``Content-Type: text/html`` + ``Content-Disposition: attachment``).
  * The HTML contains the trip title, destination-aware emergency numbers,
    itinerary stops, priority badges, coordinates, notes and the active meetup
    spot.
  * Zero external asset URLs (``<script src="http`` / ``<link href="http``) so
    the file renders with zero network requests.
  * Strict HTML escaping of user-supplied text (XSS payloads are neutralised).
  * RBAC gating: non-member -> 404, viewer -> 403, member+ -> 200.

Membership is enforced by ``require_role("member")``.
"""

from __future__ import annotations

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trip_meetup_pins import TripMeetupPin
from app.models.trip_packing_items import TripPackingItem
from app.models.trips import Trip
from app.models.users import User

XSS = "<script>alert(1)</script>"


async def _setup(session: AsyncSession):
    users: dict[str, User] = {}
    tokens: dict[str, str] = {}
    for key in ("owner", "editor", "viewer", "non_member"):
        u = User(email=f"{key}@survival.com", display_name=f"Cap{key}", password_hash="hash")
        session.add(u)
        await session.flush()
        users[key] = u
        tokens[key] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title=f"Goa Beach {XSS}",
        destination="Goa, India",
        start_date=date(2026, 11, 1),
        end_date=date(2026, 11, 3),
        travelers=3,
        shared_drive_url="https://drive.google.com/drive/folders/survival-album",
        shared_drive_label="Trip Album",
        preferences={"group_preference": "ladies_only"},
    )
    session.add(trip)
    await session.flush()

    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["editor"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))

    # Itinerary with two stops (one must_see with coords + XSS note).
    from app.services.itinerary_service import ItineraryService

    it = ItineraryService(session)
    version = await it.create_version(trip.id)
    day = await it.add_day(version.id, date_str="2026-11-02", theme="Beach Day")
    await it.add_activity(
        trip.id,
        day.id,
        {
            "name": "Baga Beach",
            "category": "nature",
            "start_time": "09:00",
            "duration_min": 90,
            "location_name": "Baga, Goa",
            "lat": 15.5937,
            "lng": 73.8329,
            "notes": f"Bring water {XSS}",
            "priority": "must_see",
        },
    )
    await it.add_activity(
        trip.id,
        day.id,
        {
            "name": "Fort Aguada",
            "category": "sightseeing",
            "start_time": "14:00",
            "duration_min": 60,
            "location_name": "Aguada, Goa",
            "notes": "",
            "priority": "optional",
        },
    )

    # Active meetup pin.
    from datetime import datetime, timedelta, timezone

    session.add(
        TripMeetupPin(
            trip_id=trip.id,
            place_name="Clock Tower Meetup",
            landmark_note="By the blue clock",
            lat=15.5,
            lng=73.8,
            meet_at=datetime.now(timezone.utc) + timedelta(minutes=20),
            pinned_by_id=users["owner"].id,
            pinned_by_name="Capowner",
            is_active=True,
        )
    )

    # Packing items (one personal for owner, one group).
    session.add(
        TripPackingItem(
            trip_id=trip.id,
            scope="personal",
            owner_user_id=users["owner"].id,
            created_by_id=users["owner"].id,
            category="essentials",
            item_name="Passport",
            quantity=1,
            is_packed=False,
        )
    )
    session.add(
        TripPackingItem(
            trip_id=trip.id,
            scope="group",
            created_by_id=users["owner"].id,
            category="group_gear",
            item_name="First-aid kit",
            quantity=1,
            is_packed=True,
        )
    )
    await session.commit()

    return {"trip_id": trip.id, "users": users, "tokens": tokens}


def _auth(key: str, tokens: dict[str, str]) -> dict[str, str]:
    return {"Authorization": f"Bearer {tokens[key]}"}


def _url(s: dict) -> str:
    return f"/api/v1/trips/{s['trip_id']}/survival-pack"


# --------------------------------------------------------------------------- #
# Content + headers
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_download_headers_and_content(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    resp = await client.get(_url(s), headers=_auth("owner", s["tokens"]))
    assert resp.status_code == 200, resp.text

    # Headers: HTML attachment with a slugified filename.
    assert "text/html" in resp.headers.get("content-type", "")
    disposition = resp.headers.get("content-disposition", "")
    assert "attachment" in disposition
    assert '-offline-survival-pack.html"' in disposition

    html = resp.text
    # Trip overview + roster + drive link.
    assert "Goa Beach" in html
    assert "Goa, India" in html
    assert "Ladies Only" in html
    assert "Capowner" in html
    assert "survival-album" in html
    # Destination-aware emergency numbers (India -> 112 / 108 / 1091 / 1363).
    assert "112" in html
    assert "108" in html
    assert "1091" in html
    assert "1363" in html
    assert 'href="tel:' in html
    # Itinerary stops + priority badges + coordinates + notes.
    assert "Baga Beach" in html
    assert "Fort Aguada" in html
    assert "Must-See" in html
    assert "Optional" in html
    assert "15.5937" in html
    assert "73.8329" in html
    # Meetup spot.
    assert "Clock Tower Meetup" in html
    assert "blue clock" in html
    # Packing snapshot.
    assert "Passport" in html
    assert "First-aid kit" in html
    # Cab driver cards + print button + day tabs.
    assert "Show Cab Driver" in html
    assert "Print / Save Pocket Wallet Card" in html
    assert 'id="printBtn"' in html


@pytest.mark.asyncio
async def test_zero_external_assets(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    resp = await client.get(_url(s), headers=_auth("editor", s["tokens"]))
    assert resp.status_code == 200, resp.text
    html = resp.text.lower()

    # No external <script src>, <link href>, or @import / font URLs.
    assert "<script src=\"http" not in html
    assert "<script src='http" not in html
    assert "<link href=\"http" not in html
    assert "<link href='http" not in html
    assert "@import url(http" not in html
    assert "fonts.googleapis.com" not in html
    # The only http(s) references allowed are the user's own Drive album link
    # (an anchor href, which does not load anything until tapped).
    import re

    for match in re.findall(r'(?:src|href)\s*=\s*["\'](https?://[^"\']+)', html):
        assert "drive.google.com" in match, f"unexpected external asset: {match}"


@pytest.mark.asyncio
async def test_html_escaping_of_user_text(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    resp = await client.get(_url(s), headers=_auth("owner", s["tokens"]))
    assert resp.status_code == 200, resp.text
    html = resp.text

    # The raw XSS payload must never appear unescaped.
    assert XSS not in html
    assert "<script>alert(1)</script>" not in html
    # It should be present in its escaped form.
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html
    # No injected executable script tag from user content (only our inlined one).
    assert html.count("<script>") == 1


# --------------------------------------------------------------------------- #
# RBAC
# --------------------------------------------------------------------------- #
@pytest.mark.asyncio
async def test_rbac_gating(client: AsyncClient, session: AsyncSession):
    s = await _setup(session)
    url = _url(s)

    # member+ (owner / editor) -> 200
    for role in ("owner", "editor"):
        r = await client.get(url, headers=_auth(role, s["tokens"]))
        assert r.status_code == 200, r.text

    # viewer -> 403
    rv = await client.get(url, headers=_auth("viewer", s["tokens"]))
    assert rv.status_code == 403, rv.text

    # non-member -> 404
    rn = await client.get(url, headers=_auth("non_member", s["tokens"]))
    assert rn.status_code == 404, rn.text

    # unauthenticated -> 401
    ru = await client.get(url)
    assert ru.status_code == 401, ru.text


@pytest.mark.asyncio
async def test_optional_sections_skipped_when_empty(client: AsyncClient, session: AsyncSession):
    """A bare trip (no itinerary / meetup / packing) still renders cleanly."""
    owner = User(email="solo@survival.com", display_name="Solo", password_hash="hash")
    session.add(owner)
    await session.flush()
    token = create_access_token(owner.id, owner.email)
    trip = Trip(
        owner_id=owner.id,
        title="Empty Trip",
        destination="Kyoto, Japan",
        start_date=date(2026, 12, 1),
        end_date=date(2026, 12, 2),
    )
    session.add(trip)
    await session.commit()

    resp = await client.get(
        f"/api/v1/trips/{trip.id}/survival-pack",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200, resp.text
    html = resp.text
    assert "Empty Trip" in html
    # International destination -> 112 fallback.
    assert "112" in html
    # No pinned meetup section, no crash.
    assert "Pinned Meetup Spot" not in html
    assert "No itinerary planned yet" in html