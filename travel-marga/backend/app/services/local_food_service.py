"""AI Local Food & Must-Try Dishes Guide.

Builds a tailored, destination-specific culinary guide for approved trip
members: iconic regional dishes plus realistic local eateries near the selected
day's route (or the overall destination when no day is chosen).

The LLM is tried first; if the provider is unavailable or returns invalid JSON
we fall back to a curated, well-structured regional/general food guide (smart
India vs. international defaults, honouring the ``dietary`` filter) so the
endpoint **never** fails with ``500``/``502``. Generated guides are cached
in-memory for one hour keyed by ``(destination.lower(), day_number, dietary)`` so
repeated clicks are instant.

No database migrations are required — everything is assembled from existing
tables (``trips`` + the current itinerary version's activities).
"""

from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Literal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.integrations.llm import get_llm_provider
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.trips import Trip

logger = get_logger(__name__)

Dietary = Literal["all", "veg", "non_veg", "street_food"]
VALID_DIETARY: tuple[str, ...] = ("all", "veg", "non_veg", "street_food")

# In-memory TTL cache: (destination_lower, day_number, dietary) -> (expires_at, payload)
_CACHE: dict[tuple[str, int | None, str], tuple[float, dict[str, Any]]] = {}
_CACHE_TTL_SECONDS = 60 * 60  # 1 hour

# Indian destination heuristics (zero-config, offline).
_INDIA_HINTS = (
    "india",
    "bengaluru",
    "bangalore",
    "delhi",
    "new delhi",
    "mumbai",
    "jaipur",
    "agra",
    "goa",
    "chennai",
    "kolkata",
    "hyderabad",
    "pune",
    "varanasi",
    "manali",
    "shimla",
    "kerala",
    "kochi",
    "cochin",
    "udaipur",
    "jaisalmer",
    "rishikesh",
    "haridwar",
    "amritsar",
    "ladakh",
    "leh",
    "darjeeling",
    "mysore",
    "ahmedabad",
    "lucknow",
    "chandigarh",
    "nainital",
    "mussoorie",
    "dharamshala",
    "srinagar",
    "kashmir",
    "rajasthan",
    "maharashtra",
    "karnataka",
    "tamil nadu",
    "west bengal",
)


def _is_india(destination: str) -> bool:
    d = (destination or "").lower()
    return any(hint in d for hint in _INDIA_HINTS)


def _normalise_dietary(dietary: str | None) -> str:
    return dietary if dietary in VALID_DIETARY else "all"


async def _load_day_context(
    session: AsyncSession, trip_id: str, day_number: int | None
) -> dict[str, Any]:
    """Return the planned stops (names + neighbourhoods) for context.

    When ``day_number`` is given, only that day's activities are returned;
    otherwise a compact list of the whole trip's stops is assembled.
    """
    version = (
        await session.execute(
            select(ItineraryVersion).where(
                ItineraryVersion.trip_id == trip_id,
                ItineraryVersion.is_current == True,  # noqa: E712
            )
        )
    ).scalar_one_or_none()
    if version is None:
        return {"day_number": day_number, "stops": []}

    day_rows = list(
        (
            await session.execute(
                select(Day)
                .where(Day.itinerary_version_id == version.id)
                .order_by(Day.day_index)
            )
        ).scalars().all()
    )

    selected_days = (
        [d for d in day_rows if d.day_index == day_number] if day_number is not None else day_rows
    )

    stops: list[dict[str, str]] = []
    for d in selected_days:
        acts = list(
            (
                await session.execute(
                    select(Activity)
                    .where(Activity.day_id == d.id)
                    .order_by(Activity.position)
                )
            ).scalars().all()
        )
        for a in acts:
            stops.append(
                {
                    "name": a.name,
                    "neighborhood": a.location_name or "",
                    "category": a.category or "",
                }
            )
    return {"day_number": day_number, "stops": stops}


