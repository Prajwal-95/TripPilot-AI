"""Parametrized RBAC Matrix Test (PRD section 2).

Verifies role-based access control across ALL trip-scoped routes.
The matrix is generated from a single table so a new route cannot be
forgotten — add a row here and the test covers it for every role.

Roles tested:
- owner (full access -> 200/201/204)
- editor (read + edit -> 200 for read/write, 403 for admin/delete)
- viewer (read only -> 200 for read, 403 for write/admin/delete)
- non_member (404 — see docs/assumptions.md A19)
- unauthenticated (401 for all routes)

Security decision (A19): non-members receive **404 Not Found**, not 403,
to avoid information leakage ("forbidden" vs "doesn't exist").
Soft-deleted trips also return 404 for every role on every route.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.invites import Invite
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def rbac_setup(session: AsyncSession):
    """Create a trip with 4 users: owner, editor, viewer, non_member.

    Also creates a real invite row (owned by the trip) so the
    ``DELETE /invites/{invite_id}`` matrix row has a valid target.
    """
    users = {}
    tokens = {}

    for r in ["owner", "editor", "viewer", "non_member"]:
        u = User(email=f"{r}@rbac.com", display_name=r.capitalize(), password_hash="hash")
        session.add(u)
        await session.flush()
        users[r] = u
        tokens[r] = create_access_token(u.id, u.email)

    trip = Trip(
        owner_id=users["owner"].id,
        title="RBAC Matrix Trip",
        destination="Rome",
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 10),
    )
    session.add(trip)
    await session.flush()

    # Add members
    session.add(TripMember(trip_id=trip.id, user_id=users["owner"].id, role=MemberRole.OWNER))
    session.add(TripMember(trip_id=trip.id, user_id=users["editor"].id, role=MemberRole.EDITOR))
    session.add(TripMember(trip_id=trip.id, user_id=users["viewer"].id, role=MemberRole.VIEWER))

    # Create a real invite row for the DELETE /invites/{invite_id} matrix row.
    invite = Invite(
        trip_id=trip.id,
        token_hash="matrix-fake-hash",
        role=MemberRole.EDITOR,
        expires_at=datetime.now(UTC) + timedelta(days=365),
        created_by=users["owner"].id,
    )
    session.add(invite)
    await session.commit()
    await session.refresh(invite)

    # Pre-create an itinerary version + a day + an activity so matrix rows that
    # target resource IDs have a valid target to act on.
    from app.services.itinerary_service import ItineraryService

    it_svc = ItineraryService(session)
    version = await it_svc.create_version(trip.id)
    day = await it_svc.add_day(version.id, date_str="2026-07-02", theme="Day 1")
    act = await it_svc.add_activity(trip.id, day.id, {"name": "Activity 1"})
    await session.commit()

    return {
        "trip_id": trip.id,
        "invite_id": invite.id,
        "day_id": day.id,
        "activity_id": act.id,
        "users": users,
        "tokens": tokens,
        "_session": session,
    }


# Matrix configuration: (method, path_suffix, payload, min_role_expected_status_map)
# Status map keys: "owner", "editor", "viewer", "non_member", "unauthenticated"
#
# 404 for non_member (A19: no info leakage). 401 for unauthenticated.
# PATCH /trips/{id} requires OWNER per FR-TRIP-2 (PRD API table).
_READ = {
    "owner": 200, "editor": 200, "viewer": 200,
    "non_member": 404, "unauthenticated": 401,
}
_WRITE = {
    "owner": 200, "editor": 200, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_DELETE = {
    "owner": 204, "editor": 204, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_OWNER = {
    "owner": 200, "editor": 403, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_OWNER_CREATE = {
    "owner": 201, "editor": 403, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_OWNER_DELETE = {
    "owner": 204, "editor": 403, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_EDITOR_CREATE = {
    "owner": 201, "editor": 201, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_EDITOR_WRITE = {
    "owner": 200, "editor": 200, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_EDITOR_DELETE = {
    "owner": 204, "editor": 204, "viewer": 403,
    "non_member": 404, "unauthenticated": 401,
}
_NOT_FOUND = {
    "owner": 404, "editor": 404, "viewer": 404,
    "non_member": 404, "unauthenticated": 401,
}

# Matrix configuration: (method, path_suffix, payload, min_role_expected_status_map)
# Status map keys: "owner", "editor", "viewer", "non_member", "unauthenticated"
#
# 404 for non_member (A19: no info leakage). 401 for unauthenticated.
# PATCH /trips/{id} requires OWNER per FR-TRIP-2 (PRD API table).
MATRIX = [
    # 1. GET trip details (requires VIEWER+)
    ("GET", "", None, _READ),
    # 2. PATCH trip (requires OWNER per FR-TRIP-2)
    ("PATCH", "", {"title": "Updated Title"}, _OWNER),
    # 3. DELETE trip (requires OWNER)
    ("DELETE", "", None, _OWNER_DELETE),
    # 4. GET members (requires VIEWER+)
    ("GET", "/members", None, _READ),
    # 5. PATCH member role (requires OWNER)
    ("PATCH", "/members/_dummy_", {"role": "viewer"}, _OWNER),
    # 6. DELETE member (requires OWNER)
    ("DELETE", "/members/_dummy_", None, _OWNER_DELETE),
    # 7. POST invites (requires OWNER)
    ("POST", "/invites", {"role": "editor"}, _OWNER_CREATE),
    # 8. GET invites (requires OWNER)
    ("GET", "/invites", None, _OWNER),
    # 9. DELETE invite (requires OWNER)
    ("DELETE", "/invites/_dummy_", None, _OWNER_DELETE),
    # 10. GET itinerary (requires VIEWER+)
    ("GET", "/itinerary", None, _READ),
    # 11. GET route summary (requires VIEWER+)
    ("GET", "/itinerary/route-summary", None, _READ),
    # 12. GET audit log (requires VIEWER+)
    ("GET", "/itinerary/audit", None, _READ),
    # 13. GET days (requires VIEWER+)
    ("GET", "/itinerary/days", None, _READ),
    # 14. POST day (requires EDITOR+)
    ("POST", "/itinerary/days", {"date": "2026-07-03", "theme": "New Day"}, _EDITOR_CREATE),
    # 15. GET day by id (requires VIEWER+)
    ("GET", "/itinerary/days/_dummy_", None, _READ),
    # 16. PATCH day (requires EDITOR+)
    ("PATCH", "/itinerary/days/_dummy_",
     {"expected_version": 1, "theme": "Patched"}, _EDITOR_WRITE),
    # 17. DELETE day (requires EDITOR+)
    ("DELETE", "/itinerary/days/_dummy_", None, _EDITOR_DELETE),
    # 18. Reorder days (requires EDITOR+)
    ("PUT", "/itinerary/days/reorder", {"expected_version": 1, "ordered_ids": []}, _EDITOR_WRITE),
    # 19. GET activities for a day (requires VIEWER+)
    ("GET", "/itinerary/days/_dummy_/activities", None, _READ),
    # 20. POST activity (requires EDITOR+)
    ("POST", "/itinerary/days/_dummy_/activities", {"name": "New Act"}, _EDITOR_CREATE),
    # 21. GET activity by id (requires VIEWER+)
    ("GET", "/itinerary/activities/_dummy_", None, _READ),
    # 22. PATCH activity (requires EDITOR+)
    ("PATCH", "/itinerary/activities/_dummy_",
     {"expected_version": 1, "name": "Patched"}, _EDITOR_WRITE),
    # 23. DELETE activity (requires EDITOR+)
    ("DELETE", "/itinerary/activities/_dummy_", None, _EDITOR_DELETE),
    # 24. Move activity (requires EDITOR+)
    ("POST", "/itinerary/activities/_dummy_/move",
     {"day_id": "_dummy_day_", "position": 0}, _EDITOR_WRITE),
]


@pytest.mark.parametrize("role", ["owner", "editor", "viewer", "non_member", "unauthenticated"])
@pytest.mark.parametrize("method,path_suffix,payload,expected_statuses", MATRIX)
@pytest.mark.asyncio
async def test_rbac_matrix(
    client: AsyncClient,
    rbac_setup: dict,
    role: str,
    method: str,
    path_suffix: str,
    payload: dict | None,
    expected_statuses: dict[str, int],
):
    trip_id = rbac_setup["trip_id"]
    day_id = rbac_setup["day_id"]
    # Build the URL, substituting real resource IDs for the ``_dummy_`` placeholders.
    if "/members/" in path_suffix:
        editor_user_id = rbac_setup["users"]["editor"].id
        url = f"/api/v1/trips/{trip_id}/members/{editor_user_id}"
    elif "/invites/" in path_suffix:
        # Use the real invite id created in the fixture so the owner can
        # actually revoke it (a non-existent id would 404 for *every* role).
        invite_id = rbac_setup["invite_id"]
        url = f"/api/v1/trips/{trip_id}/invites/{invite_id}"
    else:
        url = f"/api/v1/trips/{trip_id}{path_suffix}"
        url = url.replace("/days/_dummy_", f"/days/{day_id}")
        url = url.replace("/activities/_dummy_", f"/activities/{rbac_setup['activity_id']}")

    # Fix payloads that reference resource IDs via placeholders.
    if method == "PUT" and "/reorder" in path_suffix:
        payload = {"expected_version": 1, "ordered_ids": [day_id]}
    if payload and isinstance(payload, dict):
        if payload.get("day_id") == "_dummy_day_":
            payload = {**payload, "day_id": day_id}

    headers = {}
    if role != "unauthenticated":
        headers["Authorization"] = f"Bearer {rbac_setup['tokens'][role]}"

    if method == "GET":
        resp = await client.get(url, headers=headers)
    elif method == "PATCH":
        resp = await client.patch(url, json=payload, headers=headers)
    elif method == "POST":
        resp = await client.post(url, json=payload, headers=headers)
    elif method == "DELETE":
        resp = await client.delete(url, headers=headers)
    elif method == "PUT":
        resp = await client.put(url, json=payload, headers=headers)
    else:
        pytest.fail(f"Unsupported method {method}")

    expected = expected_statuses[role]
    assert resp.status_code == expected, (
        f"Role '{role}' on {method} {url} returned {resp.status_code}, "
        f"expected {expected}. Response: {resp.text}"
    )


# ---------------------------------------------------------------------------
# Route-completeness guard (permanent replacement for the one-off walker)
# ---------------------------------------------------------------------------

def _normalise_suffix(path: str) -> str:
    """Strip the ``/api/v1/trips/{trip_id}`` prefix from an OpenAPI path.

    Returns the remainder (e.g. ``""``, ``"/members"``, ``"/members/{user_id}"``).
    """
    prefix = "/api/v1/trips/{trip_id}"
    if path.startswith(prefix):
        return path[len(prefix):]
    return path


def _placeholder_for_suffix(suffix: str) -> str:
    """Return the placeholder token used in the MATRIX for path parameters.

    The MATRIX uses ``_dummy_`` for path parameters so the test function can
    swap in a real ID at request time.  This helper maps a real suffix to the
    canonical placeholder form used in the matrix.
    """
    # Replace any ``{param}`` segment with ``_dummy_``.
    import re

    return re.sub(r"\{[^}]+\}", "_dummy_", suffix)


@pytest.mark.asyncio
async def test_matrix_covers_all_trip_scoped_routes():
    """Every trip-scoped route in ``app.openapi()`` must appear in MATRIX.

    This is a permanent guard: if a developer adds a new route under
    ``/api/v1/trips/{trip_id}`` and forgets to add a MATRIX row, this test
    fails immediately with a clear message listing the missing entries.
    """
    from app.main import app

    spec = app.openapi()
    paths = spec.get("paths", {})

    # Build the set of (method, placeholder_suffix) covered by MATRIX.
    covered: set[tuple[str, str]] = set()
    for method, suffix, _payload, _statuses in MATRIX:
        covered.add((method.upper(), _placeholder_for_suffix(suffix)))

    missing: list[str] = []
    for path, methods in sorted(paths.items()):
        if "{trip_id}" not in path:
            continue
        suffix = _normalise_suffix(path)
        for http_method in methods:
            if http_method.upper() not in {
                "GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD",
            }:
                continue
            key = (http_method.upper(), _placeholder_for_suffix(suffix))
            if key not in covered:
                missing.append(f"{http_method.upper()} {path}")

    if missing:
        listed = "\n  ".join(missing)
        pytest.fail(
            "The RBAC MATRIX does not cover these trip-scoped routes from "
            "app.openapi():\n  " + listed + "\n\n"
            "Add a row to MATRIX in tests/api/test_rbac_matrix.py for each."
        )


# ---------------------------------------------------------------------------
# Soft-deleted trip: every matrix row must return 404 for every role
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_soft_deleted_trip_returns_404_for_all_routes(
    client: AsyncClient,
    rbac_setup: dict,
):
    """A soft-deleted trip must return 404 on every trip-scoped route.

    The ``require_role`` dependency checks ``trip.is_deleted`` before the
    handler runs, so the handler is never reached.  This test walks every
    MATRIX row against a soft-deleted trip and asserts 404 for all five
    roles (owner, editor, viewer, non_member, unauthenticated).
    """
    from datetime import UTC, datetime

    from app.models.trips import Trip

    trip_id = rbac_setup["trip_id"]
    editor_user_id = rbac_setup["users"]["editor"].id
    invite_id = rbac_setup["invite_id"]

    # Soft-delete the trip directly in the DB.
    trip = await rbac_setup["_session"].get(Trip, trip_id)
    trip.deleted_at = datetime.now(UTC)
    await rbac_setup["_session"].commit()

    # Build the (method, url, payload) list for every MATRIX row.
    cases: list[tuple[str, str, dict | None]] = []
    for method, suffix, payload, _statuses in MATRIX:
        if "/members/" in suffix:
            url = f"/api/v1/trips/{trip_id}/members/{editor_user_id}"
        elif "/invites/" in suffix:
            url = f"/api/v1/trips/{trip_id}/invites/{invite_id}"
        else:
            url = f"/api/v1/trips/{trip_id}{suffix}"
        cases.append((method, url, payload))

    for role in ["owner", "editor", "viewer", "non_member", "unauthenticated"]:
        headers = {}
        if role != "unauthenticated":
            headers["Authorization"] = f"Bearer {rbac_setup['tokens'][role]}"

        for method, url, payload in cases:
            if method == "GET":
                resp = await client.get(url, headers=headers)
            elif method == "PATCH":
                resp = await client.patch(url, json=payload or {}, headers=headers)
            elif method == "POST":
                resp = await client.post(url, json=payload or {}, headers=headers)
            elif method == "PUT":
                resp = await client.put(url, json=payload or {}, headers=headers)
            elif method == "DELETE":
                resp = await client.delete(url, headers=headers)
            else:
                pytest.fail(f"Unsupported method {method}")

            # Unauthenticated requests fail at the auth layer (401) before
            # the trip-existence check runs.  All authenticated roles get 404.
            expected = 401 if role == "unauthenticated" else 404
            assert resp.status_code == expected, (
                f"Soft-deleted trip: role '{role}' on {method} {url} "
                f"returned {resp.status_code}, expected {expected}. "
                f"Response: {resp.text}"
            )
