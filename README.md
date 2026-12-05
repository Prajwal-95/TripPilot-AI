# TripPilot AI

**Plan group trips with AI, navigate with live maps, and keep everyone in sync — all in one place.**

TripPilot AI is a collaborative trip-planning platform (the `travel-marga` monorepo). A host describes a trip in a sentence and gets a structured, day-by-day itinerary; the group then refines it together with maps, transit estimates, real-time chat, and safe, members-only coordination.

---

## Project Overview

TripPilot AI turns a rough idea ("5 days in Kyoto, ~$1500, easy pace") into an editable itinerary and a shared workspace. It combines AI itinerary generation with zero-config maps, live transit estimates, an interactive drag-and-drop editor, offline exports, and a real-time community for finding co-travelers — including **Safety Preferences** (Ladies Only / Gents Only / Both) and a **private, members-only group chat** for each trip.

- **Backend:** FastAPI + SQLAlchemy (async) + Alembic, with Supabase (PostgreSQL + Auth + Realtime) and Redis.
- **Frontend:** Next.js (App Router) + React + TypeScript + Tailwind CSS.
- **Testing:** pytest (API + RBAC matrix) and Playwright (E2E).

---

## Core Features Implemented

- **AI Itinerary Generation** — Produces structured days with named places, categories, coordinates, time slots, and estimated costs, tailored to destination, budget, and travel preferences (pace, style, max places/day).
- **Direct Google Maps Integration** — Zero-API-key, per-stop map pins plus dynamic multi-stop **"View Full Day Route"** links that open the day's route in Google Maps.
- **Real-Time Transit Estimators** — Haversine distance and walk / transit / drive time badges rendered between consecutive stops.
- **Interactive Itinerary Editor** — Long-press cross-day drag-and-drop via `@dnd-kit`, inline custom notes, deletions, and single-activity or full-day AI **"Re-Roll"**.
- **Offline Travel Exports** — RFC 5545 `.ics` calendar export and a clean Print-to-PDF layout.
- **Real-Time Community Chat & Co-Traveler Matchmaking** — `/community` live chat (Supabase Realtime), rich Trip Invite Cards, **Safety Preferences** (Ladies Only / Gents Only / Both) with filtering and badges, an applicant review/approval workflow, and a members-only **Private Trip Group Chat** per trip.
- **Splitwise-Style Expense Splitter & Budget Tracker** — members log shared expenses (equal or custom splits), see a live total-spend + category breakdown, per-member net balances, and a simplified **"Who Owes Whom"** settlement list with one-click *Mark Paid*; backed by a minimum-transactions debt-simplification engine and Supabase Realtime.
- **Group Polls & Activity Voting** — members create quick polls (2–8 options, single or multiple choice) right inside the private group chat, vote with one click, and watch live percentage bars (winner highlighted when closed); each itinerary activity also carries 👍/👎 group votes with live up/down tallies. Creator or trip owner can close a poll; all backed by members-only RLS and Supabase Realtime.
- **AI Smart Packing List & Shared Group Checklist** — a one-click **✨ AI Auto-Generate** builds a tailored 15–22 item personal packing list (destination / season / duration / planned activities) across Clothing, Electronics, Documents, Health & Toiletries and Essentials; a separate **Shared Group Gear** tab lets any member add, **claim ("I'll Bring This")**, and check off communal items (first-aid kit, multi-port charger, board games, booking printouts). Personal items stay private to each traveler, group items sync live via Supabase Realtime, with an "X/Y Packed" progress pill.
- **Live Trip Mode & One-Tap Safety Check-Ins** — a mobile-first on-the-ground companion: one-tap **Reached Safely / Heading to Next / Need Help (SOS)** check-ins (with confirmation) that broadcast into the Private Trip Group Chat and a live member status strip (Supabase Realtime); today's focused itinerary timeline with per-stop Google Maps + a high-contrast full-screen **"Show Cab Driver"** card (local script + phonetic pronunciation, LLM-assisted with offline fallback); and a destination-aware **Emergency & Helplines** card (Police / Ambulance / Women's / Tourist) with tap-to-call.
- **Shared Google Drive Photo Album** — every trip workspace has a shared album card so co-travelers upload and view **full-resolution photos in one Google Drive / Google Photos folder** (no app storage quota used). Editors+ can link, edit, or remove the album (validated to `drive.google.com` / `photos.google.com` HTTPS URLs); members get a one-click **"Open & Upload Photos in Google Drive"** button plus **Copy Link** with "Copied!" feedback.
- **Verified Traveler Profiles & Trust Badges** — each user maintains a public traveler card (bio, home city, travel-style chips, languages spoken) with **Email / Phone / ID Verified** trust badges and computed **Trips Joined / Hosted** stats. Hosts see inline trust badges + travel-style pills on each applicant in the **Host Review Panel** and can click any applicant or community host name to open the full **Traveler Profile** modal before accepting; editable via the Navbar user menu and `/community`.
- **Real-Time GPS Adaptive Tracking & Priority-Aware AI Re-Optimization** — inside Live Trip Mode, travelers opt into live GPS (`watchPosition`, throttled pings) so the app compares their real location + clock against the day's remaining stops (Haversine travel estimate) and flags them when they're **15+ min behind**. A non-intrusive delay banner offers **"Preview Adjusted Plan"**, which calls a priority-aware AI re-organizer (LLM with a deterministic fallback) that **preserves every `must_see` stop** (reordering by proximity, tightening durations, or shifting overflow to tomorrow), **trims `optional`/`flexible` stops first**, and recomputes realistic time slots — shown as a before/after diff preview that hosts/editors can **Apply** in one tap. Each activity carries a one-click **Must-See / Flexible / Optional** priority pill.
- **Live Destination Weather & Rain-Aware Day Alerts** — a sleek weather card (on the trip page and inside Live Trip Mode) shows **current conditions** (temperature, feels-like, humidity, wind + icon) and a compact **multi-day forecast strip** for the destination, powered by **Open-Meteo** (free, **zero API key required**, 30-minute in-memory cache, graceful seasonal preview for trips >14 days out). Any day with a **≥50% rain probability or rain/storm codes** gets a subtle amber **"☔ Rain Expected"** pill on its header so the group knows to pack umbrellas or favor indoor stops.
- **AI Trip Story & Social Caption Generator** — members (owner / host / editor / member) click **"✨ Trip Story & Captions"** to turn the itinerary (days, stops, **Must-See** highlights, custom notes), co-traveler names, and the shared **Google Drive photo album** into a ready-to-post recap. Pick a **format** (Instagram Carousel · WhatsApp Group Recap · Travel Blog Story) and **tone** (Adventurous · Aesthetic · Funny & Casual · Heartfelt), then generate, tweak in an editable box, and **copy** (with Instagram's 2,200-char indicator) or **share straight to WhatsApp**. LLM-powered with a deterministic offline fallback so it never fails — and **zero extra database migrations** required.
- **AI Local Scam, Etiquette & Safety Briefing ("Know Before You Go")** — members click **"🛡️ Safety & Scam Guide"** (also linked inside Live Trip Mode) for a tailored, destination-specific safety + cultural guide. Choose a **focus** — Auto (Trip Profile) · Women's Safety · General & Scams · Evening & Transit — and **Refresh** anytime. Four scannable, color-coded sections: **Common Scams & How to Avoid Them** (the trick vs. how to stay safe), **Cultural Etiquette & Dress Code**, **Safe Transit & Personal Security** (with a **Ladies-Only Group Tailored** badge that auto-appears for `ladies_only` trips), and **Money, Cash & Tipping**. One click **shares the key takeaways into the private group chat** so every co-traveler sees them. LLM-powered with a 1-hour in-memory cache and a smart India-vs-international deterministic offline fallback so it never fails — **zero extra database migrations** required.
- **Meetup Point & Live Countdown Pin** — hosts/editors (`owner` / `host` / `editor`) pin an active meeting spot with a target time in two taps: pick a **quick time preset** (**In 15m · 30m · 45m · 1h**) or a **custom time**, optionally auto-fill coordinates from **today's itinerary stops**, and add a landmark note. A live **1-second countdown banner** ("Meet in 24m 10s", turning amber under 5 minutes, "Meetup time!" once it passes) appears at the top of **Live Trip Mode**, the **Private Trip Group Chat**, and the trip workspace for **every approved member**, with one-tap **Walking Directions** (Google Maps). Pinning auto-posts an announcement card into the group chat, and editors can **Edit** or hit **"Everyone Here"** to clear it — all synced live via Supabase Realtime (members-only RLS).
- **AI Local Food & Must-Try Dishes Guide** — members click **"🍽️ Local Food"** in the workspace toolbar (or **"Food Nearby"** on any day header to pre-select that day) to discover authentic regional **must-try dishes** (with veg/non-veg/egg dietary dots, spice level, best mealtime and estimated price) and **recommended local eateries near that day's actual route**. Filter by **day** (Entire Trip · Day 1 · Day 2 …) and **dietary** (All · Pure Veg · Non-Veg · Street Food & Budget), **Refresh Picks** anytime, open any spot in **Google Maps** in one tap, and—for hosts/editors—**"+ Add to Day"** appends the eatery straight into the itinerary as a flexible food stop. LLM-powered with a 1-hour in-memory cache and a smart India-vs-international deterministic offline fallback so it never fails — **zero extra database migrations** required.
- **AI "Golden Hour & Crowd-Beat" Smart Timing Advisor** — members click **"✨ Crowd-Beat & Golden Hour"** in the workspace toolbar (or **"Best Timing"** on any day header to pre-select that day) for insider timing intelligence on that day's stops. A warm **Golden Hour window** banner (evening + morning) headlines a 1–2 sentence actionable insight, then **per-stop timing cards** show a **crowd badge** (Low / Moderate / Peak), a **heat / sun badge** (Cool & Shaded / Warm / High Midday Heat), a **🌅 Golden Hour Pick** star on scenic sunset/sunrise stops, and a **Current → Recommended** time comparison with a concise insider tip (e.g., *"Arrive before 8:30 AM to beat tour buses"*). Hosts/editors get a one-click **"Apply Optimized Clock Times"** that re-sequences and re-times the day around those ideal windows and refreshes the timeline instantly. LLM-powered with a 30-minute in-memory cache and a deterministic outdoor/indoor classifier fallback (beaches/forts/viewpoints → morning or sunset golden hour; cafes/museums/markets → midday) so it never fails — **zero extra database migrations** required.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Backend | FastAPI, SQLAlchemy (async) + asyncpg, Alembic, PyJWT, Argon2, Redis |
| Frontend | Next.js 14+ (App Router), React, TypeScript, Tailwind CSS, `@dnd-kit`, Zustand |
| Data / Auth / Realtime | Supabase (PostgreSQL + Auth + Realtime) |
| Tests | pytest + pytest-asyncio (embedded Postgres), Playwright |

---

## Repository Structure

```
.
├── README.md                     # This file
├── docs/                         # Design notes (assumptions, decisions)
├── supabase/                     # Database schema + idempotent patches
│   ├── schema.sql
│   ├── patch_community_rls.sql
│   └── patch_group_chat.sql      # Safety preferences + private group chat
│   └── patch_expenses.sql        # Splitwise-style group expense splitter
│   └── patch_polls.sql           # Group polls + activity voting (members-only)
│   └── patch_packing.sql         # AI packing list + shared group checklist
│   └── patch_live_safety.sql     # Live Trip Mode + one-tap safety check-ins
│   └── patch_drive_and_profiles.sql  # Shared Drive album + verified traveler profiles
│   └── patch_adaptive_gps.sql    # Activity priority + live GPS adaptive re-optimization
└── travel-marga/
    ├── backend/                  # FastAPI application
    │   ├── app/
    │   │   ├── api/v1/           # Routers (trips, community, group_chat, ...)
    │   │   ├── core/             # Config, security, database, Supabase
    │   │   ├── models/           # SQLAlchemy models
    │   │   ├── schemas/          # Pydantic schemas
    │   │   └── services/         # Business logic
    │   ├── alembic/              # Migrations
    │   ├── tests/                # pytest suite (API + RBAC matrix)
    │   ├── .env.example
    │   └── pyproject.toml
    └── frontend/                 # Next.js application
        ├── src/
        │   ├── app/              # App Router pages (/community, /trips/[id], ...)
        │   ├── components/       # UI + feature components
        │   ├── lib/              # API client, Supabase client, stores
        │   └── types/            # TypeScript types
        ├── tests/                # Playwright E2E specs
        ├── scripts/              # Manual QA helper
        ├── .env.example
        └── package.json
```

---

## Local Setup & Run

### Prerequisites
- **Python 3.11+**
- **Node.js 18+**
- A **Supabase project** (recommended) *or* a local **PostgreSQL + Redis** (the test suite uses an embedded Postgres and needs neither).

### 1. Configure the database
Create a Supabase project, then run the SQL in order (Supabase SQL Editor or `psql`). A **fresh database can run `supabase/schema.sql` directly** — it already contains every table, RLS policy, and Realtime publication for all features below. The `patch_*.sql` files are idempotent and exist to **upgrade an existing database** that predates a feature; on a brand-new project they are safe to run (they no-op) but not required.
1. `supabase/schema.sql`
2. `supabase/patch_community_rls.sql`
3. `supabase/patch_group_chat.sql` (adds `group_preference` + the private `trip_group_messages` table with RLS)
4. `supabase/patch_expenses.sql` (adds `trip_expenses` + `trip_expense_splits` with members-only RLS and Realtime)
5. `supabase/patch_polls.sql` (adds `group_polls`, `group_poll_options`, `group_poll_votes`, `activity_votes` with members-only RLS and Realtime)
6. `supabase/patch_packing.sql` (adds `trip_packing_items` — personal + shared group packing items with members-only RLS and Realtime)
7. `supabase/patch_live_safety.sql` (adds `trip_safety_checkins` — one-tap safety check-ins with members-only RLS and Realtime)
8. `supabase/patch_drive_and_profiles.sql` (adds `shared_drive_url` / `shared_drive_label` on `trips` + the public-readable `traveler_profiles` table)
9. `supabase/patch_adaptive_gps.sql` (adds the `priority` column on `activities` and the members-only `trip_live_locations` table with Realtime — Live GPS adaptive re-optimization)

### 2. Backend
```bash
cd travel-marga/backend
python -m venv venv
venv\Scripts\activate           # macOS/Linux: source venv/bin/activate
pip install -e ".[dev]"         # installs runtime + test/dev dependencies
copy .env.example .env          # macOS/Linux: cp .env.example .env
# Edit .env: set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
#            SUPABASE_DB_URL, SECRET_KEY (and GROQ_API_KEY for AI generation)
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend
```bash
cd travel-marga/frontend
npm install
copy .env.example .env.local    # macOS/Linux: cp .env.example .env.local
# Edit .env.local: NEXT_PUBLIC_API_URL, NEXT_PUBLIC_SUPABASE_URL,
#                  NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev                     # http://localhost:3000
```

### 4. Run the test suites
```bash
# Backend (API + RBAC matrix; spins up embedded Postgres automatically)
cd travel-marga/backend
pytest tests/api/test_group_chat.py tests/api/test_community.py \
       tests/api/test_trip_applications.py tests/api/test_rbac_matrix.py -v

# Frontend (E2E; expects the frontend dev server on :3000)
cd travel-marga/frontend
npx playwright test tests/group-chat-and-preferences.spec.ts
```

### API docs
- Swagger UI: <http://localhost:8000/docs>
- ReDoc: <http://localhost:8000/redoc>

---

## Environment Variables

Copy the templates and fill in placeholders — **never commit real secrets** (`.env` and `.env.local` are gitignored).

- **Backend** — `travel-marga/backend/.env.example` → `.env`
  Core (`ENVIRONMENT`, `SECRET_KEY`, `CORS_ORIGINS`), Supabase (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`), and `GROQ_API_KEY` / `LLM_MODEL` for AI generation.
- **Frontend** — `travel-marga/frontend/.env.example` → `.env.local`
  `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

---

## Testing Summary

- **Backend:** `pytest` — API behavior and a parametrized RBAC matrix covering owner / editor / viewer / non-member / unauthenticated across every trip-scoped route (non-members get `404`, viewers get `403` on writes, private group chat is members-only).
- **Frontend:** `npx playwright test` — mocked, deterministic E2E for Safety Preferences (filter pills, `GroupPreferenceSelector`, invite-card + apply-dialog badges) and the Private Trip Group Chat drawer, on desktop and mobile viewports.

---

## License

MIT.