def _context_block(destination: str, ctx: dict[str, Any], dietary: str) -> str:
    day_number = ctx.get("day_number")
    stops = ctx.get("stops") or []
    if day_number is not None:
        header = f"Day {day_number} of the trip in {destination}"
    else:
        header = f"Overall trip in {destination}"
    lines = [header, f"Dietary preference: {dietary}"]
    if stops:
        names = [s["name"] for s in stops[:20]]
        hoods = sorted({s["neighborhood"] for s in stops if s.get("neighborhood")})
        lines.append(f"Planned stops: {', '.join(names)}")
        if hoods:
            lines.append(f"Neighbourhoods along the route: {', '.join(hoods)}")
    else:
        lines.append("No specific stops planned — recommend central, well-known local spots.")
    return "\n".join(lines)


def _system_prompt(dietary: str) -> str:
    diet_line = {
        "all": "Include a mix of vegetarian and non-vegetarian dishes.",
        "veg": "ONLY pure vegetarian dishes and vegetarian-friendly eateries.",
        "non_veg": "Focus on non-vegetarian and eggetarian dishes (plus a couple of veg sides).",
        "street_food": "Focus on iconic street-food and budget local bites.",
    }.get(dietary, "Include a mix of vegetarian and non-vegetarian dishes.")
    return (
        "You are an expert local food guide. Recommend authentic dishes and realistic "
        "local eateries that are geographically practical along the traveler's route. "
        f"{diet_line} "
        "Return ONLY valid JSON with exactly these keys: "
        '"must_try_dishes": a list of 4-5 objects each {"name": str, "description": str, '
        '"dietary_tag": one of "veg"|"non_veg"|"eggetarian", "spice_level": one of '
        '"Mild"|"Medium"|"Spicy", "best_time": one of "Breakfast"|"Lunch"|"Snack"|"Dinner", '
        '"estimated_price": str}; '
        '"recommended_spots": a list of 4-5 objects each {"spot_name": str, '
        '"specialty_dish": str, "neighborhood": str, "price_tier": one of '
        '"Budget"|"Mid-Range"|"Fine Dining", "dietary_tag": one of "veg"|"non_veg"|"eggetarian", '
        '"why_go": str}. No prose outside the JSON.'
    )


