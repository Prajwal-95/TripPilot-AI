"""Gamification quest endpoints (Suite 6)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.quest_service import QuestService

router = APIRouter()


@router.get(
    "/{trip_id}/quests",
    response_model=list[dict[str, Any]],
    summary="List scavenger hunt quests for a trip",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def list_quests(
    trip_id: str,
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = QuestService(db)
    quests = await svc.list_quests(trip_id)
    return [
        {
            "id": q.id,
            "trip_id": q.trip_id,
            "title": q.title,
            "description": q.description,
            "points": q.points,
            "completed_by": q.completed_by,
            "completed_at": q.completed_at.isoformat() if q.completed_at else None,
            "verification_photo_id": q.verification_photo_id,
        }
        for q in quests
    ]


@router.post(
    "/{trip_id}/quests",
    response_model=dict[str, Any],
    status_code=201,
    summary="Create a scavenger hunt quest (EDITOR+)",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def create_quest(
    trip_id: str,
    body: dict[str, Any],
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = QuestService(db)
    quest = await svc.create_quest(trip_id, body)
    await db.commit()
    return {
        "id": quest.id,
        "trip_id": quest.trip_id,
        "title": quest.title,
        "description": quest.description,
        "points": quest.points,
    }


@router.post(
    "/{trip_id}/quests/{quest_id}/complete",
    response_model=dict[str, Any],
    summary="Mark a quest as complete (VIEWER+)",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def complete_quest(
    trip_id: str,
    quest_id: str,
    body: dict[str, Any],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    svc = QuestService(db)
    quest = await svc.complete_quest(quest_id, user.id, body.get("photo_id"))
    await db.commit()
    return {
        "id": quest.id,
        "completed_by": quest.completed_by,
        "completed_at": quest.completed_at.isoformat() if quest.completed_at else None,
    }