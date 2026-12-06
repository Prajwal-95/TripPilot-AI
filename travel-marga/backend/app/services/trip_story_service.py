"""AI Trip Story & Social Caption Generator.

Turns a trip's itinerary (days, activities, must-see highlights, custom notes),
co-traveler names, and shared Google Drive album link into a ready-to-copy
social recap in one of three formats (instagram / whatsapp / blog) and four
tones (adventurous / funny / aesthetic / heartfelt).

The LLM is tried first; if the provider is unavailable or returns invalid
output we fall back to a crisp deterministic recap so the feature never fails
with ``500``/``502``. No database migrations are required — everything is
assembled from existing tables.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.identity import display_name_map
from app.core.logging import get_logger
from app.integrations.llm import get_llm_provider
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.members import TripMember
from app.models.trips import Trip

logger = get_logger(__name__)

VALID_FORMATS = ("instagram", "whatsapp", "blog")
VALID_TONES = ("adventurous", "funny", "aesthetic", "heartfelt")

_TONE_FLAVOR: dict[str, str] = {
    "adventurous": "bold, energetic, and full of wanderlust",
    "funny": "playful, witty, and casual with light humor",
    "aesthetic": "poetic, calm, and visually evocative",
    "heartfelt": "warm, sincere, and emotionally resonant",
}


def _fmt_date(d: date | None) -> str:
    if d is None:
        return ""
    return d.strftime("%b %d")


def _date_range(start: date | None, end: date | None) -> str:
    if start is None or end is None:
        return ""
    if start == end:
        return _fmt_date(start)
    return f"{_fmt_date(start)}–{_fmt_date(end)}"


def _slug_hashtag(text: str) -> str:
    cleaned = re.sub(r"[^0-9A-Za-z]+", "", text or "")
    return cleaned


def _build_hashtags(destination: str, title: str, fmt: str) -> list[str]:
    dest = _slug_hashtag(destination.split(",")[0] if destination else "")
    trip = _slug_hashtag(title)
    base = [
        "#TravelDiaries",
        "#Wanderlust",
        "#TripMemories",
        "#ExploreMore",
        "#TravelGram",
    ]
    if dest:
        base.insert(0, f"#{dest}")
        base.insert(1, f"#{dest}Diaries")
    if trip:
        base.append(f"#{trip}")
    base.extend(["#AdventureAwaits", "#GoodTimes", "#TravelCommunity", "#BucketList", "#RoamTheGlobe"])
    if fmt == "instagram":
        # 12-15 relevant tags.
        return base[:15]
    return base[:6]


async def _load_context(session: AsyncSession, trip: Trip) -> dict[str, Any]:
    version = (
        await session.execute(
            select(ItineraryVersion).where(
                ItineraryVersion.trip_id == trip.id,
                ItineraryVersion.is_current == True,  # noqa: E712
            )
        )
    ).scalar_one_or_none()

    days: list[dict[str, Any]] = []
    if version is not None:
        day_rows = list(
            (
                await session.execute(
                    select(Day)
                    .where(Day.itinerary_version_id == version.id)
                    .order_by(Day.day_index)
                )
            ).scalars().all()
        )
        for d in day_rows:
            acts = list(
                (
                    await session.execute(
                        select(Activity)
                        .where(Activity.day_id == d.id)
                        .order_by(Activity.position)
                    )
                ).scalars().all()
            )
            days.append(
                {
                    "day_index": d.day_index,
                    "date": d.date,
                    "theme": d.theme,
                    "activities": [
                        {
                            "name": a.name,
                            "category": a.category,
                            "start_time": a.start_time,
                            "priority": getattr(a, "priority", "flexible"),
                            "location_name": a.location_name,
                            "notes": a.notes,
                        }
                        for a in acts
                    ],
                }
            )

    member_rows = (
        await session.execute(
            select(TripMember.user_id).where(TripMember.trip_id == trip.id)
        )
    ).all()
    member_ids = [uid for (uid,) in member_rows if uid]
    name_map = await display_name_map(session, None, member_ids)
    members = [name_map.get(uid, uid) for uid in member_ids]

    return {
        "title": trip.title,
        "destination": trip.destination,
        "date_range": _date_range(trip.start_date, trip.end_date),
        "days": days,
        "members": members,
        "shared_drive_url": trip.shared_drive_url,
    }


def _context_block(ctx: dict[str, Any]) -> str:
    lines = [
        f"Trip title: {ctx['title']}",
        f"Destination: {ctx['destination']}",
        f"Dates: {ctx['date_range']}",
        f"Co-travelers: {', '.join(ctx['members']) if ctx['members'] else 'just me'}",
    ]
    if ctx.get("shared_drive_url"):
        lines.append(f"Shared photo album: {ctx['shared_drive_url']}")
    lines.append("Itinerary:")
    for d in ctx["days"]:
        theme = f" — {d['theme']}" if d.get("theme") else ""
        lines.append(f"  Day {d['day_index']} ({_fmt_date(d['date'])}){theme}")
        for a in d["activities"]:
            bits = [a["name"]]
            if a.get("location_name"):
                bits.append(f"@ {a['location_name']}")
            if a.get("priority") == "must_see":
                bits.append("[must-see]")
            line = "    • " + " ".join(bits)
            if a.get("notes"):
                line += f" — note: {a['notes']}"
            lines.append(line)
    return "\n".join(lines)


def _system_prompt(fmt: str, tone: str) -> str:
    flavor = _TONE_FLAVOR.get(tone, _TONE_FLAVOR["adventurous"])
    if fmt == "instagram":
        shape = (
            "Write a punchy Instagram caption: a scroll-stopping hook line, then "
            "day-by-day carousel slide highlights formatted exactly as 'Slide 1: ...', "
            "'Slide 2: ...' with clean spacing, and 12-15 relevant destination/travel "
            "hashtags at the end."
        )
    elif fmt == "whatsapp":
        shape = (
            "Write a warm, scannable WhatsApp group recap message with bullet "
            "highlights per day, a friendly co-traveler shoutout, and (only if a shared "
            "photo album link is provided) the album link neatly at the bottom so the "
            "whole group gets the full summary in one message."
        )
    else:  # blog
        shape = (
            "Write an engaging 3-5 paragraph travel journal blog story with markdown "
            "subheadings, top food/place highlights, and a closing takeaway. If a shared "
            "photo album link is provided, weave it in naturally."
        )
    return (
        "You are an expert travel writer and social media copywriter. The tone should be "
        f"{flavor}. {shape} Return ONLY JSON: "
        '{"title": str, "content": str (the full ready-to-post text including hashtags '
        'for instagram), "hashtags": [str, ...]}. No prose outside the JSON.'
    )


def _fallback(ctx: dict[str, Any], fmt: str, tone: str, include_drive: bool) -> dict[str, Any]:
    title = ctx["title"]
    dest = ctx["destination"]
    drange = ctx["date_range"]
    members = ctx["members"]
    drive = ctx.get("shared_drive_url")
    show_drive = bool(include_drive and drive)
    hashtags = _build_hashtags(dest, title, fmt)

    if fmt == "instagram":
        hook = {
            "adventurous": f"Adventure called — {dest} answered! 🌍✨",
            "funny": f"We went to {dest} and only lost our minds (and the group chat) a little 😅",
            "aesthetic": f"{dest}, in soft focus and golden light. 🤍",
            "heartfelt": f"Some places stay with you — {dest} is one of them. ❤️",
        }.get(tone, f"{dest} diaries ✨")
        parts = [f"{title}", "", hook, ""]
        for d in ctx["days"]:
            theme = f" — {d['theme']}" if d.get("theme") else ""
            parts.append(f"Slide {d['day_index']}: Day {d['day_index']}{theme}")
            for a in d["activities"]:
                star = " ⭐" if a.get("priority") == "must_see" else ""
                parts.append(f"  • {a['name']}{star}")
            parts.append("")
        parts.append(" ".join(hashtags))
        content = "\n".join(parts).strip()
    elif fmt == "whatsapp":
        parts = [f"✨ {title} — Trip Recap ✨", ""]
        if drange:
            parts.append(f"📍 {dest} · {drange}")
            parts.append("")
        for d in ctx["days"]:
            theme = f" — {d['theme']}" if d.get("theme") else ""
            parts.append(f"📅 Day {d['day_index']}{theme}")
            for a in d["activities"]:
                star = " ⭐" if a.get("priority") == "must_see" else ""
                parts.append(f"   • {a['name']}{star}")
            parts.append("")
        if members:
            shout = ", ".join(members[:-1]) + (f" & {members[-1]}" if len(members) > 1 else members[0])
            parts.append(f"🙌 Big shoutout to {shout} for the unforgettable memories!")
            parts.append("")
        if show_drive:
            parts.append("📸 Full photo album (view / upload):")
            parts.append(drive)
        content = "\n".join(parts).strip()
    else:  # blog
        parts = [f"# {title}", ""]
        intro = {
            "adventurous": f"Our {dest} adventure is the kind of trip you replay for years.",
            "funny": f"Nobody warned us that {dest} would be this much fun (or this chaotic).",
            "aesthetic": f"There is a quiet poetry to {dest} that photographs only half capture.",
            "heartfelt": f"{dest} gave us more than photos — it gave us a story we'll keep telling.",
        }.get(tone, f"Our journey through {dest}.")
        parts.append(intro)
        parts.append("")
        for d in ctx["days"]:
            theme = d.get("theme") or f"Day {d['day_index']}"
            parts.append(f"## {theme}")
            parts.append("")
            names = [a["name"] for a in d["activities"]]
            if names:
                hi = ", ".join(names[:-1]) + (f", and {names[-1]}" if len(names) > 1 else names[0])
                parts.append(
                    f"We spent the day moving through {hi}. Each stop had its own rhythm, "
                    "and together they made the day feel complete."
                )
            else:
                parts.append("A day left open to wander and see where the streets took us.")
            parts.append("")
        if show_drive:
            parts.append(f"📸 See the full album: {drive}")
            parts.append("")
        parts.append(
            "The takeaway? Travel is less about the checklist and more about the people and "
            "moments you collect along the way."
        )
        content = "\n".join(parts).strip()

    return {
        "title": title,
        "content": content,
        "hashtags": hashtags,
        "format": fmt,
        "tone": tone,
        "word_count": len(content.split()),
    }


class TripStoryService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def generate(
        self,
        trip: Trip,
        *,
        fmt: str = "instagram",
        tone: str = "adventurous",
        include_drive_link: bool = True,
    ) -> dict[str, Any]:
        fmt = fmt if fmt in VALID_FORMATS else "instagram"
        tone = tone if tone in VALID_TONES else "adventurous"

        ctx = await _load_context(self.session, trip)
        context_block = _context_block(ctx)

        # Try the LLM first.
        try:
            provider = get_llm_provider()
            result = await provider.generate(_system_prompt(fmt, tone), context_block)
            content = ""
            title = ""
            hashtags: list[str] = []
            if isinstance(result, dict):
                content = str(result.get("content") or result.get("caption") or result.get("story") or "")
                title = str(result.get("title") or trip.title)
                raw_tags = result.get("hashtags")
                if isinstance(raw_tags, list):
                    hashtags = [str(t) for t in raw_tags]
                elif isinstance(raw_tags, str):
                    hashtags = [t.strip() for t in raw_tags.split() if t.strip().startswith("#")]
            elif isinstance(result, str):
                content = result
                title = trip.title

            if content.strip():
                if not hashtags:
                    hashtags = _build_hashtags(ctx["destination"], title, fmt)
                return {
                    "title": title or trip.title,
                    "content": content,
                    "hashtags": hashtags,
                    "format": fmt,
                    "tone": tone,
                    "word_count": len(content.split()),
                }
            logger.warning("trip_story_llm_empty fmt=%s; using fallback", fmt)
        except Exception as exc:  # noqa: BLE001 - story generation is best-effort
            logger.warning("trip_story_llm_failed err=%s; using fallback", exc)

        return _fallback(ctx, fmt, tone, include_drive_link)