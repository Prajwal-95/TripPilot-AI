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

from datetime import date

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import create_access_token
from app.models.members import MemberRole, TripMember
from app.models.trips import Trip
from app.models.users import User


@pytest.fixture
async def rbac_setup(session: AsyncSession):
    """Create a trip with 4 users: owner, editor, viewer, non_member."""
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
    await session.commit()

    return {
        "trip_id": trip.id,
        "users": users,
        "tokens": tokens,
    }


# Matrix configuration: (method, path_suffix, payload, min_role_expected_status_map)
# Status map keys: "owner", "editor", "viewer", "non_member", "unauthenticated"
#
# 404 for non_member (A19: no info leakage). 401 for unauthenticated.
# PATCH /trips/{id} requires OWNER per FR-TRIP-2 (PRD API table).
MATRIX = [
    # 1. GET trip details (requires VIEWER+)
    ("GET", "", None, {"owner": 200, "editor": 200, "viewer": 200, "non_member": 404, "unauthenticated": 401}),
    # 2. PATCH trip (requires OWNER per FR-TRIP-2)
    ("PATCH", "", {"title": "Updated Title"}, {"owner": 200, "editor": 403, "viewer": 403, "non_member": 404, "unauthenticated": 401}),
    # 3. DELETE trip (requires OWNER)
    ("DELETE", "", None, {"owner": 204, "editor": 403, "viewer": 403, "non_member": 404, "unauthenticated": 401}),
    # 4. GET members (requires VIEWER+)
    ("GET", "/members", None, {"owner": 200, "editor": 200, "viewer": 200, "non_member": 404, "unauthenticated": 401}),
    # 5. PATCH member role (requires OWNER)
    ("PATCH", "/members/_dummy_", {"role": "viewer"}, {"owner": 200, "editor": 403, "viewer": 403, "non_member": 404, "unauthenticated": 401}),
    # 6. DELETE member (requires OWNER)
    ("DELETE", "/members/_dummy_", None, {"owner": 204, "editor": 403, "viewer": 403, "non_member": 404, "unauthenticated": 401}),
    # 7. POST invites (requires OWNER)
    ("POST", "/invites", {"role": "editor"}, {"owner": 201, "editor": 403, "viewer": 403, "non_member": 404, "unauthenticated": 401}),
    # 8. GET invites (requires OWNER)
    ("GET", "/invites", None, {"owner": 200, "editor": 403, "viewer": 403, "non_member": 404, "unauthenticated": 401}),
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
    # Use the editor's user_id for member-scoped routes so the owner can act on them.
    if "/members/" in path_suffix:
        editor_user_id = rbac_setup["users"]["editor"].id
        url = f"/api/v1/trips/{trip_id}/members/{editor_user_id}"
    else:
        url = f"/api/v1/trips/{trip_id}{path_suffix}"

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
    else:
        pytest.fail(f"Unsupported method {method}")

    expected = expected_statuses[role]
    assert resp.status_code == expected, (
        f"Role '{role}' on {method} {url} returned {resp.status_code}, "
        f"expected {expected}. Response: {resp.text}"
    )