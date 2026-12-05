"""Offline Zero-Signal Survival Pack generator.

Assembles everything a traveler needs while completely offline (hill stations,
beaches, forests, international roaming gaps) into a **single, self-contained
``.html`` file** with **zero external network dependencies** — all CSS and a few
lines of vanilla JS are inlined, there are no external fonts / CDNs / images, so
the file opens in <50ms in any phone browser in Airplane Mode.

The pack includes:

* Trip overview + approved co-traveler roster + shared Drive album link.
* Destination-aware emergency helplines rendered as large ``tel:`` buttons
  (reusing :func:`app.services.live_safety_service.emergency_info`).
* The active pinned meetup spot (if any).
* High-contrast, full-screen "Show Cab Driver" cards for the destination and
  every stop (tap a stop to flash a card at a local cab / auto driver).
* The complete day-by-day itinerary with priority badges, coordinates, notes,
  offline day-filter tabs and a "Print / Save Pocket Wallet Card" button.
* A packing & group-gear snapshot for hotel check-out.

Every piece of user-supplied text is passed through :func:`html.escape` before
it is interpolated into the template, so the generated document is XSS-safe.
"""

from __future__ import annotations

import html
import re
from datetime import date as _date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import get_logger
from app.models.activities import Activity
from app.models.days import Day
from app.models.itinerary_versions import ItineraryVersion
from app.models.members import TripMember
from app.models.trip_meetup_pins import TripMeetupPin
from app.models.trip_packing_items import TripPackingItem
from app.models.trips import Trip
from app.models.users import User
from app.services.live_safety_service import emergency_info

logger = get_logger(__name__)

# Priority → (label, foreground, background) for the offline badges.
_PRIORITY_META: dict[str, tuple[str, str, str]] = {
    "must_see": ("Must-See", "#b45309", "#fef3c7"),
    "flexible": ("Flexible", "#0369a1", "#e0f2fe"),
    "optional": ("Optional", "#475569", "#f1f5f9"),
}

# Category → emoji (mirrors the frontend activity cards).
_CATEGORY_EMOJI: dict[str, str] = {
    "sightseeing": "\U0001f3db\ufe0f",
    "food": "\U0001f37d\ufe0f",
    "transport": "\U0001f68c",
    "nature": "\U0001f332",
    "culture": "\U0001f3ad",
    "stay": "\U0001f3e8",
    "relaxation": "\U0001f9d8",
    "adventure": "\U0001f3d4\ufe0f",
    "shopping": "\U0001f6cd\ufe0f",
}

_GROUP_PREF_LABEL: dict[str, str] = {
    "ladies_only": "Ladies Only",
    "gents_only": "Gents Only",
    "both": "Both",
}


def _e(value: Any) -> str:
    """Escape any value for safe interpolation into HTML text/attributes."""
    return html.escape("" if value is None else str(value), quote=True)


def slugify(value: str) -> str:
    """Slug a string into a safe filename segment."""
    slug = re.sub(r"[^a-z0-9]+", "-", (value or "").lower()).strip("-")
    return slug or "trip"


def _trip_group_preference(trip: Trip) -> str:
    """Read ``group_preference`` without a dedicated column (zero migrations)."""
    gp = getattr(trip, "group_preference", None)
    if not gp and isinstance(trip.preferences, dict):
        gp = trip.preferences.get("group_preference")
    value = str(gp or "both").strip().lower()
    return value if value in ("ladies_only", "gents_only", "both") else "both"


def _fmt_date_range(start: _date, end: _date) -> str:
    return f"{start.isoformat()} \u2192 {end.isoformat()}"


def _priority_badge(priority: str | None) -> str:
    label, fg, bg = _PRIORITY_META.get(priority or "flexible", _PRIORITY_META["flexible"])
    return (
        f'<span class="badge" style="color:{fg};background:{bg};'
        f'border-color:{fg}33">{_e(label)}</span>'
    )


