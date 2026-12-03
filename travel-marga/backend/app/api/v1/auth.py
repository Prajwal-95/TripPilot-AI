"""Authentication routes: /api/v1/auth/*.

With Supabase Auth handling signup/login/session on the client, these routes
are kept for:
- /auth/me — return the current user's profile from public.profiles
- /auth/profile — update the current user's profile

Supabase handles sign-up, sign-in, sign-out, and token refresh natively on
the frontend via @supabase/supabase-js.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.api.deps import get_current_user, get_supabase_service_client_dep
from app.core.logging import get_logger
from app.core.supabase import get_supabase_user_client, run_supabase

logger = get_logger(__name__)

router = APIRouter()


@router.get("/me", summary="Current user profile")
async def me(
    user: dict = Depends(get_current_user),
    supabase=Depends(get_supabase_service_client_dep),
):
    """Return the current user's profile from public.profiles."""
    # Try to fetch existing profile
    profile_resp = await run_supabase(
        lambda: supabase.from_("profiles").select("*").eq("id", user["id"]).single().execute()
    )

    if profile_resp.data:
        return profile_resp.data

    # Profile doesn't exist yet (e.g. user signed up via Supabase but trigger
    # didn't fire). Create one from Supabase auth metadata.
    user_resp = await run_supabase(
        lambda: supabase.from_("profiles").insert({
            "id": user["id"],
            "email": user.get("email", ""),
            "display_name": user.get("user_metadata", {}).get("display_name", ""),
        }).select().single().execute()
    )

    return user_resp.data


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


@router.post("/logout", status_code=204, summary="Logout (client-side invalidation)")
async def logout(
    response: Response,
    user: dict = Depends(get_current_user),
):
    """Logout is handled client-side by supabase.auth.signOut().

    This endpoint exists for API consistency and to invalidate any
    server-side sessions if they existed.
    """
    return Response(status_code=204)
