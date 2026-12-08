"""Private follow requests, follower/following counters and strict owner-only lists.

Covers the requirements:

* Sending a follow request (``pending``) does NOT increment counts until accepted.
* Accepting increments ``followers_count`` for the target and ``following_count`` for
  the requester (visible on ``GET /api/v1/profiles/me``).
* ``GET /api/v1/follows/me`` returns lists only for ``current_user``;
  ``GET /api/v1/follows/{other_user_id}`` returns ``403 Forbidden``.
* ``GET /api/v1/profiles/{other_user_id}`` never leaks follower lists, emails or
  phone numbers — only ``follow_status`` / ``follow_id`` and a locked card.
"""

from __future__ import annotations

from uuid import uuid4

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_supabase_service_client_dep
from app.core.security import create_access_token
from app.main import app

# ---------------------------------------------------------------------------
# Auth helpers (local JWT, same pattern as tests/api/test_friends_and_privacy.py)
# ---------------------------------------------------------------------------


def _token(
    *,
    email: str,
    display_name: str | None = None,
    user_id: str | None = None,
) -> tuple[str, dict[str, str]]:
    uid = user_id or str(uuid4())
    claims: dict[str, object] = {}
    if display_name is not None:
        claims["display_name"] = display_name
    token = create_access_token(uid, email, extra_claims=claims or None)
    return uid, {"Authorization": f"Bearer {token}"}


async def _make_profile(
    session: AsyncSession,
    user_id: str,
    display_name: str,
    *,
    complete: bool = True,
):
    """Insert (or update) a traveler_profiles row directly in SQLAlchemy DB."""
    from app.models.traveler_profiles import TravelerProfile

    profile = TravelerProfile(
        user_id=user_id,
        display_name=display_name,
        avatar_url=(
            "https://cdn.example.com/%s.png" % display_name.lower().replace(" ", "")
            if complete
            else None
        ),
        home_city="Bengaluru, India" if complete else None,
        gender="prefer_not_to_say",
        travel_styles=["Foodie"] if complete else [],
        languages=["English"] if complete else [],
        is_email_verified=True,
    )
    await session.merge(profile)
    await session.commit()
    return profile


# ===========================================================================
# Follow request flow + counts
# ===========================================================================


@pytest.mark.asyncio
async def test_follow_request_pending_does_not_increment_counts(
    client: AsyncClient, session: AsyncSession
):
    alice, ah = _token(email="alice@example.com", display_name="Alice")
    bob, bh = _token(email="bob@example.com", display_name="Bob")
    await _make_profile(session, alice, "Alice", complete=True)
    await _make_profile(session, bob, "Bob", complete=True)

    # Alice sends Bob a follow request.
    resp = await client.post(f"/api/v1/follows/request/{bob}", headers=ah)
    assert resp.status_code == 201, resp.text
    req = resp.json()
    assert req["status"] == "pending"
    assert req["follower_id"] == alice
    assert req["following_id"] == bob
    follow_id = req["id"]

    # Self-follow → 400.
    resp = await client.post(f"/api/v1/follows/request/{alice}", headers=ah)
    assert resp.status_code == 400, resp.text

    # Duplicate request → 400.
    resp = await client.post(f"/api/v1/follows/request/{bob}", headers=ah)
    assert resp.status_code == 400, resp.text

    # Counts are still zero while pending.
    alice_me = await client.get("/api/v1/profiles/me", headers=ah)
    assert alice_me.status_code == 200
    assert alice_me.json()["following_count"] == 0
    assert alice_me.json()["followers_count"] == 0
    bob_me = await client.get("/api/v1/profiles/me", headers=bh)
    assert bob_me.status_code == 200
    assert bob_me.json()["followers_count"] == 0
    assert bob_me.json()["following_count"] == 0

    # Counts are zero while pending (Alice's following, Bob's followers).
    alice_feed = await client.get("/api/v1/follows/me", headers=ah)
    assert alice_feed.status_code == 200
    alice_body = alice_feed.json()
    assert alice_body["following_count"] == 0  # pending doesn't count
    assert alice_body["followers_count"] == 0
    # Outgoing pending follows are not listed under accepted "following".
    assert not any(r["user_id"] == bob for r in alice_body["following"])

    # Bob's /follows/me shows Alice as an incoming pending request.
    bob_feed = await client.get("/api/v1/follows/me", headers=bh)
    assert bob_feed.status_code == 200
    bob_body = bob_feed.json()
    assert bob_body["followers_count"] == 0  # pending doesn't count
    assert any(
        r["user_id"] == alice and r["status"] == "pending" for r in bob_body["pending_requests"]
    ), bob_body
    assert bob_body["pending_requests"][0]["follow_id"] == follow_id


