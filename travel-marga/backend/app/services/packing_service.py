"""Shared packing checklist service."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models.members import MemberRole, TripMember
from app.models.packing_item import PackingItem
from app.models.trips import Trip
from app.models.users import User


class PackingService:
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

    async def _ensure_owner_or_admin(self, trip_id: str, user_id: str) -> TripMember:
        member = await self._ensure_member(trip_id, user_id)
        if member.role not in (MemberRole.OWNER,):
            raise NotFoundError("Trip not found")
        return member

    async def add_item(self, trip_id: str, user_id: str, data: dict) -> PackingItem:
        await self._ensure_member(trip_id, user_id)
        item = PackingItem(
            trip_id=trip_id,
            name=data["name"],
            category=data.get("category", "General"),
            quantity=data.get("quantity", 1),
            assigned_to=data.get("assigned_to"),
            created_by=user_id,
        )
        self.session.add(item)
        await self.session.flush()
        await self.session.refresh(item)
        return item

    async def bulk_add(self, trip_id: str, user_id: str, items: list[dict]) -> list[PackingItem]:
        await self._ensure_member(trip_id, user_id)
        created = []
        for data in items:
            item = PackingItem(
                trip_id=trip_id,
                name=data["name"],
                category=data.get("category", "General"),
                quantity=data.get("quantity", 1),
                assigned_to=data.get("assigned_to"),
                created_by=user_id,
            )
            self.session.add(item)
            created.append(item)
        await self.session.flush()
        for it in created:
            await self.session.refresh(it)
        return created

    async def update_item(self, item_id: str, user_id: str, data: dict) -> PackingItem:
        item = await self.session.get(PackingItem, item_id)
        if item is None:
            raise NotFoundError("Item not found")
        if data.get("is_packed") is True and not item.is_packed:
            item.is_packed = True
            item.packed_by = user_id
            item.packed_at = datetime.now(UTC)
        elif data.get("is_packed") is False and item.is_packed:
            item.is_packed = False
            item.packed_by = None
            item.packed_at = None
        for k in ("name", "category", "quantity", "assigned_to"):
            if k in data and data[k] is not None:
                setattr(item, k, data[k])
        item.updated_at = datetime.now(UTC)
        await self.session.flush()
        await self.session.refresh(item)
        return item

    async def delete_item(self, item_id: str, user_id: str, is_owner: bool) -> None:
        item = await self.session.get(PackingItem, item_id)
        if item is None:
            raise NotFoundError("Item not found")
        if item.created_by != user_id and not is_owner:
            raise NotFoundError("Item not found")
        await self.session.delete(item)
        await self.session.flush()

    async def list_items(
        self, trip_id: str, category: str | None = None,
        assigned_to: str | None = None, is_packed: bool | None = None
    ) -> list[PackingItem]:
        q = select(PackingItem).where(PackingItem.trip_id == trip_id)
        if category is not None:
            q = q.where(PackingItem.category == category)
        if assigned_to is not None:
            q = q.where(PackingItem.assigned_to == assigned_to)
        if is_packed is not None:
            q = q.where(PackingItem.is_packed == is_packed)
        result = await self.session.execute(q.order_by(PackingItem.created_at.desc()))
        return list(result.scalars().all())

    async def get_summary(self, trip_id: str) -> dict:
        items = await self.list_items(trip_id)
        total = len(items)
        packed = sum(1 for i in items if i.is_packed)
        by_cat: dict[str, dict[str, int]] = {}
        for i in items:
            c = i.category or "General"
            if c not in by_cat:
                by_cat[c] = {"total": 0, "packed": 0}
            by_cat[c]["total"] += 1
            if i.is_packed:
                by_cat[c]["packed"] += 1
        return {
            "trip_id": trip_id,
            "total_items": total,
            "packed_items": packed,
            "completion_pct": round(packed / total * 100, 1) if total else 0.0,
            "by_category": by_cat,
        }