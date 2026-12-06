"""Authentication routes: /api/v1/auth/*.

With Supabase Auth handling signup/login/session on the client, these routes
are kept for:
- /auth/me — return the current user's profile from public.profiles
- /auth/profile — update the current user's profile
- /auth/register — local registration (for tests and fallback)
- /auth/login — local login (for tests and fallback)

Supabase handles sign-up, sign-in, sign-out, and token refresh natively on
the frontend via @supabase/supabase-js.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any
import secrets

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import select

from app.api.deps import get_current_user, get_supabase_service_client_dep, rate_limit_auth, rate_limit_register
import app.core.config as config
from app.core.database import get_db
from app.core.errors import ConflictError, GoneError, UnauthorizedError
from app.core.logging import get_logger
from app.core.security import create_access_token, hash_password, hash_token, verify_password
from app.core.supabase import run_supabase
from app.models.refresh_tokens import RefreshToken
from app.models.users import User
from app.schemas.auth import LoginRequest, RegisterRequest

logger = get_logger(__name__)

# Cookie name used for the refresh token. Set on /login and sent back by the
# client on /refresh. Kept here as a single source of truth so tests and the
# route handler always agree on the cookie key.
REFRESH_COOKIE_NAME = "travel-marga_refresh"

router = APIRouter()


@router.get("/me", summary="Current user profile")
async def me(
    user: dict = Depends(get_current_user),
    supabase=Depends(get_supabase_service_client_dep),
    db=Depends(get_db),
):
    """Return the current user's profile from public.profiles."""
    # Try to fetch existing profile from Supabase
    profile_resp = await run_supabase(
        lambda: supabase.from_("profiles").select("*").eq("id", user["id"]).single().execute()
    )

    if profile_resp.data:
        return profile_resp.data

    # Profile doesn't exist in Supabase (e.g. local-registered user).
    # Fall back to the SQLAlchemy users table — but the live Supabase DB has
    # NO public.users table, so swallow SQLAlchemyError and degrade gracefully.
    from sqlalchemy.exc import SQLAlchemyError
    from sqlalchemy import select as _select

    try:
        result = await db.execute(_select(User).where(User.id == user["id"]))
        db_user = result.scalar_one_or_none()
    except SQLAlchemyError:
        db_user = None
    if db_user:
        return {
            "id": db_user.id,
            "email": db_user.email,
            "display_name": db_user.display_name,
        }

    # Last resort: return local JWT info.
    return {"id": user["id"], "email": user.get("email", ""), "display_name": ""}


@router.patch("/profile", summary="Update current user profile")
async def update_profile(
    body: dict,
    user: dict = Depends(get_current_user),
    supabase=Depends(get_supabase_service_client_dep),
):
    """Update fields on the current user's profile."""
    allowed = {"display_name", "avatar_url", "bio", "preferred_currency", "timezone"}
    updates = {k: v for k, v in body.items() if k in allowed and v is not None}

    if not updates:
        raise HTTPException(status_code=400, detail="No valid fields to update")

    resp = await run_supabase(
        lambda: supabase.from_("profiles").update(updates).eq("id", user["id"]).select().single().execute()
    )

    if not resp.data:
        raise HTTPException(status_code=404, detail="Profile not found")

    return resp.data


@router.post("/logout", status_code=204, summary="Logout (revoke refresh token cookie)")
async def logout(
    response: Response,
    request: Request,
    db=Depends(get_db),
):
    """Revoke the refresh token identified by the cookie and clear it."""
    raw_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if raw_token:
        token_hash = hash_token(raw_token)
        rt = (
            await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
        ).scalar_one_or_none()
        if rt:
            rt.revoked_at = datetime.now(UTC)
            await db.flush()
    response.delete_cookie(key=REFRESH_COOKIE_NAME)
    return Response(status_code=204)


# ---------------------------------------------------------------------------
# Local auth endpoints (for tests and fallback when Supabase unavailable)
# ---------------------------------------------------------------------------


def _maybe_single_data(result: Any) -> dict[str, Any] | None:
    """Return ``result.data`` for a maybe_single query, or None when 0 rows.

    In supabase-py, ``.maybe_single().execute()`` returns ``None`` when no row
    matches. Dereferencing ``.data`` on that value raises AttributeError and
    turns an ordinary "not found" into a 500.
    """
    return result.data if result else None


