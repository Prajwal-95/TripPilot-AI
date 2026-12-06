"""Group poll & activity-vote service.

Polls support single-choice (replace) and multi-choice (toggle) voting, closing,
and live percentage tallies.  Activity votes are a per-user ``+1 / -1`` that can
be cleared with ``0``.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError, ValidationError
from app.models.activities import Activity
from app.models.days import Day
from app.models.group_poll_options import GroupPollOption
from app.models.group_poll_votes import GroupPollVote
from app.models.group_polls import GroupPoll
from app.models.itinerary_versions import ItineraryVersion
from app.models.vote import Vote


class GroupPollService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # ------------------------------------------------------------------ #
    # Polls
    # ------------------------------------------------------------------ #
    async def create_poll(
        self,
        trip_id: str,
        *,
        creator_id: str,
        creator_name: str,
        question: str,
        options: list[str],
        allow_multiple: bool,
    ) -> GroupPoll:
        poll = GroupPoll(
            trip_id=trip_id,
            created_by_id=creator_id,
            created_by_name=creator_name,
            question=question,
            allow_multiple=allow_multiple,
        )
        self.session.add(poll)
        await self.session.flush()
        for idx, text in enumerate(options):
            self.session.add(
                GroupPollOption(poll_id=poll.id, option_text=text, position=idx)
            )
        await self.session.flush()
        return poll

    async def _get_poll(self, poll_id: str) -> GroupPoll:
        poll = await self.session.get(GroupPoll, poll_id)
        if poll is None:
            raise NotFoundError("Poll not found")
        return poll

    async def _options(self, poll_id: str) -> list[GroupPollOption]:
        result = await self.session.execute(
            select(GroupPollOption)
            .where(GroupPollOption.poll_id == poll_id)
            .order_by(GroupPollOption.position.asc())
        )
        return list(result.scalars().all())

    async def _votes(self, poll_id: str) -> list[GroupPollVote]:
        result = await self.session.execute(
            select(GroupPollVote).where(GroupPollVote.poll_id == poll_id)
        )
        return list(result.scalars().all())

    async def cast_vote(
        self, *, poll_id: str, option_id: str, user_id: str, user_name: str
    ) -> dict:
        poll = await self._get_poll(poll_id)
        if poll.is_closed:
            raise ValidationError("Poll is closed")
        options = await self._options(poll_id)
        if not any(o.id == option_id for o in options):
            raise NotFoundError("Option not found in this poll")

        existing = [v for v in await self._votes(poll_id) if v.user_id == user_id]
        already = next((v for v in existing if v.option_id == option_id), None)

        if already is not None:
            # Toggle off.
            await self.session.delete(already)
        else:
            if not poll.allow_multiple:
                for v in existing:
                    await self.session.delete(v)
            self.session.add(
                GroupPollVote(
                    poll_id=poll_id,
                    option_id=option_id,
                    user_id=user_id,
                    user_name=user_name,
                )
            )
        await self.session.flush()
        return await self.serialize_poll(poll, user_id)

    async def close_poll(self, *, poll_id: str, user_id: str, role: str) -> dict:
        poll = await self._get_poll(poll_id)
        if role != "owner" and poll.created_by_id != user_id:
            raise ForbiddenError("Only the poll creator or the trip owner can close a poll")
        poll.is_closed = True
        await self.session.flush()
        return await self.serialize_poll(poll, user_id)

    async def list_polls(self, trip_id: str, current_user_id: str) -> list[dict]:
        result = await self.session.execute(
            select(GroupPoll)
            .where(GroupPoll.trip_id == trip_id)
            .order_by(GroupPoll.created_at.asc())
        )
        polls = list(result.scalars().all())
        return [await self.serialize_poll(p, current_user_id) for p in polls]

    async def serialize_poll(self, poll: GroupPoll, current_user_id: str) -> dict:
        options = await self._options(poll.id)
        votes = await self._votes(poll.id)
        total = len(votes)
        my_option_ids: list[str] = []
        option_dicts = []
        for o in options:
            o_votes = [v for v in votes if v.option_id == o.id]
            if any(v.user_id == current_user_id for v in o_votes):
                my_option_ids.append(o.id)
            pct = round((len(o_votes) / total) * 100, 1) if total else 0.0
            option_dicts.append(
                {
                    "id": o.id,
                    "option_text": o.option_text,
                    "position": o.position,
                    "vote_count": len(o_votes),
                    "percentage": pct,
                    "voter_names": [v.user_name for v in o_votes],
                    "voted_by_me": any(v.user_id == current_user_id for v in o_votes),
                }
            )
        return {
            "id": poll.id,
            "trip_id": poll.trip_id,
            "created_by_id": poll.created_by_id,
            "created_by_name": poll.created_by_name,
            "question": poll.question,
            "allow_multiple": poll.allow_multiple,
            "is_closed": poll.is_closed,
            "created_at": poll.created_at.isoformat() if poll.created_at else "",
            "total_votes": total,
            "current_user_option_ids": my_option_ids,
            "options": option_dicts,
        }

    # ------------------------------------------------------------------ #
    # Activity votes
    # ------------------------------------------------------------------ #
    async def activity_trip_id(self, activity_id: str) -> str | None:
        result = await self.session.execute(
            select(ItineraryVersion.trip_id)
            .join(Day, Day.itinerary_version_id == ItineraryVersion.id)
            .join(Activity, Activity.day_id == Day.id)
            .where(Activity.id == activity_id)
        )
        return result.scalars().first()

    async def set_activity_vote(
        self, *, trip_id: str, activity_id: str, user_id: str, vote: int
    ) -> dict:
        # Query by the UNIQUE key (activity_id, user_id) — NOT trip_id — so an
        # existing row is always found and we never blindly insert (which caused
        # ``UniqueViolationError: activity_votes_activity_id_user_id_key``).
        existing = (
            await self.session.execute(
                select(Vote).where(
                    Vote.activity_id == activity_id,
                    Vote.user_id == user_id,
                )
            )
        ).scalars().first()

        if vote == 0:
            # Explicit clear.
            if existing is not None:
                await self.session.delete(existing)
                await self.session.flush()
            return await self.activity_vote_summary(trip_id, activity_id, user_id)

        if existing is None:
            self.session.add(
                Vote(
                    trip_id=trip_id,
                    activity_id=activity_id,
                    user_id=user_id,
                    value=vote,
                )
            )
            await self.session.flush()
        elif existing.value == vote:
            # Same value clicked again -> toggle off.
            await self.session.delete(existing)
            await self.session.flush()
        else:
            # Different value -> update in place.
            existing.value = vote
            await self.session.flush()
        return await self.activity_vote_summary(trip_id, activity_id, user_id)

    async def activity_vote_summary(
        self, trip_id: str, activity_id: str, current_user_id: str
    ) -> dict:
        rows = list(
            (
                await self.session.execute(
                    select(Vote).where(
                        Vote.trip_id == trip_id,
                        Vote.activity_id == activity_id,
                    )
                )
            ).scalars().all()
        )
        up = sum(1 for r in rows if r.value == 1)
        down = sum(1 for r in rows if r.value == -1)
        mine = next((r.value for r in rows if r.user_id == current_user_id), 0)
        return {
            "activity_id": activity_id,
            "upvotes": up,
            "downvotes": down,
            "score": up - down,
            "user_vote": mine,
        }

    async def list_activity_votes(self, trip_id: str, current_user_id: str) -> list[dict]:
        result = await self.session.execute(
            select(Vote.activity_id).where(Vote.trip_id == trip_id)
        )
        activity_ids = list(dict.fromkeys(result.scalars().all()))
        return [
            await self.activity_vote_summary(trip_id, aid, current_user_id)
            for aid in activity_ids
        ]