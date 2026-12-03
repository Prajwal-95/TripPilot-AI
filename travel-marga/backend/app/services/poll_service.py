"""Gamification poll & decision wheel service (Suite 6)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.poll_options import TripPollOption
from app.models.polls import TripPoll


class PollService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_polls(self, trip_id: str) -> list[dict[str, Any]]:
        polls_res = await self.session.execute(select(TripPoll).where(TripPoll.trip_id == trip_id))
        polls = list(polls_res.scalars().all())
        result = []
        for p in polls:
            opts_res = await self.session.execute(select(TripPollOption).where(TripPollOption.poll_id == p.id))
            options = list(opts_res.scalars().all())
            result.append({
                "id": p.id,
                "trip_id": p.trip_id,
                "creator_id": p.creator_id,
                "question": p.question,
                "is_closed": p.is_closed,
                "options": [
                    {
                        "id": o.id,
                        "text": o.text,
                        "vote_count": o.vote_count,
                        "voted_user_ids": o.voted_user_ids,
                    }
                    for o in options
                ],
            })
        return result

    async def create_poll(self, trip_id: str, creator_id: str, question: str, options: list[str]) -> TripPoll:
        poll = TripPoll(trip_id=trip_id, creator_id=creator_id, question=question)
        self.session.add(poll)
        await self.session.flush()

        for opt_text in options:
            opt = TripPollOption(poll_id=poll.id, text=opt_text)
            self.session.add(opt)
        await self.session.flush()
        await self.session.refresh(poll)
        return poll

    async def vote(self, poll_id: str, option_id: str, user_id: str) -> TripPollOption:
        option = await self.session.get(TripPollOption, option_id)
        if option is None or option.poll_id != poll_id:
            raise NotFoundError("Poll option not found")

        # Remove previous vote for this user in this poll if any
        poll_opts_res = await self.session.execute(select(TripPollOption).where(TripPollOption.poll_id == poll_id))
        for opt in poll_opts_res.scalars().all():
            opt.remove_vote(user_id)

        option.add_vote(user_id)
        await self.session.flush()
        await self.session.refresh(option)
        return option