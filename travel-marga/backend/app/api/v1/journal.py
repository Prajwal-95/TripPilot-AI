"""Journal routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.journal_service import JournalService
from app.models.members import TripMember
from sqlalchemy import select

router = APIRouter()


def _format_entry(e: Any) -> dict[str, Any]:
    return {
        "id": e.id,
        "trip_id": e.trip_id,
        "author_id": e.author_id,
        "day_number": e.day_number,
        "title": e.title,
        "content_md": e.content_md,
        "location_tag": e.location_tag,
        "photo_urls": e.photo_urls or [],
        "is_public_story": e.is_public_story,
        "share_slug": e.share_slug,
        "created_at": e.created_at.isoformat() if e.created_at else "",
        "updated_at": e.updated_at.isoformat() if e.updated_at else "",
    }


@router.get(
    "/trips/{trip_id}/journal",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_journal(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    svc = JournalService(db)
    entries = await svc.list_entries(trip_id)
    await db.commit()
    return [_format_entry(e) for e in entries]


@router.post(
    "/trips/{trip_id}/journal",
    status_code=201,
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def create_journal(
    trip_id: str,
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    svc = JournalService(db)
    entry = await svc.create_entry(trip_id, user.id, body)
    await db.commit()
    return _format_entry(entry)


@router.put("/journal/{entry_id}")
async def update_journal(
    entry_id: str,
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    svc = JournalService(db)
    # check ownership/role
    from app.models.journal import JournalEntry
    entry = await db.get(JournalEntry, entry_id)
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Journal entry not found")
    # get member role
    res = await db.execute(select(TripMember).where(TripMember.trip_id == entry.trip_id, TripMember.user_id == user.id))
    member = res.scalar_one_or_none()
    is_owner = member.role == MemberRole.OWNER.value if member else False
    updated = await svc.update_entry(entry_id, user.id, is_owner, body)
    await db.commit()
    return _format_entry(updated)


@router.delete("/journal/{entry_id}", status_code=204, response_model=None)
async def delete_journal(
    entry_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = JournalService(db)
    from app.models.journal import JournalEntry
    entry = await db.get(JournalEntry, entry_id)
    if entry is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Journal entry not found")
    res = await db.execute(select(TripMember).where(TripMember.trip_id == entry.trip_id, TripMember.user_id == user.id))
    member = res.scalar_one_or_none()
    is_owner = member.role == MemberRole.OWNER.value if member else False
    await svc.delete_entry(entry_id, user.id, is_owner)
    await db.commit()
    return None


@router.post(
    "/trips/{trip_id}/journal/publish-story",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def publish_story(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    svc = JournalService(db)
    res = await svc.publish_story(trip_id)
    await db.commit()
    return res


router_public = APIRouter()


@router_public.get("/public/stories/{share_slug}")
async def get_public_story(share_slug: str, db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    svc = JournalService(db)
    entry = await svc.get_public_story(share_slug)
    await db.commit()
    return _format_entry(entry)