# --------------------------------------------------------------------------- #
# Data assembly
# --------------------------------------------------------------------------- #
async def _load_roster(db: AsyncSession, trip: Trip) -> list[dict[str, str]]:
    """Return the approved member roster (owner first), display names + roles."""
    rows = list(
        (
            await db.execute(
                select(TripMember, User)
                .join(User, User.id == TripMember.user_id, isouter=True)
                .where(TripMember.trip_id == trip.id)
            )
        ).all()
    )

    roster: dict[str, dict[str, str]] = {}

    def _name(user: User | None, user_id: str) -> str:
        if user is None:
            return user_id
        return user.display_name or (user.email.split("@")[0] if user.email else user_id)

    # Owner is always shown first, even if not present in trip_members.
    owner_row = (
        await db.execute(select(User).where(User.id == trip.owner_id))
    ).scalar_one_or_none()
    roster[trip.owner_id] = {
        "user_id": trip.owner_id,
        "name": _name(owner_row, trip.owner_id),
        "role": "owner",
    }

    for member, user in rows:
        role_value = member.role.value if hasattr(member.role, "value") else str(member.role)
        roster[member.user_id] = {
            "user_id": member.user_id,
            "name": _name(user, member.user_id),
            "role": role_value,
        }

    order = {"owner": 0, "host": 1, "editor": 2, "member": 3, "viewer": 4}
    return sorted(roster.values(), key=lambda r: (order.get(r["role"], 9), r["name"].lower()))


async def _load_days(db: AsyncSession, trip_id: str) -> list[dict[str, Any]]:
    """Return the current itinerary as ``[{date, day_index, theme, stops: [...]}]``."""
    version = (
        await db.execute(
            select(ItineraryVersion).where(
                ItineraryVersion.trip_id == trip_id,
                ItineraryVersion.is_current == True,  # noqa: E712
            )
        )
    ).scalar_one_or_none()
    if version is None:
        return []

    day_rows = list(
        (
            await db.execute(
                select(Day)
                .where(Day.itinerary_version_id == version.id)
                .order_by(Day.day_index)
            )
        ).scalars().all()
    )

    out: list[dict[str, Any]] = []
    for d in day_rows:
        acts = list(
            (
                await db.execute(
                    select(Activity)
                    .where(Activity.day_id == d.id)
                    .order_by(Activity.position)
                )
            ).scalars().all()
        )
        stops = [
            {
                "name": a.name,
                "category": a.category,
                "start_time": a.start_time,
                "duration_min": a.duration_min,
                "location_name": a.location_name,
                "lat": a.lat,
                "lng": a.lng,
                "notes": a.notes,
                "priority": a.priority or "flexible",
            }
            for a in acts
        ]
        out.append(
            {
                "day_index": d.day_index,
                "date": d.date,
                "theme": d.theme,
                "stops": stops,
            }
        )
    return out


async def _load_meetup(db: AsyncSession, trip_id: str) -> dict[str, Any] | None:
    pin = await db.get(TripMeetupPin, trip_id)
    if pin is None or not pin.is_active:
        return None
    meet_at = pin.meet_at
    return {
        "place_name": pin.place_name,
        "landmark_note": pin.landmark_note,
        "meet_at": meet_at.isoformat() if meet_at else "",
        "lat": pin.lat,
        "lng": pin.lng,
        "pinned_by_name": pin.pinned_by_name,
    }


async def _load_packing(
    db: AsyncSession, trip_id: str, current_user_id: str
) -> dict[str, list[dict[str, Any]]]:
    rows = list(
        (
            await db.execute(
                select(TripPackingItem)
                .where(TripPackingItem.trip_id == trip_id)
                .order_by(TripPackingItem.created_at.asc())
            )
        ).scalars().all()
    )
    personal: list[dict[str, Any]] = []
    group: list[dict[str, Any]] = []
    for it in rows:
        entry = {
            "item_name": it.item_name,
            "category": it.category,
            "quantity": it.quantity,
            "is_packed": it.is_packed,
        }
        if it.scope == "group":
            group.append(entry)
        elif it.owner_user_id == current_user_id:
            personal.append(entry)
    return {"personal_items": personal, "group_items": group}