@router.post("/register", status_code=status.HTTP_201_CREATED, summary="Register new user")
async def register(
    body: RegisterRequest,
    response: Response,
    db=Depends(get_db),
    _rl=Depends(rate_limit_register),
):
    """Register a new user with email and password (uses SQLAlchemy DB)."""
    email = body.email.lower().strip()
    display_name = body.display_name.strip()
    password = body.password

    # Check if user already exists
    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise ConflictError("Email already registered")

    # Create user in users table
    password_hash = hash_password(password)
    user = User(
        email=email,
        display_name=display_name or email.split("@")[0],
        password_hash=password_hash,
    )
    db.add(user)
    await db.flush()
    await db.refresh(user)

    # Generate JWT tokens
    access_token = create_access_token(user.id, user.email)
    raw_refresh_token = secrets.token_urlsafe(48)
    refresh_token_hash = hash_token(raw_refresh_token)
    family_id = str(user.id)

    # Store refresh token hash in SQLAlchemy (single source of truth)
    db.add(
        RefreshToken(
            user_id=user.id,
            family_id=family_id,
            token_hash=refresh_token_hash,
            expires_at=datetime.now(UTC) + timedelta(days=30),
        )
    )
    await db.flush()

    # Set refresh token cookie
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        httponly=True,
        secure=config.settings.force_https,
        samesite="lax",
        max_age=30 * 24 * 60 * 60,
    )

    return {
        "user": {
            "id": user.id,
            "email": user.email,
            "display_name": user.display_name,
        },
        "tokens": {
            "token_type": "Bearer",
            "access_token": access_token,
            "refresh_token": "",
            "expires_in": 3600,
        },
    }


@router.post("/login", summary="Login with email and password")
async def login(
    body: LoginRequest,
    response: Response,
    db=Depends(get_db),
    _rl=Depends(rate_limit_auth),
):
    """Login with email and password, return JWT tokens (uses SQLAlchemy DB)."""
    email = body.email.lower().strip()
    password = body.password

    # Find user by email
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if not user:
        raise UnauthorizedError("Invalid credentials")

    # Verify password
    if not verify_password(password, user.password_hash):
        raise UnauthorizedError("Invalid credentials")

    # Generate JWT tokens
    access_token = create_access_token(user.id, user.email)
    raw_refresh_token = secrets.token_urlsafe(48)
    refresh_token_hash = hash_token(raw_refresh_token)
    family_id = str(user.id)

    # Store refresh token hash in SQLAlchemy
    db.add(
        RefreshToken(
            user_id=user.id,
            family_id=family_id,
            token_hash=refresh_token_hash,
            expires_at=datetime.now(UTC) + timedelta(days=30),
        )
    )
    await db.flush()

    # Set refresh token cookie
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_refresh_token,
        httponly=True,
        secure=config.settings.force_https,
        samesite="lax",
        max_age=30 * 24 * 60 * 60,
    )

    return {
        "user": {
            "id": user.id,
            "email": user.email,
            "display_name": user.display_name,
        },
        "tokens": {
            "token_type": "Bearer",
            "access_token": access_token,
            "refresh_token": "",
            "expires_in": 3600,
        },
        # Backwards-compatible flat aliases (some clients read these directly).
        "access_token": access_token,
        "refresh_token": "",
        "token_type": "Bearer",
    }


@router.post("/refresh", summary="Rotate refresh token (cookie-based)")
async def refresh(
    response: Response,
    request: Request,
    db=Depends(get_db),
):
    """Rotate a refresh token: validate, revoke old, issue new, set cookie."""
    raw_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if not raw_token:
        raise UnauthorizedError("Missing refresh token cookie")

    token_hash = hash_token(raw_token)
    rt = (
        await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    ).scalar_one_or_none()

    if rt is None:
        raise UnauthorizedError("Invalid or expired refresh token")
    if rt.is_revoked:
        # Reuse detected — revoke the entire family.
        await db.execute(
            select(RefreshToken).where(RefreshToken.family_id == rt.family_id)
        )
        # SQLAlchemy bulk update:
        from sqlalchemy import update

        await db.execute(
            update(RefreshToken)
            .where(RefreshToken.family_id == rt.family_id)
            .values(revoked_at=datetime.now(UTC))
        )
        await db.commit()
        raise UnauthorizedError("Refresh token reuse detected; family revoked")
    if rt.is_expired:
        raise UnauthorizedError("Refresh token expired")

    # Revoke the current token and issue a new one in the same family.
    rt.revoked_at = datetime.now(UTC)
    new_raw = secrets.token_urlsafe(48)
    new_hash = hash_token(new_raw)
    db.add(
        RefreshToken(
            user_id=rt.user_id,
            family_id=rt.family_id,
            token_hash=new_hash,
            expires_at=datetime.now(UTC) + timedelta(days=30),
        )
    )
    await db.flush()

    # Issue new access token.
    user = await db.get(User, rt.user_id)
    if user is None:
        raise UnauthorizedError("User no longer exists")
    access_token = create_access_token(user.id, user.email)

    # Set new refresh token cookie.
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=new_raw,
        httponly=True,
        secure=config.settings.force_https,
        samesite="lax",
        max_age=30 * 24 * 60 * 60,
    )

    return {
        "tokens": {
            "token_type": "Bearer",
            "access_token": access_token,
            "refresh_token": "",
            "expires_in": 3600,
        },
    }

