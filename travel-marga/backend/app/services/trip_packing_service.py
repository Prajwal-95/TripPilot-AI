"""AI smart packing list & shared group checklist service.

Personal items (``scope == 'personal'``) are private to their owner; group
items (``scope == 'group'``) are shared across the trip.  ``generate`` asks the
configured LLM provider for a tailored list (destination / season / duration /
planned activities) and gracefully falls back to a curated static list when the
provider is unavailable or returns an unusable payload.
"""

from __future__ import annotations

import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError, ValidationError
from app.core.identity import resolve_identity
from app.core.logging import get_logger
from app.integrations.llm import get_llm_provider
from app.models.trips import Trip
from app.models.trip_packing_items import TripPackingItem
from app.services.itinerary_service import ItineraryService

logger = get_logger(__name__)

_PERSONAL_ORDER = ["clothing", "electronics", "documents", "toiletries", "health", "essentials"]
_GROUP_ORDER = ["group_gear", "essentials"]


class TripPackingService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    # ------------------------------------------------------------------ #
    # Lookups
    # ------------------------------------------------------------------ #
    async def _get(self, item_id: str) -> TripPackingItem:
        item = await self.session.get(TripPackingItem, item_id)
        if item is None:
            raise NotFoundError("Packing item not found")
        return item

    async def _display_name(self, user_id: str) -> str:
        # Best-effort: JWT metadata isn't available this deep in the service, so
        # enrich from traveler_profiles and fall back to the id. Never queries
        # the non-existent public.users table.
        name, _email = await resolve_identity(self.session, None, user_id)
        return name

    async def list_items(self, trip_id: str, current_user_id: str) -> dict[str, list[dict]]:
        result = await self.session.execute(
            select(TripPackingItem)
            .where(TripPackingItem.trip_id == trip_id)
            .order_by(TripPackingItem.created_at.asc())
        )
        items = list(result.scalars().all())

        personal: list[dict] = []
        group: list[dict] = []
        for it in items:
            if it.scope == "group":
                group.append(await self._serialize(it))
            elif it.owner_user_id == current_user_id:
                personal.append(await self._serialize(it))

        personal.sort(key=lambda d: (_PERSONAL_ORDER.index(d["category"])
                                     if d["category"] in _PERSONAL_ORDER else 99, d["item_name"]))
        group.sort(key=lambda d: (_GROUP_ORDER.index(d["category"])
                                  if d["category"] in _GROUP_ORDER else 99, d["item_name"]))
        return {"personal_items": personal, "group_items": group}

    async def _serialize(self, item: TripPackingItem) -> dict:
        return {
            "id": item.id,
            "trip_id": item.trip_id,
            "scope": item.scope,
            "owner_user_id": item.owner_user_id,
            "category": item.category,
            "item_name": item.item_name,
            "quantity": item.quantity,
            "is_packed": item.is_packed,
            "claimed_by_id": item.claimed_by_id,
            "claimed_by_name": item.claimed_by_name,
            "created_at": item.created_at.isoformat() if item.created_at else "",
        }

    # ------------------------------------------------------------------ #
    # Mutations
    # ------------------------------------------------------------------ #
    async def add_item(
        self,
        trip_id: str,
        *,
        current_user_id: str,
        item_name: str,
        category: str,
        quantity: int,
        scope: str,
    ) -> TripPackingItem:
        if scope == "group" and category not in ("group_gear", "essentials"):
            raise ValidationError("Group items must use the 'group_gear' or 'essentials' category")
        if scope == "personal" and category not in ("clothing", "electronics", "documents",
                                                    "toiletries", "health", "essentials"):
            raise ValidationError("Personal items must use a personal category")

        item = TripPackingItem(
            trip_id=trip_id,
            scope=scope,
            owner_user_id=current_user_id if scope == "personal" else None,
            created_by_id=current_user_id,
            category=category,
            item_name=item_name,
            quantity=quantity,
            is_packed=False,
        )
        self.session.add(item)
        await self.session.flush()
        return item

    async def update_item(
        self, *, item_id: str, current_user_id: str, role: str, data: dict[str, Any]
    ) -> TripPackingItem:
        item = await self._get(item_id)

        # Claim / unclaim a group item.
        if "claim" in data and data["claim"] is not None:
            if item.scope != "group":
                raise ValidationError("Only group items can be claimed")
            if data["claim"]:
                name = await self._display_name(current_user_id)
                item.claimed_by_id = current_user_id
                item.claimed_by_name = name
            else:
                item.claimed_by_id = None
                item.claimed_by_name = None

        if data.get("is_packed") is not None:
            item.is_packed = bool(data["is_packed"])
        if data.get("quantity") is not None:
            item.quantity = int(data["quantity"])

        await self.session.flush()
        return item

    async def delete_item(self, *, item_id: str, current_user_id: str, role: str) -> None:
        item = await self._get(item_id)
        is_owner = role == "owner"
        is_personal_owner = item.scope == "personal" and item.owner_user_id == current_user_id
        is_group_creator = item.scope == "group" and item.created_by_id == current_user_id
        if not (is_owner or is_personal_owner or is_group_creator):
            raise ForbiddenError("You can only delete your own items or the trip owner can delete any")
        await self.session.delete(item)
        await self.session.flush()

    # ------------------------------------------------------------------ #
    # AI generation
    # ------------------------------------------------------------------ #
    async def _trip_context(self, trip_id: str) -> dict[str, Any]:
        trip = await self.session.get(Trip, trip_id)
        if trip is None:
            raise NotFoundError("Trip not found")
        activities: list[str] = []
        try:
            it = ItineraryService(self.session)
            version = await it.get_current(trip_id)
            if version is not None:
                by_day = await it.list_activities_by_day(version.id)
                for acts in by_day.values():
                    for a in acts:
                        if a.name:
                            activities.append(a.name)
        except Exception as exc:  # noqa: BLE001 - context is best-effort
            logger.warning("packing_context_activities_failed trip_id=%s err=%s", trip_id, exc)
        days = (trip.end_date - trip.start_date).days + 1
        return {
            "destination": trip.destination,
            "days": max(days, 1),
            "start_date": trip.start_date.isoformat(),
            "end_date": trip.end_date.isoformat(),
            "activities": activities,
        }

    async def generate(self, trip_id: str, *, current_user_id: str) -> dict[str, list[dict]]:
        ctx = await self._trip_context(trip_id)
        personal, group = await self._ai_items(ctx)

        # Avoid duplicates against what the user / group already has.
        existing = await self.list_items(trip_id, current_user_id)
        existing_personal = {d["item_name"].strip().lower() for d in existing["personal_items"]}
        existing_group = {d["item_name"].strip().lower() for d in existing["group_items"]}

        created_personal: list[dict] = []
        for raw in personal:
            name = str(raw.get("item_name", "")).strip()
            if not name or name.lower() in existing_personal:
                continue
            item = await self.add_item(
                trip_id,
                current_user_id=current_user_id,
                item_name=name,
                category=raw.get("category", "essentials"),
                quantity=int(raw.get("quantity", 1) or 1),
                scope="personal",
            )
            created_personal.append(await self._serialize(item))

        created_group: list[dict] = []
        for raw in group:
            name = str(raw.get("item_name", "")).strip()
            if not name or name.lower() in existing_group:
                continue
            item = await self.add_item(
                trip_id,
                current_user_id=current_user_id,
                item_name=name,
                category=raw.get("category", "group_gear"),
                quantity=int(raw.get("quantity", 1) or 1),
                scope="group",
            )
            created_group.append(await self._serialize(item))

        return {"personal_items": created_personal, "group_items": created_group}

    async def _ai_items(self, ctx: dict[str, Any]) -> tuple[list[dict], list[dict]]:
        """Ask the LLM for items; fall back to a curated list on any problem."""
        system_prompt = (
            "You are a meticulous travel packing assistant. Return ONLY compact JSON "
            'of the form {"personal": [{"category": <one of clothing|electronics|documents|'
            'toiletries|health|essentials>, "item_name": <short>, "quantity": <int>=1}], '
            '"group": [{"category": <group_gear|essentials>, "item_name": <short>, '
            '"quantity": <int>=1}]}. 15-22 personal items and 4-6 shared group items. '
            "Be practical and destination/season/activity specific. No prose."
        )
        activities = ", ".join(ctx["activities"][:40]) or "general sightseeing"
        user_prompt = (
            f"Destination: {ctx['destination']}\n"
            f"Dates: {ctx['start_date']} to {ctx['end_date']} ({ctx['days']} days)\n"
            f"Planned activities: {activities}\n"
            "Generate the packing list JSON now."
        )
        try:
            provider = get_llm_provider()
            result = await provider.generate(system_prompt, user_prompt)
            personal = self._coerce_items(result.get("personal"), personal=True)
            group = self._coerce_items(result.get("group"), personal=False)
            if personal:
                return personal, group
            logger.info("packing_llm_empty_personal; using fallback")
        except Exception as exc:  # noqa: BLE001 - any provider issue → fallback
            logger.warning("packing_llm_generate_failed err=%s; using fallback", exc)
        return self._fallback_items(ctx)

    @staticmethod
    def _coerce_items(raw: Any, *, personal: bool) -> list[dict]:
        if not isinstance(raw, list):
            return []
        allowed = ({ "clothing", "electronics", "documents", "toiletries", "health", "essentials" }
                   if personal else { "group_gear", "essentials" })
        out: list[dict] = []
        for entry in raw:
            if not isinstance(entry, dict):
                continue
            name = str(entry.get("item_name") or entry.get("name") or "").strip()
            if not name:
                continue
            category = str(entry.get("category") or "essentials").strip()
            if category not in allowed:
                category = "essentials"
            try:
                qty = int(entry.get("quantity", 1) or 1)
            except (TypeError, ValueError):
                qty = 1
            out.append({"item_name": name[:200], "category": category, "quantity": max(qty, 1)})
        return out

    @staticmethod
    def _fallback_items(ctx: dict[str, Any]) -> tuple[list[dict], list[dict]]:
        days = ctx["days"]
        shirts = min(max(days, 2), 8)
        activities = " ".join(ctx["activities"]).lower()
        personal: list[dict] = [
            {"category": "clothing", "item_name": "T-shirts", "quantity": shirts},
            {"category": "clothing", "item_name": "Underwear", "quantity": shirts},
            {"category": "clothing", "item_name": "Comfortable walking shoes", "quantity": 1},
            {"category": "clothing", "item_name": "Light jacket / layer", "quantity": 1},
            {"category": "clothing", "item_name": "Sleepwear", "quantity": 1},
            {"category": "electronics", "item_name": "Phone charger", "quantity": 1},
            {"category": "electronics", "item_name": "Power bank", "quantity": 1},
            {"category": "electronics", "item_name": "Headphones", "quantity": 1},
            {"category": "documents", "item_name": "ID / passport", "quantity": 1},
            {"category": "documents", "item_name": "Booking confirmations", "quantity": 1},
            {"category": "documents", "item_name": "Travel insurance details", "quantity": 1},
            {"category": "toiletries", "item_name": "Toothbrush & toothpaste", "quantity": 1},
            {"category": "toiletries", "item_name": "Sunscreen", "quantity": 1},
            {"category": "toiletries", "item_name": "Personal hygiene kit", "quantity": 1},
            {"category": "health", "item_name": "Prescription medicines", "quantity": 1},
            {"category": "health", "item_name": "Hand sanitizer", "quantity": 1},
            {"category": "essentials", "item_name": "Reusable water bottle", "quantity": 1},
            {"category": "essentials", "item_name": "Day backpack", "quantity": 1},
        ]
        if any(k in activities for k in ("hike", "trek", "mountain", "nature")):
            personal.append({"category": "clothing", "item_name": "Hiking socks", "quantity": 2})
            personal.append({"category": "health", "item_name": "Blister plasters", "quantity": 1})
        if any(k in activities for k in ("beach", "swim", "snorkel")):
            personal.append({"category": "clothing", "item_name": "Swimwear", "quantity": 1})
            personal.append({"category": "toiletries", "item_name": "After-sun lotion", "quantity": 1})
        if any(k in activities for k in ("temple", "church", "mosque", "religious")):
            personal.append({"category": "clothing", "item_name": "Modest cover-up", "quantity": 1})

        group: list[dict] = [
            {"category": "group_gear", "item_name": "First-aid kit", "quantity": 1},
            {"category": "group_gear", "item_name": "Multi-port charger", "quantity": 1},
            {"category": "group_gear", "item_name": "Board games / cards", "quantity": 1},
            {"category": "essentials", "item_name": "Booking printouts", "quantity": 1},
            {"category": "group_gear", "item_name": "Portable power strip", "quantity": 1},
        ]
        return personal[:22], group[:6]