# --------------------------------------------------------------------------- #
# HTML rendering
# --------------------------------------------------------------------------- #
_STYLE = """
:root{color-scheme:light dark;--ink:#0f172a;--muted:#475569;--line:#e2e8f0;
--bg:#f8fafc;--card:#ffffff;--accent:#c2410c;--accent2:#0f766e;}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}
html,body{margin:0;padding:0;}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,
Arial,sans-serif;background:var(--bg);color:var(--ink);line-height:1.5;
font-size:16px;word-wrap:break-word;overflow-x:hidden;}
.wrap{max-width:720px;margin:0 auto;padding:14px;}
header.hero{background:linear-gradient(135deg,#c2410c,#ea580c);color:#fff;
border-radius:16px;padding:18px 16px;margin-bottom:14px;}
header.hero h1{margin:0 0 6px;font-size:22px;line-height:1.25;}
header.hero .meta{font-size:14px;opacity:.95;display:flex;flex-wrap:wrap;gap:6px 14px;}
header.hero .pref{display:inline-block;margin-top:10px;background:rgba(255,255,255,.2);
border:1px solid rgba(255,255,255,.5);border-radius:999px;padding:3px 12px;
font-size:12.5px;font-weight:700;}
section.card{background:var(--card);border:1px solid var(--line);border-radius:16px;
padding:14px 16px;margin-bottom:14px;box-shadow:0 1px 2px rgba(15,23,42,.04);}
section.card h2{margin:0 0 10px;font-size:16px;display:flex;align-items:center;gap:8px;}
.muted{color:var(--muted);font-size:13.5px;}
.roster{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;}
.roster li{display:flex;justify-content:space-between;align-items:center;gap:10px;
padding:8px 12px;border:1px solid var(--line);border-radius:12px;font-size:14.5px;}
.roster .role{font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;
color:var(--accent2);background:#ccfbf1;border-radius:999px;padding:2px 10px;}
.drive{display:inline-block;margin-top:8px;font-weight:700;color:var(--accent);
text-decoration:none;border:1px solid var(--line);border-radius:12px;padding:9px 14px;}
.emg-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.emg a{display:flex;flex-direction:column;align-items:center;justify-content:center;
gap:2px;text-decoration:none;border-radius:14px;padding:14px 8px;font-weight:800;
border:2px solid transparent;color:#fff;font-size:20px;min-height:64px;}
.emg .pl{background:#0369a1;}.emg .am{background:#dc2626;}.emg .wh{background:#db2777;}
.emg .th{background:#d97706;}
.emg a small{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;opacity:.9;}
.tip{margin-top:10px;font-size:12.5px;color:var(--muted);}
.meet{border-left:4px solid var(--accent);background:#fff7ed;}
.meet .big{font-size:17px;font-weight:800;}
.tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:8px;margin-bottom:4px;
scrollbar-width:none;}
.tabs::-webkit-scrollbar{display:none;}
.tabs button{flex:0 0 auto;border:1px solid var(--line);background:#fff;color:var(--muted);
border-radius:999px;padding:7px 14px;font-size:13px;font-weight:700;cursor:pointer;}
.tabs button.active{background:var(--accent);color:#fff;border-color:var(--accent);}
.day-panel{display:none;}.day-panel.active{display:block;}
.stop{border:1px solid var(--line);border-radius:14px;padding:11px 13px;margin-bottom:10px;}
.stop .top{display:flex;justify-content:space-between;gap:8px;align-items:flex-start;}
.stop .name{font-weight:700;font-size:15.5px;}
.stop .time{font-variant-numeric:tabular-nums;font-size:13px;color:var(--muted);white-space:nowrap;}
.badge{display:inline-block;font-size:10.5px;font-weight:800;padding:1px 9px;border-radius:999px;
border:1px solid;letter-spacing:.02em;}
.stop .loc{font-size:13px;color:var(--muted);margin-top:3px;}
.stop .coords{font-size:12px;color:var(--accent2);font-variant-numeric:tabular-nums;margin-top:2px;}
.stop .notes{font-size:13px;margin-top:6px;padding-top:6px;border-top:1px dashed var(--line);white-space:pre-wrap;}
.driver-btn{margin-top:8px;border:none;background:#0f172a;color:#fff;font-weight:700;
border-radius:10px;padding:8px 12px;font-size:13px;cursor:pointer;width:100%;}
.actions{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;}
.actions button{flex:1 1 auto;border:none;border-radius:14px;padding:14px;font-size:14.5px;
font-weight:800;cursor:pointer;color:#fff;background:var(--accent2);min-height:52px;}
.actions .print{background:#0f172a;}
.check{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;}
.check li{display:flex;align-items:center;gap:10px;padding:8px 12px;border:1px solid var(--line);
border-radius:12px;font-size:14px;}
.check .box{width:20px;height:20px;border:2px solid var(--muted);border-radius:6px;flex:0 0 auto;
display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:900;}
.check .done .box{background:var(--accent2);border-color:var(--accent2);color:#fff;}
.check .done .label{text-decoration:line-through;color:var(--muted);}
.pill{font-size:11px;font-weight:700;color:var(--muted);background:#f1f5f9;border-radius:999px;padding:1px 8px;}
footer{text-align:center;color:var(--muted);font-size:11.5px;padding:8px 0 24px;}
.overlay{display:none;position:fixed;inset:0;z-index:9999;background:#000;color:#fff;
flex-direction:column;}
.overlay.show{display:flex;}
.overlay .bar{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;
border-bottom:1px solid #333;}
.overlay .bar button{background:#fff;color:#000;border:none;border-radius:10px;padding:8px 14px;
font-weight:800;font-size:15px;cursor:pointer;}
.overlay .body{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;
gap:18px;padding:22px;text-align:center;}
.overlay .kicker{font-size:14px;letter-spacing:.18em;text-transform:uppercase;color:#9ca3af;}
.overlay .dest{font-size:40px;font-weight:900;line-height:1.15;}
.overlay .sub{font-size:20px;color:#d1d5db;}
@media (max-width:360px){.emg a{font-size:17px;}.overlay .dest{font-size:32px;}}
@media print{
  body{background:#fff;}
  .tabs,.actions,.driver-btn,.overlay{display:none !important;}
  .day-panel{display:block !important;}
  section.card{break-inside:avoid;box-shadow:none;}
  header.hero{background:#fff !important;color:#000 !important;border:2px solid #000;}
  header.hero .pref{background:#fff !important;color:#000 !important;}
}
"""

