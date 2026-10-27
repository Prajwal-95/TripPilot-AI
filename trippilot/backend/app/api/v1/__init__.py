"""API v1 router: mounts all /api/v1 sub-routers."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.auth import router as auth_router
from app.api.v1.invites import router as invites_router
from app.api.v1.itinerary import router as itinerary_router
from app.api.v1.members import router as members_router
from app.api.v1.trips import router as trips_router

router = APIRouter(prefix="/api/v1")
router.include_router(auth_router, prefix="/auth", tags=["auth"])
router.include_router(trips_router, prefix="/trips", tags=["trips"])
router.include_router(itinerary_router, prefix="/trips", tags=["itinerary"])
router.include_router(members_router, prefix="/trips", tags=["members"])
router.include_router(invites_router, tags=["invites"])
