"""API tests for /api/v1/auth/* - cookie-based refresh, argon2 hashing,
rate limiting, case-insensitive email dedup, token-family revocation."""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime, timedelta

import jwt as pyjwt
import pytest
from sqlalchemy import select

from app.api.v1.auth import REFRESH_COOKIE_NAME
from app.core import config as cfg
from app.core.security import hash_password
from app.models.refresh_tokens import RefreshToken
from app.models.users import User


@pytest.mark.asyncio
async def test_register_creates_user(client):
    resp = await client.post(
        "/api/v1/auth/register",
        json={"email": "alice@example.com", "display_name": "Alice", "password": "super-secret-1"},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["user"]["email"] == "alice@example.com"
    assert body["user"]["display_name"] == "Alice"
    assert body["user"]["id"]
    tokens = body["tokens"]
    assert tokens["token_type"] == "Bearer"
    assert tokens["access_token"]
    assert tokens["refresh_token"] == ""
    assert tokens["expires_in"] > 0
    assert resp.cookies.get(REFRESH_COOKIE_NAME)


@pytest.mark.asyncio
async def test_register_duplicate_email_conflict(client):
    payload = {"email": "dup@example.com", "display_name": "Dup", "password": "super-secret-1"}
    first = await client.post("/api/v1/auth/register", json=payload)
    assert first.status_code == 201
    second = await client.post("/api/v1/auth/register", json=payload)
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "CONFLICT"


@pytest.mark.asyncio
async def test_register_case_insensitive_duplicate_email(client):
    first = await client.post(
        "/api/v1/auth/register",
        json={"email": "alice@example.com", "display_name": "A", "password": "super-secret-1"},
    )
    assert first.status_code == 201
    second = await client.post(
        "/api/v1/auth/register",
        json={"email": "ALICE@EXAMPLE.COM", "display_name": "B", "password": "super-secret-1"},
    )
    assert second.status_code == 409


@pytest.mark.asyncio
async def test_register_invalid_email(client):
    resp = await client.post(
        "/api/v1/auth/register",
        json={"email": "not-an-email", "display_name": "X", "password": "super-secret-1"},
    )
    assert resp.status_code == 422
    body = resp.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert "details" in body["error"]


@pytest.mark.asyncio
async def test_register_weak_password(client):
    resp = await client.post(
        "/api/v1/auth/register",
        json={"email": "weak@example.com", "display_name": "W", "password": "short"},
    )
    assert resp.status_code == 422
    body = resp.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.asyncio
async def test_register_missing_required_field_returns_validation_error(client):
    """POST with no email/display_name/password → 422 VALIDATION_ERROR."""
    resp = await client.post("/api/v1/auth/register", json={})
    assert resp.status_code == 422
    body = resp.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert body["error"]["message"] == "Validation failed"
    errors = body["error"]["details"]["errors"]
    locs = {tuple(e["loc"]) for e in errors}
    assert ("body", "email") in locs
    assert ("body", "display_name") in locs
    assert ("body", "password") in locs


@pytest.mark.asyncio
async def test_login_success_sets_cookie(client, registered_user):
    email, password, _ = registered_user
    resp = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    body = resp.json()
    tokens = body["tokens"]
    assert tokens["access_token"]
    assert tokens["refresh_token"] == ""
    assert tokens["token_type"] == "Bearer"
    assert resp.cookies.get(REFRESH_COOKIE_NAME)


# ===================================================================
# REFRESH (cookie-based rotation)
# ===================================================================


@pytest.mark.asyncio
async def test_refresh_rotates_token_via_cookie(client, authed_user):
    resp = await client.post(
        "/api/v1/auth/refresh",
        cookies={REFRESH_COOKIE_NAME: authed_user["refresh_token"]},
    )
    assert resp.status_code == 200
    body = resp.json()
    tokens = body["tokens"]
    assert tokens["access_token"]
    assert tokens["refresh_token"] == ""
    new_cookie = resp.cookies.get(REFRESH_COOKIE_NAME)
    assert new_cookie and new_cookie != authed_user["refresh_token"]


@pytest.mark.asyncio
async def test_refresh_missing_cookie_is_401(client):
    resp = await client.post("/api/v1/auth/refresh")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_refresh_reuse_of_revoked_token_is_rejected(client, authed_user):
    old = authed_user["refresh_token"]
    first = await client.post("/api/v1/auth/refresh", cookies={REFRESH_COOKIE_NAME: old})
    assert first.status_code == 200
    second = await client.post("/api/v1/auth/refresh", cookies={REFRESH_COOKIE_NAME: old})
    assert second.status_code == 401


@pytest.mark.asyncio
async def test_refresh_token_family_reuse_revokes_whole_family(client, session):
    """Replaying an already-rotated token revokes every sibling in the family."""
    session.add(
        User(
            email="alice@example.com",
            display_name="Alice",
            password_hash=hash_password("super-secret-1"),
        )
    )
    await session.commit()
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "super-secret-1"},
    )
    assert login.status_code == 200
    t0 = login.cookies.get(REFRESH_COOKIE_NAME)

    r1 = await client.post("/api/v1/auth/refresh", cookies={REFRESH_COOKIE_NAME: t0})
    assert r1.status_code == 200
    t1 = r1.cookies.get(REFRESH_COOKIE_NAME)

    r2 = await client.post("/api/v1/auth/refresh", cookies={REFRESH_COOKIE_NAME: t1})
    assert r2.status_code == 200
    t2 = r2.cookies.get(REFRESH_COOKIE_NAME)

    # Attacker replays stale t0 -> triggers family revoke.
    replay = await client.post("/api/v1/auth/refresh", cookies={REFRESH_COOKIE_NAME: t0})
    assert replay.status_code == 401

    # Live descendant t2 must now ALSO be dead.
    after = await client.post("/api/v1/auth/refresh", cookies={REFRESH_COOKIE_NAME: t2})
    assert after.status_code == 401

    rows = (await session.execute(select(RefreshToken))).scalars().all()
    fams = {r.family_id for r in rows}
    assert len(fams) == 1
    assert len(rows) == 3
    assert all(r.revoked_at is not None for r in rows)


