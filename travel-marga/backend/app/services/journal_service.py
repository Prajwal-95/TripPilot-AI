"""Journal service."""

from __future__ import annotations

import secrets
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.journal import JournalEntry


class JournalService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_entries(self, trip_id: str) -> list[JournalEntry]:
        result = await self.session.execute(
            select(JournalEntry).where(JournalEntry.trip_id == trip_id).order_by(JournalEntry.created_at.desc())
        )
        return list(result.scalars().all())

    async def create_entry(self, trip_id: str, author_id: str, data: dict[str, Any]) -> JournalEntry:
        if data.get("photo_urls") and not isinstance(data["photo_urls"], list):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="photo_urls must be array")
        entry = JournalEntry(
            trip_id=trip_id,
            author_id=author_id,
            day_number=data.get("day_number"),
            title=data.get("title") or "",
            content_md=data.get("content_md") or "",
            location_tag=data.get("location_tag") or "",
            photo_urls=data.get("photo_urls") or [],
            is_public_story=bool(data.get("is_public_story", False)),
        )
        self.session.add(entry)
        await self.session.flush()
        await self.session.refresh(entry)
        return entry

    async def update_entry(self, entry_id: str, author_id: str, is_owner: bool, data: dict[str, Any]) -> JournalEntry:
        entry = await self.session.get(JournalEntry, entry_id)
        if entry is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Journal entry not found")
        if entry.author_id != author_id and not is_owner:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed")
        for k in ["day_number", "title", "content_md", "location_tag", "photo_urls", "is_public_story"]:
            if k in data:
                if k == "photo_urls" and not isinstance(data[k], list):
                    raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="photo_urls must be array")
                setattr(entry, k, data[k])
        await self.session.flush()
        await self.session.refresh(entry)
        return entry

    async def delete_entry(self, entry_id: str, author_id: str, is_owner: bool) -> None:
        entry = await self.session.get(JournalEntry, entry_id)
        if entry is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Journal entry not found")
        if entry.author_id != author_id and not is_owner:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed")
        await self.session.delete(entry)
        await self.session.flush()

    async def publish_story(self, trip_id: str) -> dict[str, Any]:
        # Publish first entry or create share slug
        result = await self.session.execute(
            select(JournalEntry).where(JournalEntry.trip_id == trip_id).order_by(JournalEntry.created_at.asc()).limit(1)
        )
        entry = result.scalar_one_or_none()
        if entry is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No journal entries to publish")
        if not entry.share_slug:
            slug = secrets.token_urlsafe(16)
            entry.share_slug = slug
            entry.is_public_story = True
            await self.session.flush()
        return {"share_slug": entry.share_slug}

    async def get_public_story(self, share_slug: str) -> JournalEntry:
        result = await self.session.execute(select(JournalEntry).where(JournalEntry.share_slug == share_slug))
        entry = result.scalar_one_or_none()
        if entry is None or not entry.is_public_story:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
        return entry
