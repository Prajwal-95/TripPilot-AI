"""Comment + reaction service with membership and target validation."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError, ValidationError
from app.models.comment import Comment, CommentTargetType
from app.models.days import Day
from app.models.activities import Activity
from app.models.members import MemberRole, TripMember
from app.models.reaction import Reaction, ReactionTargetType
from app.models.trips import Trip


def _user_dict(u) -> dict:
    return {"id": u.id, "email": u.email, "display_name": u.display_name}


class CommentService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def _ensure_member(self, trip_id: str, user_id: str) -> TripMember:
        result = await self.session.execute(
            select(TripMember).where(
                TripMember.trip_id == trip_id,
                TripMember.user_id == user_id,
            )
        )
        member = result.scalar_one_or_none()
        if member is None:
            raise NotFoundError("Trip not found")
        return member

    async def _ensure_target(self, trip_id: str, target_type: str, target_id: str) -> None:
        if target_type == CommentTargetType.DAY.value:
            day = await self.session.get(Day, target_id)
            if day is None:
                raise NotFoundError("Target day not found")
        elif target_type == CommentTargetType.ACTIVITY.value:
            act = await self.session.get(Activity, target_id)
            if act is None:
                raise NotFoundError("Target activity not found")
        else:
            raise ValidationError(f"Invalid target_type: {target_type}")

    async def add_comment(
        self, trip_id: str, user_id: str, target_type: str, target_id: str, content: str
    ) -> Comment:
        await self._ensure_member(trip_id, user_id)
        await self._ensure_target(trip_id, target_type, target_id)

        comment = Comment(
            trip_id=trip_id,
            user_id=user_id,
            target_type=CommentTargetType(target_type),
            target_id=target_id,
            content=content,
        )
        self.session.add(comment)
        await self.session.flush()
        await self.session.refresh(comment)
        return comment

    async def list_comments(
        self, trip_id: str, target_type: str, target_id: str, page: int = 1, per_page: int = 50
    ) -> tuple[list[Comment], int]:
        base = (
            select(Comment)
            .where(
                Comment.trip_id == trip_id,
                Comment.target_type == CommentTargetType(target_type),
                Comment.target_id == target_id,
                Comment.deleted_at.is_(None),
            )
            .order_by(Comment.created_at.asc())
        )
        count_stmt = select(func.count()).select_from(base.subquery())
        total = int((await self.session.execute(count_stmt)).scalar() or 0)
        offset = (page - 1) * per_page
        result = await self.session.execute(base.offset(offset).limit(per_page))
        return list(result.scalars().all()), total

    async def delete_comment(self, comment_id: str, user_id: str, is_owner: bool) -> None:
        comment = await self.session.get(Comment, comment_id)
        if comment is None or comment.is_deleted:
            raise NotFoundError("Comment not found")
        if comment.user_id != user_id and not is_owner:
            raise ForbiddenError("Can only delete your own comments")
        comment.deleted_at = datetime.now(UTC)
        await self.session.flush()

    async def toggle_reaction(
        self, trip_id: str, user_id: str, target_type: str, target_id: str, emoji: str
    ) -> tuple[bool, Reaction | None]:
        await self._ensure_member(trip_id, user_id)
        # validate target type enum
        ReactionTargetType(target_type)

        result = await self.session.execute(
            select(Reaction).where(
                Reaction.trip_id == trip_id,
                Reaction.user_id == user_id,
                Reaction.target_type == ReactionTargetType(target_type),
                Reaction.target_id == target_id,
                Reaction.emoji == emoji,
            )
        )
        existing = result.scalar_one_or_none()
        if existing is not None:
            await self.session.delete(existing)
            await self.session.flush()
            return False, None
        reaction = Reaction(
            trip_id=trip_id,
            user_id=user_id,
            target_type=ReactionTargetType(target_type),
            target_id=target_id,
            emoji=emoji,
        )
        self.session.add(reaction)
        await self.session.flush()
        await self.session.refresh(reaction)
        return True, reaction

    async def get_reactions(
        self, trip_id: str, target_type: str, target_id: str
    ) -> list[dict]:
        ReactionTargetType(target_type)
        result = await self.session.execute(
            select(Reaction).where(
                Reaction.trip_id == trip_id,
                Reaction.target_type == ReactionTargetType(target_type),
                Reaction.target_id == target_id,
            )
        )
        reactions = list(result.scalars().all())
        agg: dict[str, dict] = {}
        for r in reactions:
            if r.emoji not in agg:
                agg[r.emoji] = {"emoji": r.emoji, "count": 0, "user_ids": []}
            agg[r.emoji]["count"] += 1
            agg[r.emoji]["user_ids"].append(r.user_id)
        return list(agg.values())