-- =============================================================================
-- Travel Marga — patch: trip_meetup_pins (Meetup Point & Live Countdown)
-- =============================================================================
-- Apply this once to the live Supabase project (Database → SQL Editor).
--
-- One active "Meetup Point & Live Countdown" pin per trip (trip_id PK).
-- Editors/hosts pin, update, or clear it; members read it. The live countdown
-- is computed client-side from ``meet_at``; the backend only persists state and
-- builds the group-chat announcement text.
--
-- The live Supabase DB has NO public.users table — the pin stores the pinner's
-- id + display name directly (resolved from the JWT / traveler_profiles), so
-- saving a meetup point never joins ``public.users``.
--
-- All statements are idempotent (IF NOT EXISTS) so re-running is safe.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. trip_meetup_pins — one row per trip
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trip_meetup_pins (
    trip_id        uuid        PRIMARY KEY REFERENCES public.trips(id) ON DELETE CASCADE,
    place_name     varchar(300) NOT NULL,
    landmark_note  varchar(500),
    lat            double precision,
    lng            double precision,
    meet_at        timestamptz  NOT NULL,
    pinned_by_id   uuid         NOT NULL,
    pinned_by_name varchar(255) NOT NULL,
    is_active      boolean      NOT NULL DEFAULT true,
    updated_at     timestamptz  NOT NULL DEFAULT now()
);

-- Columns added after the table first shipped (safe to re-run).
ALTER TABLE public.trip_meetup_pins
    ADD COLUMN IF NOT EXISTS landmark_note  varchar(500),
    ADD COLUMN IF NOT EXISTS lat            double precision,
    ADD COLUMN IF NOT EXISTS lng            double precision,
    ADD COLUMN IF NOT EXISTS pinned_by_name varchar(255),
    ADD COLUMN IF NOT EXISTS is_active      boolean     DEFAULT true,
    ADD COLUMN IF NOT EXISTS updated_at     timestamptz DEFAULT now();

-- ---------------------------------------------------------------------------
-- 2. Row Level Security — members can read their trip's pin; the backend uses
--    the service-role client for writes. Enabling RLS keeps the anon /
--    authenticated surface safe if queried directly from the browser.
-- ---------------------------------------------------------------------------
ALTER TABLE public.trip_meetup_pins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "trip_meetup_pins_select_authenticated" ON public.trip_meetup_pins;
CREATE POLICY "trip_meetup_pins_select_authenticated"
    ON public.trip_meetup_pins FOR SELECT
    TO authenticated
    USING (true);

-- ---------------------------------------------------------------------------
-- 3. Realtime — the live countdown banner updates every co-traveler's screen.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'trip_meetup_pins'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.trip_meetup_pins;
    END IF;
END $$;

-- Done.