@pytest.mark.asyncio
async def test_refresh_token_stored_hashed_not_plaintext(client, session):
    session.add(
        User(
            email="alice@example.com",
            display_name="Alice",
            password_hash=hash_password("super-secret-1"),
        )
    )
    await session.commit()
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": "alice@example.com", "password": "super-secret-1"},
    )
    assert login.status_code == 200
    raw = login.cookies.get(REFRESH_COOKIE_NAME)
    assert raw
    expected_hash = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    row = (await session.execute(select(RefreshToken))).scalar_one()
    assert row.token_hash == expected_hash
    assert raw not in row.token_hash
    assert raw not in row.id
    assert raw not in row.family_id
    assert raw not in row.user_id


# ===================================================================
# ME / AUTH DEPENDENCY
# ===================================================================


@pytest.mark.asyncio
async def test_me_requires_auth(client):
    resp = await client.get("/api/v1/auth/me")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_me_returns_user(client, authed_user):
    resp = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {authed_user['access_token']}"},
    )
    assert resp.status_code == 200
    assert resp.json()["email"] == authed_user["email"]


@pytest.mark.asyncio
async def test_expired_access_token_is_401(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={"email": "exp@example.com", "display_name": "E", "password": "super-secret-1"},
    )
    uid = reg.json()["user"]["id"]
    now = datetime.now(UTC)
    stale = pyjwt.encode(
        {
            "sub": uid,
            "email": "exp@example.com",
            "iat": now - timedelta(hours=2),
            "exp": now - timedelta(minutes=1),
            "type": "access",
        },
        cfg.settings.secret_key,
        algorithm="HS256",
    )
    resp = await client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {stale}"})
    assert resp.status_code == 401


# ===================================================================
# LOGOUT
# ===================================================================


@pytest.mark.asyncio
async def test_logout_revokes_token_and_clears_cookie(client, authed_user):
    resp = await client.post(
        "/api/v1/auth/logout",
        cookies={REFRESH_COOKIE_NAME: authed_user["refresh_token"]},
    )
    assert resp.status_code == 204
    refresh = await client.post(
        "/api/v1/auth/refresh",
        cookies={REFRESH_COOKIE_NAME: authed_user["refresh_token"]},
    )
    assert refresh.status_code == 401


# ===================================================================
# RATE LIMITING
# ===================================================================


@pytest.mark.asyncio
async def test_login_rate_limit_429_on_eleventh_request(client, registered_user):
    """rate_limit_auth allows 10/min; the 11th login returns 429."""
    email, password, _ = registered_user
    codes = []
    for _ in range(11):
        r = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
        codes.append(r.status_code)
    assert codes[:10] == [200] * 10
    assert codes[10] == 429


@pytest.mark.asyncio
async def test_login_wrong_password(client, registered_user):
    email, _, _ = registered_user
    resp = await client.post(
        "/api/v1/auth/login", json={"email": email, "password": "wrong-pass-9"}
    )
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "UNAUTHORIZED"


@pytest.mark.asyncio
async def test_login_unknown_email(client):
    resp = await client.post(
        "/api/v1/auth/login", json={"email": "ghost@example.com", "password": "whatever-9"}
    )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_login_case_insensitive_email(client, registered_user):
    email, password, _ = registered_user
    resp = await client.post(
        "/api/v1/auth/login", json={"email": email.upper(), "password": password}
    )
    assert resp.status_code == 200