# --------------------------------------------------------------------------- #
# Deterministic offline fallback
# --------------------------------------------------------------------------- #
def _fallback(destination: str, dietary: str) -> dict[str, Any]:
    india = _is_india(destination)
    veg_only = dietary == "veg"
    non_veg = dietary == "non_veg"
    street = dietary == "street_food"

    if india:
        veg_dishes = [
            {"name": "Masala Dosa", "description": "Crisp golden crepe with spiced potato filling, served with sambar & chutney.", "dietary_tag": "veg", "spice_level": "Medium", "best_time": "Breakfast", "estimated_price": "₹80–₹150"},
            {"name": "Paneer Butter Masala", "description": "Paneer in a rich tomato-butter gravy — a North-Indian classic.", "dietary_tag": "veg", "spice_level": "Mild", "best_time": "Dinner", "estimated_price": "₹200–₹350"},
            {"name": "Pav Bhaji", "description": "Buttered mashed-veg curry with toasted pav buns; a street-food staple.", "dietary_tag": "veg", "spice_level": "Medium", "best_time": "Snack", "estimated_price": "₹60–₹120"},
            {"name": "Hyderabadi Biryani (Veg)", "description": "Fragrant basmati layered with spiced vegetables and fried onions.", "dietary_tag": "veg", "spice_level": "Spicy", "best_time": "Lunch", "estimated_price": "₹180–₹300"},
        ]
        nonveg_dishes = [
            {"name": "Butter Chicken", "description": "Tandoori chicken simmered in a silky tomato-butter gravy.", "dietary_tag": "non_veg", "spice_level": "Mild", "best_time": "Dinner", "estimated_price": "₹250–₹400"},
            {"name": "Hyderabadi Chicken Biryani", "description": "Dum-cooked basmati with marinated chicken and saffron.", "dietary_tag": "non_veg", "spice_level": "Spicy", "best_time": "Lunch", "estimated_price": "₹220–₹380"},
            {"name": "Tandoori Chicken", "description": "Yogurt-marinated chicken roasted in a clay tandoor.", "dietary_tag": "non_veg", "spice_level": "Medium", "best_time": "Dinner", "estimated_price": "₹280–₹450"},
            {"name": "Egg Curry", "description": "Boiled eggs in a spiced onion-tomato gravy.", "dietary_tag": "eggetarian", "spice_level": "Medium", "best_time": "Lunch", "estimated_price": "₹150–₹250"},
        ]
        street_dishes = [
            {"name": "Pani Puri", "description": "Crisp shells with spiced tamarind-mint water — the ultimate street snack.", "dietary_tag": "veg", "spice_level": "Spicy", "best_time": "Snack", "estimated_price": "₹30–₹60"},
            {"name": "Vada Pav", "description": "Spiced potato fritter in a bun with chutney; Mumbai's iconic bite.", "dietary_tag": "veg", "spice_level": "Medium", "best_time": "Snack", "estimated_price": "₹20–₹40"},
            {"name": "Chole Bhature", "description": "Fluffy fried bread with spiced chickpea curry.", "dietary_tag": "veg", "spice_level": "Medium", "best_time": "Breakfast", "estimated_price": "₹60–₹120"},
        ]
        veg_spots = [
            {"spot_name": "Local Sagar Ratna", "specialty_dish": "Rava Dosa", "neighborhood": "City Centre", "price_tier": "Mid-Range", "dietary_tag": "veg", "why_go": "Reliable pure-veg South-Indian chain with quick service."},
            {"spot_name": "Corner Chaat House", "specialty_dish": "Pani Puri", "neighborhood": "Market Road", "price_tier": "Budget", "dietary_tag": "veg", "why_go": "Authentic, bustling street-food counter loved by locals."},
        ]
        nonveg_spots = [
            {"spot_name": "Paradise Biryani", "specialty_dish": "Chicken Biryani", "neighborhood": "Main Bazaar", "price_tier": "Mid-Range", "dietary_tag": "non_veg", "why_go": "Legendary dum biryani destination near the old town."},
            {"spot_name": "Punjabi Rasoi", "specialty_dish": "Butter Chicken", "neighborhood": "Residency Road", "price_tier": "Mid-Range", "dietary_tag": "non_veg", "why_go": "Hearty North-Indian curries and buttery naan."},
        ]
        street_spots = [
            {"spot_name": "Night Market Food Lane", "specialty_dish": "Mixed street snacks", "neighborhood": "Old Town", "price_tier": "Budget", "dietary_tag": "veg", "why_go": "A dozen stalls of local chaat, dosa and fried bites after dark."},
            {"spot_name": "Station Road Eateries", "specialty_dish": "Vada Pav & Chai", "neighborhood": "Near Central Station", "price_tier": "Budget", "dietary_tag": "veg", "why_go": "Cheap, fast, authentic local bites on the go."},
        ]
    else:
        veg_dishes = [
            {"name": "Margherita Pizza", "description": "Classic tomato, mozzarella and basil on a wood-fired crust.", "dietary_tag": "veg", "spice_level": "Mild", "best_time": "Dinner", "estimated_price": "$12–18"},
            {"name": "Garden Pasta", "description": "Pasta tossed with seasonal vegetables and olive oil.", "dietary_tag": "veg", "spice_level": "Mild", "best_time": "Lunch", "estimated_price": "$12–20"},
            {"name": "Falafel Wrap", "description": "Crisp chickpea fritters with salad and tahini in flatbread.", "dietary_tag": "veg", "spice_level": "Medium", "best_time": "Snack", "estimated_price": "$6–10"},
            {"name": "Cheese & Veg Quesadilla", "description": "Griddled tortilla with melted cheese and peppers.", "dietary_tag": "veg", "spice_level": "Mild", "best_time": "Lunch", "estimated_price": "$8–12"},
        ]
        nonveg_dishes = [
            {"name": "Grilled Chicken Plate", "description": "Marinated grilled chicken with rice or fries.", "dietary_tag": "non_veg", "spice_level": "Mild", "best_time": "Dinner", "estimated_price": "$14–22"},
            {"name": "Beef Burger", "description": "Juicy beef patty with cheese, lettuce and house sauce.", "dietary_tag": "non_veg", "spice_level": "Medium", "best_time": "Lunch", "estimated_price": "$10–16"},
            {"name": "Fish & Chips", "description": "Battered fried fish with crisp fries and lemon.", "dietary_tag": "non_veg", "spice_level": "Mild", "best_time": "Dinner", "estimated_price": "$12–18"},
            {"name": "Egg Breakfast Toast", "description": "Sourdough with eggs your way and greens.", "dietary_tag": "eggetarian", "spice_level": "Mild", "best_time": "Breakfast", "estimated_price": "$7–11"},
        ]
        street_dishes = [
            {"name": "Street Hot Dog", "description": "Sausage in a bun with mustard and onions from a cart.", "dietary_tag": "non_veg", "spice_level": "Mild", "best_time": "Snack", "estimated_price": "$3–6"},
            {"name": "Falafel & Pita", "description": "Budget handheld with hummus and salad.", "dietary_tag": "veg", "spice_level": "Medium", "best_time": "Snack", "estimated_price": "$4–7"},
            {"name": "Local Market Tacos", "description": "Small corn tortillas with a choice of fillings.", "dietary_tag": "non_veg", "spice_level": "Medium", "best_time": "Lunch", "estimated_price": "$2–5 each"},
        ]
        veg_spots = [
            {"spot_name": "Green Table Cafe", "specialty_dish": "Garden Pasta", "neighborhood": "City Centre", "price_tier": "Mid-Range", "dietary_tag": "veg", "why_go": "Dedicated vegetarian menu with fresh, local produce."},
            {"spot_name": "Falafel Corner", "specialty_dish": "Falafel Wrap", "neighborhood": "Market Square", "price_tier": "Budget", "dietary_tag": "veg", "why_go": "Quick, healthy, affordable vegetarian bites."},
        ]
        nonveg_spots = [
            {"spot_name": "The Local Grill", "specialty_dish": "Grilled Chicken Plate", "neighborhood": "Riverside", "price_tier": "Mid-Range", "dietary_tag": "non_veg", "why_go": "Well-reviewed grill with generous portions near the river."},
            {"spot_name": "Burger Yard", "specialty_dish": "Beef Burger", "neighborhood": "Downtown", "price_tier": "Budget", "dietary_tag": "non_veg", "why_go": "Casual, filling burgers popular with travellers."},
        ]
        street_spots = [
            {"spot_name": "Old Market Food Stalls", "specialty_dish": "Mixed street food", "neighborhood": "Old Market", "price_tier": "Budget", "dietary_tag": "non_veg", "why_go": "Lively cluster of local vendors with cheap, tasty plates."},
            {"spot_name": "Central Station Kiosks", "specialty_dish": "Hot Dog & Pastries", "neighborhood": "Central Station", "price_tier": "Budget", "dietary_tag": "non_veg", "why_go": "Grab-and-go bites right on the transit route."},
        ]

    # Apply the dietary filter.
    if veg_only:
        dishes = veg_dishes
        spots = veg_spots
    elif non_veg:
        dishes = nonveg_dishes
        spots = nonveg_spots
    elif street:
        dishes = street_dishes
        spots = street_spots
    else:
        dishes = veg_dishes[:3] + nonveg_dishes[:2]
        spots = veg_spots + nonveg_spots

    return {
        "destination": destination,
        "day_number": None,
        "dietary": dietary,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "fallback",
        "must_try_dishes": dishes,
        "recommended_spots": spots,
    }