@pytest.mark.asyncio
async def test_accepting_increments_counts(
    client: AsyncClient, session: AsyncSession
):
    alice, ah = _token(email="alice4@example.com", display_name="Alice4")
    bob, bh = _token(email="bob4@example.com", display_name="Bob4")
    await _make_profile(session, alice, "Alice4", complete=True)
    await _make_profile(session, bob, "Bob4", complete=True)

    # Alice follows Bob (pending).
    req = await client.post(f"/api/v1/follows/request/{bob}", headers=ah)
    assert req.status_code == 201
    follow_id = req.json()["id"]

    # Bob accepts.
    resp = await client.post(
        f"/api/v1/follows/respond/{follow_id}", headers=bh, json={"status": "accepted"}
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "accepted"

    # Bob's followers_count becomes 1; Alice's following_count becomes 1.
    bob_me = await client.get("/api/v1/profiles/me", headers=bh)
    assert bob_me.status_code == 200
    assert bob_me.json()["followers_count"] == 1, bob_me.json()
    alice_me = await client.get("/api/v1/profiles/me", headers=ah)
    assert alice_me.status_code == 200
    assert alice_me.json()["following_count"] == 1, alice_me.json()

    # Feeds reflect the accepted follow.
    bob_feed = await client.get("/api/v1/follows/me", headers=bh)
    assert bob_feed.status_code == 200
    assert any(r["user_id"] == alice for r in bob_feed.json()["followers"])
    alice_feed = await client.get("/api/v1/follows/me", headers=ah)
    assert alice_feed.status_code == 200
    assert any(r["user_id"] == bob for r in alice_feed.json()["following"])


# ===========================================================================
# Strict owner-only privacy
# ===========================================================================


@pytest.mark.asyncio
async def test_follows_me_is_owner_only_and_other_user_403(
    client: AsyncClient, session: AsyncSession
):
    alice, ah = _token(email="alice5@example.com", display_name="Alice5")
    bob, bh = _token(email="bob5@example.com", display_name="Bob5")
    await _make_profile(session, alice, "Alice5", complete=True)
    await _make_profile(session, bob, "Bob5", complete=True)

    # Alice follows Bob and Bob accepts so there is something to list.
    req = await client.post(f"/api/v1/follows/request/{bob}", headers=ah)
    assert req.status_code == 201
    await client.post(
        f"/api/v1/follows/respond/{req.json()['id']}", headers=bh, json={"status": "accepted"}
    )

    # Alice can read her own feed.
    alice_feed = await client.get("/api/v1/follows/me", headers=ah)
    assert alice_feed.status_code == 200
    assert alice_feed.json()["following_count"] == 1

    # Alice cannot read Bob's followers/following list → 403.
    resp = await client.get(f"/api/v1/follows/{bob}", headers=ah)
    assert resp.status_code == 403, resp.text
    assert "strictly private" in resp.json()["detail"].lower()


@pytest.mark.asyncio
async def test_public_profile_never_leaks_lists_email_phone(
    client: AsyncClient, session: AsyncSession
):
    alice, ah = _token(email="alice6@example.com", display_name="Alice6")
    bob, bh = _token(email="bob6@example.com", display_name="Bob6")
    await _make_profile(session, alice, "Alice6", complete=True)
    await _make_profile(session, bob, "Bob6", complete=True)

    # Alice sends Bob a follow request (still pending → not accepted).
    req = await client.post(f"/api/v1/follows/request/{bob}", headers=ah)
    assert req.status_code == 201

    # Alice views Bob's public profile while it's pending (not accepted).
    resp = await client.get(f"/api/v1/profiles/{bob}", headers=ah)
    assert resp.status_code == 200, resp.text
    me = resp.json()
    assert me["user_id"] == bob
    assert me["display_name"] == "Bob6"
    # Follow state exposed, but profile stays locked.
    assert me["follow_status"] == "pending"
    assert me["follow_id"] is not None
    assert me["profile_locked"] is True
    # Sensitive / list fields never leak.
    assert me.get("bio") is None
    assert me.get("home_city") is None
    assert me.get("travel_styles") is None
    assert me.get("languages") is None
    assert "followers_count" not in me
    assert "following_count" not in me
    assert "email" not in me
    assert "phone" not in me
    assert "emergency_contact_phone" not in me

    # Bob accepts → Alice is now an accepted follower, so Bob's safe profile unlocks.
    await client.post(
        f"/api/v1/follows/respond/{req.json()['id']}", headers=bh, json={"status": "accepted"}
    )
    resp = await client.get(f"/api/v1/profiles/{bob}", headers=ah)
    assert resp.status_code == 200
    me = resp.json()
    assert me["follow_status"] == "accepted"
    assert me["profile_locked"] is False
    assert me["home_city"] == "Bengaluru, India"
    assert "Foodie" in me["travel_styles"]
    # Still no email/phone/counts for the viewer.
    assert "email" not in me
    assert "phone" not in me
    assert "followers_count" not in me
    assert "following_count" not in me


@pytest.mark.asyncio
async def test_unfollow_cancels_pending_and_removes_accepted(
    client: AsyncClient, session: AsyncSession
):
    alice, ah = _token(email="alice7@example.com", display_name="Alice7")
    bob, bh = _token(email="bob7@example.com", display_name="Bob7")
    await _make_profile(session, alice, "Alice7", complete=True)
    await _make_profile(session, bob, "Bob7", complete=True)

    # Alice follows Bob (pending) then cancels.
    req = await client.post(f"/api/v1/follows/request/{bob}", headers=ah)
    assert req.status_code == 201
    resp = await client.delete(f"/api/v1/follows/{bob}", headers=ah)
    assert resp.status_code == 204, resp.text

    # Pending request gone.
    alice_feed = await client.get("/api/v1/follows/me", headers=ah)
    assert alice_feed.status_code == 200
    assert not any(r["user_id"] == bob for r in alice_feed.json()["pending_requests"])

    # Re-follow, Bob accepts, then Alice unfollows → accepted follow removed.
    req2 = await client.post(f"/api/v1/follows/request/{bob}", headers=ah)
    assert req2.status_code == 201
    await client.post(
        f"/api/v1/follows/respond/{req2.json()['id']}",
        headers=bh,
        json={"status": "accepted"},
    )
    alice_me = await client.get("/api/v1/profiles/me", headers=ah)
    assert alice_me.json()["following_count"] == 1

    resp = await client.delete(f"/api/v1/follows/{bob}", headers=ah)
    assert resp.status_code == 204, resp.text
    alice_me = await client.get("/api/v1/profiles/me", headers=ah)
    assert alice_me.json()["following_count"] == 0
    bob_me = await client.get("/api/v1/profiles/me", headers=bh)
    assert bob_me.json()["followers_count"] == 0
