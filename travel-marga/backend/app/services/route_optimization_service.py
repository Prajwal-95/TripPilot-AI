"""Route optimization engine: distance matrix + 2-opt solver."""

from __future__ import annotations

import math
from typing import Sequence

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.models import Activity


def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in metres between two (lat, lon) pairs."""
    radius_earth_m = 6_371_008.8
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return radius_earth_m * c


def build_distance_matrix(
    coords: Sequence[tuple[float, float]],
) -> list[list[float]]:
    """Return an NxN symmetric distance matrix (metres)."""
    n = len(coords)
    matrix: list[list[float]] = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            d = haversine_distance(
                coords[i][0], coords[i][1], coords[j][0], coords[j][1]
            )
            matrix[i][j] = d
            matrix[j][i] = d
    return matrix


def _total_distance(matrix: Sequence[Sequence[float]], route: Sequence[int]) -> float:
    return sum(matrix[route[i]][route[i + 1]] for i in range(len(route) - 1))


def _nearest_neighbor(matrix: Sequence[Sequence[float]], start: int) -> list[int]:
    n = len(matrix)
    unvisited = set(range(n))
    route = [start]
    unvisited.remove(start)
    while unvisited:
        last = route[-1]
        nxt = min(unvisited, key=lambda v: matrix[last][v])
        route.append(nxt)
        unvisited.remove(nxt)
    return route


def _two_opt(matrix: Sequence[Sequence[float]], route: list[int]) -> list[int]:
    """Improve a route in place until no further improvement is found."""
    best = route[:]
    best_cost = _total_distance(matrix, best)
    improved = True
    while improved:
        improved = False
        for i in range(1, len(best) - 1):
            for j in range(i + 1, len(best)):
                new_route = best[:i] + best[i:j][::-1] + best[j:]
                new_cost = _total_distance(matrix, new_route)
                if new_cost < best_cost:
                    best = new_route
                    best_cost = new_cost
                    improved = True
    return best


def optimize_route(
    coords: Sequence[tuple[float, float]],
    start_index: int | None = None,
) -> list[int]:
    """Return the optimized order of indices into `coords`.

    Uses nearest-neighbour seeded with `start_index` (default 0) followed by
    2-opt refinement.  Returns the permutation of indices.
    """
    n = len(coords)
    if n <= 1:
        return list(range(n))
    start = start_index if start_index is not None else 0
    if not (0 <= start < n):
        start = 0
    route = _nearest_neighbor(build_distance_matrix(coords), start)
    route = _two_opt(build_distance_matrix(coords), route)
    return route


async def optimize_day(
    session: AsyncSession,
    *,
    day_id: str,
    apply: bool = False,
) -> dict:
    """Optimize the activity order for a single day.

    Returns the optimized order and, when `apply` is True, commits new
    positions atomically.  Raises NotFoundError if the day is missing.
    """
    from app.models.days import Day

    day = await session.get(Day, day_id)
    if day is None:
        raise NotFoundError("Day not found", code="day_not_found")

    result = await session.execute(
        sa.select(Activity).where(Activity.day_id == day_id).order_by(Activity.position)
    )
    activities = list(result.scalars().all())
    if not activities:
        raise NotFoundError("Day has no activities", code="day_empty")

    coords: list[tuple[float, float]] = []
    for act in activities:
        if act.lat is None or act.lng is None:
            coords.append((0.0, 0.0))
        else:
            coords.append((float(act.lat), float(act.lng)))
    order = optimize_route(coords)
    optimized = [activities[i] for i in order]
    total_distance = _total_distance(build_distance_matrix(coords), order)

    if apply:
        for position, act in enumerate(optimized, start=1):
            act.position = position
        await session.flush()

    return {
        "day_id": day_id,
        "optimized_order": [act.id for act in optimized],
        "total_distance_m": round(total_distance, 2),
        "applied": apply,
    }