# --------------------------------------------------------------------------- #
# Normalisation helpers (defensive against odd LLM shapes)
# --------------------------------------------------------------------------- #
_VALID_DISH_TAGS = {"veg", "non_veg", "eggetarian"}
_VALID_SPICE = {"Mild", "Medium", "Spicy"}
_VALID_TIMES = {"Breakfast", "Lunch", "Snack", "Dinner"}
_VALID_TIERS = {"Budget", "Mid-Range", "Fine Dining"}


def _norm_dish_tag(v: Any) -> str:
    s = str(v or "").strip().lower()
    return s if s in _VALID_DISH_TAGS else "veg"


def _normalise_dishes(value: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if isinstance(value, list):
        for item in value:
            if not isinstance(item, dict):
                continue
            spice = str(item.get("spice_level") or "Medium").strip()
            best = str(item.get("best_time") or "Lunch").strip()
            out.append(
                {
                    "name": str(item.get("name") or "Local dish"),
                    "description": str(item.get("description") or ""),
                    "dietary_tag": _norm_dish_tag(item.get("dietary_tag")),
                    "spice_level": spice if spice in _VALID_SPICE else "Medium",
                    "best_time": best if best in _VALID_TIMES else "Lunch",
                    "estimated_price": str(item.get("estimated_price") or ""),
                }
            )
    return out


def _normalise_spots(value: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if isinstance(value, list):
        for item in value:
            if not isinstance(item, dict):
                continue
            tier = str(item.get("price_tier") or "Mid-Range").strip()
            out.append(
                {
                    "spot_name": str(item.get("spot_name") or "Local eatery"),
                    "specialty_dish": str(item.get("specialty_dish") or ""),
                    "neighborhood": str(item.get("neighborhood") or ""),
                    "price_tier": tier if tier in _VALID_TIERS else "Mid-Range",
                    "dietary_tag": _norm_dish_tag(item.get("dietary_tag")),
                    "why_go": str(item.get("why_go") or ""),
                }
            )
    return out


def _valid_guide(data: dict[str, Any]) -> bool:
    return bool(_normalise_dishes(data.get("must_try_dishes")) and _normalise_spots(data.get("recommended_spots")))


class LocalFoodService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def generate(
        self,
        trip: Trip,
        *,
        day_number: int | None = None,
        dietary: str = "all",
    ) -> dict[str, Any]:
        destination = trip.destination or ""
        dietary = _normalise_dietary(dietary)

        cache_key = (destination.lower().strip(), day_number, dietary)
        cached = _CACHE.get(cache_key)
        if cached and cached[0] > time.time():
            return cached[1]

        ctx = await _load_day_context(self.session, trip.id, day_number)
        context_block = _context_block(destination, ctx, dietary)

        payload: dict[str, Any] | None = None
        try:
            provider = get_llm_provider()
            result = await provider.generate(_system_prompt(dietary), context_block)
            if isinstance(result, dict) and _valid_guide(result):
                payload = {
                    "destination": destination,
                    "day_number": day_number,
                    "dietary": dietary,
                    "generated_at": datetime.now(timezone.utc).isoformat(),
                    "source": "llm",
                    "must_try_dishes": _normalise_dishes(result.get("must_try_dishes")),
                    "recommended_spots": _normalise_spots(result.get("recommended_spots")),
                }
            else:
                logger.warning(
                    "local_food_llm_invalid dest=%s day=%s dietary=%s; using fallback",
                    destination,
                    day_number,
                    dietary,
                )
        except Exception as exc:  # noqa: BLE001 - food guide is best-effort
            logger.warning(
                "local_food_llm_failed dest=%s err=%s; using fallback", destination, exc
            )

        if payload is None:
            payload = _fallback(destination, dietary)
            payload["day_number"] = day_number

        _CACHE[cache_key] = (time.time() + _CACHE_TTL_SECONDS, payload)
        return payload