_SCRIPT = """
(function(){
  var tabs=document.querySelectorAll('.tabs button');
  var panels=document.querySelectorAll('.day-panel');
  tabs.forEach(function(t){
    t.addEventListener('click',function(){
      tabs.forEach(function(x){x.classList.remove('active');});
      panels.forEach(function(p){p.classList.remove('active');});
      t.classList.add('active');
      var p=document.getElementById(t.getAttribute('data-target'));
      if(p){p.classList.add('active');}
    });
  });
  var overlays=document.querySelectorAll('.overlay');
  function closeAll(){overlays.forEach(function(o){o.classList.remove('show');});}
  document.querySelectorAll('[data-card]').forEach(function(b){
    b.addEventListener('click',function(){
      closeAll();
      var o=document.getElementById(b.getAttribute('data-card'));
      if(o){o.classList.add('show');}
    });
  });
  overlays.forEach(function(o){
    o.querySelector('.bar button').addEventListener('click',closeAll);
  });
  var pr=document.getElementById('printBtn');
  if(pr){pr.addEventListener('click',function(){window.print();});}
})();
"""


def _render_emergency(info: dict[str, Any]) -> str:
    def _btn(numbers: list[str], cls: str, label: str) -> str:
        nums = numbers or ["112"]
        primary = _e(nums[0])
        return (
            f'<a class="{cls}" href="tel:{primary}">'
            f"<small>{_e(label)}</small>{primary}</a>"
        )

    return (
        '<section class="card"><h2>\U0001f6a8 Emergency &amp; Helplines</h2>'
        '<div class="emg-grid">'
        + _btn(info.get("police", []), "pl", "Police")
        + _btn(info.get("ambulance", []), "am", "Ambulance")
        + _btn(info.get("women_helpline", []), "wh", "Women")
        + _btn(info.get("tourist_helpline", []), "th", "Tourist")
        + "</div>"
        + (
            f'<p class="tip">{_e(info.get("safety_tip"))}</p>'
            if info.get("safety_tip")
            else ""
        )
        + "</section>"
    )


def _render_roster(roster: list[dict[str, str]], drive_url: str | None, drive_label: str | None) -> str:
    items = "".join(
        f'<li><span>{_e(r["name"])}</span>'
        f'<span class="role">{_e(r["role"])}</span></li>'
        for r in roster
    )
    drive = ""
    if drive_url:
        label = drive_label or "Shared Google Drive Album"
        drive = (
            f'<a class="drive" href="{_e(drive_url)}">\U0001f4c2 '
            f"{_e(label)} (open on Wi-Fi)</a>"
        )
    return (
        '<section class="card"><h2>\U0001f465 Co-Travelers</h2>'
        f'<ul class="roster">{items}</ul>{drive}</section>'
    )


