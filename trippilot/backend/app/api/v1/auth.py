"""Authentication routes: /api/v1/auth/*.

Refresh tokens are delivered as an httpOnly, Secure, SameSite cookie and are
NOT included in the JSON body (PRD requirement).  Access tokens stay in the
JSON body so SPA clients can read them for the Authorization header.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_current_user,
    rate_limit_auth,
    rate_limit_refresh,
    rate_limit_register,
)
from app.core.config import settings
from app.core.database import get_db
from app.core.logging import get_logger
from app.models.users import User
from app.schemas.auth import (
    LoginRequest,
    LogoutRequest,
    RegisterRequest,
    RegisterResponse,
    TokenResponse,
    UserResponse,
)
from app.services.auth_service import AuthService

logger = get_logger(__name__)

router = APIRouter()

# Refresh-token cookie name and lifetime (seconds).
REFRESH_COOKIE_NAME = "trippilot_refresh"
REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60  # 7 days


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=REFRESH_COOKIE_MAX_AGE,
        httponly=True,
        secure=settings.environment == "production",
        samesite="lax",
        path="/",
        domain=None,
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=settings.environment == "production",
        samesite="lax",
    )


def _tokens(access_token: str) -> TokenResponse:
    return TokenResponse(
        access_token=access_token,
        refresh_token="",  # refresh token is in the cookie, never in the body
        expires_in=settings.access_token_expires_minutes * 60,
    )


@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=201,
    summary="Create an account",
)
async def register(
    body: RegisterRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
    _rl: object = Depends(rate_limit_register),
) -> RegisterResponse:
    svc = AuthService(db)
    user = await svc.register(body.email, body.display_name, body.password)
    refresh = svc._issue_refresh(user.id, family_id=None)  # noqa: SLF001
    await db.flush()
    await svc.finalize_families()
    await db.commit()
    _set_refresh_cookie(response, refresh)
    return RegisterResponse(
        user=UserResponse.model_validate(user),
        tokens=_tokens(svc.make_access_token(user)),
    )


@router.post("/login", response_model=TokenResponse, summary="Login with email + password")
async def login(
    body: LoginRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
    _rl: object = Depends(rate_limit_auth),
) -> TokenResponse:
    svc = AuthService(db)
    user, refresh = await svc.login(body.email, body.password)
    await db.flush()
    await svc.finalize_families()
    await db.commit()
    _set_refresh_cookie(response, refresh)
    return _tokens(svc.make_access_token(user))


@router.post("/refresh", response_model=TokenResponse, summary="Rotate the refresh token")
async def refresh(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    _rl: object = Depends(rate_limit_refresh),
) -> TokenResponse:
    # Refresh token comes from the cookie (preferred) or, for backwards
    # compatibility during migration, from the JSON body.
    refresh_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Missing refresh token")

    svc = AuthService(db)
    user, new_refresh = await svc.refresh(refresh_token)
    _set_refresh_cookie(response, new_refresh)
    return _tokens(svc.make_access_token(user))


@router.post("/logout", status_code=204, summary="Revoke a refresh token")
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    body: LogoutRequest | None = None,
    _rl: object = Depends(rate_limit_auth),
) -> None:
    svc = AuthService(db)
    token = body.refresh_token if body else request.cookies.get(REFRESH_COOKIE_NAME)
    if token:
        await svc.logout(token)
    _clear_refresh_cookie(response)
    return None


@router.get("/me", response_model=UserResponse, summary="Current user profile")
async def me(user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(user)
