"""Supabase REST fallback for itinerary reads.

SQLAlchemy/asyncpg is the primary read path. In local development the direct
Postgres port (5432/6543) is often blocked while the Supabase REST API still
works, so ``GET /itinerary`` can fall back to the very same tables that
``generate_itinerary`` writes through (``itinerary_versions``, ``days``,
``activities``). The returned dictionaries already match the Pydantic response
models used by the itinerary routes.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy.exc import DBAPIError, InterfaceError, OperationalError

from app.core.logging import get_logger
from app.core.supabase import run_supabase

logger = get_logger(__name__)

_CONNECTIVITY_WORDS = (
    "connection refused",
    "could not connect",
    "cannot connect",
    "connection timed out",
    "timeout",
    "network is unreachable",
    "name or service not known",
    "getaddrinfo",
    "password authentication failed",
    "database does not exist",
    "too many clients",
    "proactoreventloop",
)


def is_db_connectivity_error(exc: BaseException) -> bool:
    """True only for failures where a Supabase REST fallback might help.

    Genuine application errors (and deliberately raised test errors) must keep
    propagating so the route still reports ``'<Type>: <message>'``.
    """
    if isinstance(exc, (OperationalError, InterfaceError, DBAPIError, OSError)):
        return True
    if isinstance(exc, ModuleNotFoundError) and exc.name in {
        "psycopg", "psycopg2", "asyncpg", "psycopg_pool"
    }:
        return True
    text = str(exc).lower()
    return any(word in text for word in _CONNECTIVITY_WORDS)


def _rows(response: Any) -> list[dict[str, Any]]:
    """Never dereference a Supabase response without checking it first."""
    if not response:
        return []
    data = getattr(response, "data", None)
    if not data:
        return []
    return [row for row in data if isinstance(row, dict)]


def _iso(value: Any) -> str:
    if value is None:
        return ""
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _source(value: Any) -> str:
    if isinstance(value, str):
        return value
    return str(getattr(value, "value", value) or "manual")


def _format_supabase_activity(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "day_id": row["day_id"],
        "position": int(row.get("position") or 0),
        "name": row.get("name") or "",
        "category": row.get("category") or "sightseeing",
        "start_time": row.get("start_time") or "09:00",
        "duration_min": int(row.get("duration_min") or 0),
        "estimated_cost_minor": int(row.get("estimated_cost_minor") or 0),
        "location_name": row.get("location_name") or "",
        "lat": row.get("lat"),
        "lng": row.get("lng"),
        "location_unverified": bool(row.get("location_unverified", False)),
        "notes": row.get("notes") or "",
        "priority": row.get("priority") or "flexible",
        "version": int(row.get("version") or 1),
        "created_at": _iso(row.get("created_at")),
        "updated_at": _iso(row.get("updated_at")),
    }


def _format_supabase_day(row: dict[str, Any], activities: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "itinerary_version_id": row["itinerary_version_id"],
        "date": _iso(row.get("date")),
        "day_index": int(row.get("day_index") or 0),
        "theme": row.get("theme") or "",
        "version": int(row.get("version") or 1),
        "activities": activities,
    }


def _format_supabase_version(row: dict[str, Any], days: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "trip_id": row["trip_id"],
        "version_number": int(row.get("version_number") or 0),
        "source": _source(row.get("source")),
        "is_current": bool(row.get("is_current", False)),
        "generation_meta": row.get("generation_meta") or {},
        "created_at": _iso(row.get("created_at")),
        "days": days,
    }


async def read_itinerary_from_supabase(trip_id: str, supabase: Any) -> dict[str, Any]:
    """Read versions, days and activities directly through the REST client."""
    version_rows = _rows(
        await run_supabase(
            lambda: supabase.from_("itinerary_versions")
            .select("*")
            .eq("trip_id", trip_id)
            .order("version_number")
            .execute()
        )
    )
    if not version_rows:
        return {"current_version": None, "versions": []}
    version_rows.sort(key=lambda v: int(v.get("version_number") or 0))

    version_ids = [v["id"] for v in version_rows]
    day_rows = _rows(
        await run_supabase(
            lambda: supabase.from_("days")
            .select("*")
            .in_("itinerary_version_id", version_ids)
            .execute()
        )
    )
    day_ids = [d["id"] for d in day_rows]
    activity_rows: list[dict[str, Any]] = []
    if day_ids:
        activity_rows = _rows(
            await run_supabase(
                lambda: supabase.from_("activities")
                .select("*")
                .in_("day_id", day_ids)
                .order("position")
                .execute()
            )
        )

    activities_by_day: dict[str, list[dict[str, Any]]] = {}
    for row in activity_rows:
        activities_by_day.setdefault(row["day_id"], []).append(
            _format_supabase_activity(row)
        )
    days_by_version: dict[str, list[dict[str, Any]]] = {}
    for row in day_rows:
        days_by_version.setdefault(row["itinerary_version_id"], []).append(
            _format_supabase_day(row, activities_by_day.get(row["id"], []))
        )
    for days in days_by_version.values():
        days.sort(key=lambda d: (d["day_index"], d["date"]))

    versions = [
        _format_supabase_version(row, days_by_version.get(row["id"], []))
        for row in version_rows
    ]
    current_id = next((v["id"] for v in version_rows if v.get("is_current")), None)
    current = next((v for v in versions if v["id"] == current_id), None)
    return {"current_version": current, "versions": versions}