def _render_meetup(meetup: dict[str, Any] | None) -> str:
    if not meetup:
        return ""
    note = (
        f'<p class="muted">{_e(meetup["landmark_note"])}</p>'
        if meetup.get("landmark_note")
        else ""
    )
    when = (
        f'<p class="muted">Target meetup: {_e(meetup["meet_at"])}</p>'
        if meetup.get("meet_at")
        else ""
    )
    by = (
        f'<p class="muted">Pinned by {_e(meetup["pinned_by_name"])}</p>'
        if meetup.get("pinned_by_name")
        else ""
    )
    return (
        '<section class="card meet"><h2>\U0001f4cd Pinned Meetup Spot</h2>'
        f'<p class="big">{_e(meetup["place_name"])}</p>{note}{when}{by}</section>'
    )


def _render_cab_overlays(
    destination: str, days: list[dict[str, Any]]
) -> tuple[str, str]:
    """Return (buttons-html-per-stop-map-marker, overlays-html).

    A destination card plus one card per stop is generated. Each stop row embeds
    a ``data-card`` button pointing at its overlay id.
    """
    overlays: list[str] = []
    # Destination card (id: card-dest).
    overlays.append(
        '<div class="overlay" id="card-dest"><div class="bar">'
        "<span>Destination</span><button type=\"button\">Close</button></div>"
        '<div class="body"><div class="kicker">Take me to</div>'
        f'<div class="dest">{_e(destination)}</div></div></div>'
    )
    counter = 0
    for d in days:
        for stop in d["stops"]:
            card_id = f"card-{counter}"
            counter += 1
            stop["_card_id"] = card_id
            sub = stop.get("location_name") or ""
            overlays.append(
                f'<div class="overlay" id="{card_id}"><div class="bar">'
                "<span>Show the driver</span>"
                '<button type="button">Close</button></div>'
                '<div class="body"><div class="kicker">Please take me to</div>'
                f'<div class="dest">{_e(stop["name"])}</div>'
                + (f'<div class="sub">{_e(sub)}</div>' if sub else "")
                + "</div></div>"
            )
    return "".join(overlays), str(counter)


def _render_itinerary(days: list[dict[str, Any]], destination: str) -> str:
    if not days:
        return (
            '<section class="card"><h2>\U0001f5c3\ufe0f Itinerary</h2>'
            '<p class="muted">No itinerary planned yet.</p></section>'
        )

    tabs: list[str] = []
    panels: list[str] = []
    for d in days:
        didx = d["day_index"]
        theme = f' \u2014 {_e(d["theme"])}' if d.get("theme") else ""
        tabs.append(
            f'<button type="button" data-target="day-{didx}"'
            f' class="{"active" if didx == days[0]["day_index"] else ""}">'
            f"Day {didx}</button>"
        )
        rows: list[str] = []
        for stop in d["stops"]:
            emoji = _CATEGORY_EMOJI.get(stop.get("category") or "", "\U0001f4cd")
            coords = ""
            if stop.get("lat") is not None and stop.get("lng") is not None:
                coords = (
                    f'<div class="coords">\U0001f9ed '
                    f'{_e(stop["lat"])}, {_e(stop["lng"])}</div>'
                )
            notes = (
                f'<div class="notes">{_e(stop["notes"])}</div>'
                if stop.get("notes")
                else ""
            )
            loc = (
                f'<div class="loc">{_e(stop["location_name"])}</div>'
                if stop.get("location_name")
                else ""
            )
            card_id = stop.get("_card_id")
            driver = (
                f'<button type="button" class="driver-btn" data-card="{card_id}">'
                "\U0001f695 Show Cab Driver</button>"
                if card_id
                else ""
            )
            rows.append(
                '<div class="stop"><div class="top">'
                f'<span class="name">{emoji} {_e(stop["name"])}</span>'
                f'<span class="time">{_e(stop["start_time"])}</span></div>'
                f'<div style="margin-top:4px">{_priority_badge(stop.get("priority"))}'
                f' <span class="pill">{_e(stop.get("duration_min"))} min</span></div>'
                f"{loc}{coords}{notes}{driver}</div>"
            )
        inner = "".join(rows) or '<p class="muted">No stops.</p>'
        panels.append(
            f'<div class="day-panel{" active" if didx == days[0]["day_index"] else ""}"'
            f' id="day-{didx}">{inner}</div>'
        )

    return (
        '<section class="card"><h2>\U0001f5c3\ufe0f Day-by-Day Itinerary</h2>'
        f'<div class="tabs">{"".join(tabs)}</div>{"".join(panels)}</section>'
    )


