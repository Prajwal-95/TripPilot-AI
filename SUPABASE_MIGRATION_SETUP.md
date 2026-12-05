# Travel Marga — Supabase Migration Setup Instructions

## 1. Create a Supabase Project

1. Go to https://app.supabase.com/ and create a new project
2. Note your project reference (e.g., `abcdefghijklmnop`)
3. Go to **Settings → API** to get:
   - **Project URL** → `https://<project-ref>.supabase.co`
   - **anon public** key → `VITE_SUPABASE_ANON_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role** key (secret) → `SUPABASE_SERVICE_ROLE_KEY`
4. Go to **Settings → Database** to get the connection string (for `SUPABASE_DB_URL`)

## 2. Apply the Database Schema

1. In the Supabase dashboard, go to **SQL Editor**
2. Paste the entire contents of `supabase/schema.sql`
3. Click **Run**

This creates:
- 25+ tables (profiles, trips, trip_members, itinerary_versions, days, activities, expenses, messages, packing_items, bookings, invites, join_requests, polls, votes, comments, reactions, journal, quests, generation_jobs, templates, trip_photos, audit_log, weather_cache)
- Row Level Security policies on all tables
- `is_trip_member()` helper function (SECURITY DEFINER)
- `on_auth_user_created` trigger that auto-creates `profiles` rows on signup
- `trip-photos` Storage bucket
- Updated-at triggers on all tables

> **Fresh database?** `supabase/schema.sql` already contains every table, RLS policy, and Realtime publication for all features — you can run it directly and skip the patches. The patches below are **idempotent** and only needed to **upgrade an existing database** that predates a feature.

### 2b. Optional — Incremental Feature Patches (existing/upgraded databases)

If you are upgrading an older database rather than starting fresh, apply these **in this exact order** (each is idempotent / safe to re-run):

1. `supabase/patch_community_rls.sql` — community RLS hardening
2. `supabase/patch_group_chat.sql` — `group_preference` + private `trip_group_messages` (members-only)
3. `supabase/patch_expenses.sql` — `trip_expenses` + `trip_expense_splits` (Splitwise-style splitter)
4. `supabase/patch_polls.sql` — `group_polls`, `group_poll_options`, `group_poll_votes`, `activity_votes`
5. `supabase/patch_packing.sql` — `trip_packing_items` (AI packing + shared group checklist)
6. `supabase/patch_live_safety.sql` — `trip_safety_checkins` (Live Trip Mode + one-tap check-ins)
7. `supabase/patch_drive_and_profiles.sql` — `shared_drive_url` / `shared_drive_label` on `trips` + `traveler_profiles`
8. `supabase/patch_adaptive_gps.sql` — `priority` column on `activities` + `trip_live_locations` (Live GPS adaptive re-optimization)
9. `supabase/patch_meetup_pin.sql` — `trip_meetup_pins` (Meetup Point & Live Countdown pin, members-only RLS + Realtime)

## 3. Environment Variables

### `travel-marga/frontend/.env.local`

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

### `travel-marga/backend/.env`

```bash
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
SUPABASE_DB_URL=postgresql+asyncpg://postgres.<project-ref>:<password>@db.<project-ref>.supabase.co:5432/postgres
SECRET_KEY=change-this-in-production
GROQ_API_KEY=<your-groq-key>
CORS_ORIGINS=http://localhost:3000
```

## 4. Install Dependencies

Frontend (`@supabase/supabase-js` is already installed):

```bash
cd travel-marga/frontend
npm install
```

Backend (`supabase` is already in `pyproject.toml`):

```bash
cd travel-marga/backend
pip install -e .
```

## 5. How Auth Works Now

- **Frontend**: Uses Supabase Auth directly (`signUp`, `signInWithPassword`, `signOut`)
- **Session**: Managed by Supabase client (auto-refresh, persistence in browser)
- **Backend**: Verifies Supabase JWT on protected routes via `verify_supabase_jwt()`
- **Profiles**: Auto-created via `on_auth_user_created` database trigger

## 6. How Data Access Works Now

- **Frontend**: Talks directly to Supabase via `supabase-api.ts` (all CRUD operations)
- **RLS**: Enforced by Supabase policies — users only see their own trips/members/data
- **Backend**: Kept for AI/LLM generation, external APIs, webhooks — verifies Supabase JWT

## 7. Backend Routes Still Active

| Route | Purpose |
|-------|---------|
| `GET /api/v1/auth/me` | Current user profile from `profiles` table |
| `PATCH /api/v1/auth/profile` | Update user profile |
| `POST /api/v1/auth/logout` | Logout endpoint (client handles actual sign-out) |
| `GET /api/v1/trips` | List trips (via Supabase service client) |
| `POST /api/v1/trips` | Create trip |
| `GET /api/v1/trips/{id}` | Get trip details |
| `PATCH /api/v1/trips/{id}` | Update trip |
| `DELETE /api/v1/trips/{id}` | Soft-delete trip |
| `GET /api/v1/trips/options` | Static form options |
| `/api/v1/generation/*` | AI/LLM trip generation (unchanged) |
| `/api/v1/copilot/*` | AI copilot chat (unchanged) |

## 8. Files Changed

- `supabase/schema.sql` — Complete PostgreSQL schema + RLS + Storage
- `travel-marga/backend/app/core/supabase.py` — New Supabase client module
- `travel-marga/backend/app/api/deps.py` — Supabase JWT verification dependency
- `travel-marga/backend/app/api/v1/auth.py` — Supabase-based auth routes
- `travel-marga/backend/app/api/v1/trips.py` — Supabase-based trip CRUD
- `travel-marga/backend/.env.example` — Updated Supabase variables
- `travel-marga/frontend/src/lib/supabase.ts` — Typed Supabase client + auth helpers
- `travel-marga/frontend/src/lib/supabase-api.ts` — Supabase CRUD API layer
- `travel-marga/frontend/src/context/auth-context.tsx` — Supabase Auth context
- `travel-marga/frontend/src/app/login/page.tsx` — Updated for Supabase Auth
- `travel-marga/frontend/src/app/register/page.tsx` — Updated for Supabase Auth
- `travel-marga/frontend/src/app/dashboard/page.tsx` — Uses Supabase API
- `travel-marga/frontend/src/app/trips/[id]/page.tsx` — Uses Supabase API
- `travel-marga/frontend/src/types/api.ts` — Added `Json` type
- `travel-marga/frontend/.env.example` — Updated Supabase variables