def _render_packing(packing: dict[str, list[dict[str, Any]]]) -> str:
    check = "\u2713"

    def _list(items: list[dict[str, Any]]) -> str:
        if not items:
            return '<p class="muted">Nothing listed.</p>'
        lis = "".join(
            f'<li class="{"done" if it["is_packed"] else ""}">'
            f'<span class="box">{check if it["is_packed"] else ""}</span>'
            f'<span class="label">{_e(it["item_name"])}</span>'
            + (
                f'<span class="pill">x{_e(it["quantity"])}</span>'
                if it.get("quantity", 1) and it["quantity"] > 1
                else ""
            )
            + "</li>"
            for it in items
        )
        return f'<ul class="check">{lis}</ul>'

    return (
        '<section class="card"><h2>\U0001f392 Packing &amp; Group Gear</h2>'
        f'<p class="muted">Personal</p>{_list(packing["personal_items"])}'
        f'<p class="muted" style="margin-top:10px">Group gear</p>'
        f'{_list(packing["group_items"])}</section>'
    )


def build_survival_pack_html(
    *,
    trip: Trip,
    roster: list[dict[str, str]],
    emergency: dict[str, Any],
    meetup: dict[str, Any] | None,
    days: list[dict[str, Any]],
    packing: dict[str, list[dict[str, Any]]],
) -> str:
    """Render the complete self-contained offline survival pack HTML string."""
    group_pref = _GROUP_PREF_LABEL.get(_trip_group_preference(trip), "Both")
    date_range = _fmt_date_range(trip.start_date, trip.end_date)

    # Build cab overlays first so each stop gets a card id.
    overlays_html, _count = _render_cab_overlays(trip.destination, days)

    hero = (
        '<header class="hero">'
        f"<h1>{_e(trip.title)}</h1>"
        '<div class="meta">'
        f"<span>\U0001f4cd {_e(trip.destination)}</span>"
        f"<span>\U0001f4c5 {_e(date_range)}</span>"
        f"<span>\U0001f465 {_e(trip.travelers)} traveler(s)</span>"
        "</div>"
        f'<span class="pref">Group safety: {_e(group_pref)}</span>'
        "</header>"
    )

    actions = (
        '<div class="actions">'
        '<button type="button" id="printBtn" class="print">'
        "\U0001f5a8\ufe0f Print / Save Pocket Wallet Card</button>"
        "</div>"
    )

    body = (
        hero
        + _render_roster(roster, trip.shared_drive_url, trip.shared_drive_label)
        + _render_emergency(emergency)
        + _render_meetup(meetup)
        + actions
        + _render_itinerary(days, trip.destination)
        + _render_packing(packing)
        + '<footer>Offline Zero-Signal Survival Pack \u2014 opens in Airplane Mode, '
        "zero internet required.</footer>"
    )

    return (
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">"
        '<meta name="viewport" content="width=device-width,initial-scale=1,'
        'viewport-fit=cover">'
        f"<title>{_e(trip.title)} \u2014 Offline Survival Pack</title>"
        f"<style>{_STYLE}</style></head><body>"
        f'<div class="wrap">{body}</div>'
        f"{overlays_html}"
        f"<script>{_SCRIPT}</script>"
        "</body></html>"
    )


class SurvivalPackService:
    """Assemble the offline survival pack for a trip."""

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def build(self, trip_id: str, *, current_user_id: str) -> tuple[str, str]:
        """Return ``(html_str, slug)`` for the trip's offline survival pack."""
        trip = await self.session.get(Trip, trip_id)
        if trip is None:  # require_role already 404s; defensive.
            from app.core.errors import NotFoundError

            raise NotFoundError("Trip not found")

        roster = await _load_roster(self.session, trip)
        days = await _load_days(self.session, trip_id)
        meetup = await _load_meetup(self.session, trip_id)
        packing = await _load_packing(self.session, trip_id, current_user_id)
        emergency = emergency_info(trip.destination)

        html_str = build_survival_pack_html(
            trip=trip,
            roster=roster,
            emergency=emergency,
            meetup=meetup,
            days=days,
            packing=packing,
        )
        slug = slugify(trip.title or trip.destination)
        return html_str, slug