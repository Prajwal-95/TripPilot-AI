-- ============================================================================
-- patch_meetup_pin.sql
-- Idempotent patch:
--   `trip_meetup_pins` — one active "Meetup Point & Live Countdown" pin per trip
--   (trip_id is the Primary Key). Members can read; editors/hosts can
--   insert/update/delete. Enabled for Supabase Realtime so the live countdown
--   banner appears, updates, or clears on every co-traveler's screen.
--
-- Safe to run multiple times. Run against the same database as schema.sql
-- (after schema.sql and the earlier feature patches, in the order documented
-- in SUPABASE_MIGRATION_SETUP.md).
-- ============================================================================

CREATE TABLE IF NOT EXISTS trip_meetup_pins (
  trip_id UUID PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
  place_name TEXT NOT NULL,
  landmark_note TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  meet_at TIMESTAMPTZ NOT NULL,
  pinned_by_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  pinned_by_name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE trip_meetup_pins ENABLE ROW LEVEL SECURITY;

-- Any approved trip member (role >= 'member') can read the active pin.
DROP POLICY IF EXISTS "Trip members can view meetup pin" ON trip_meetup_pins;
CREATE POLICY "Trip members can view meetup pin" ON trip_meetup_pins
  FOR SELECT USING (is_trip_member(trip_id, auth.uid(), 'member'));

-- Editors / hosts / owner (role >= 'editor') can pin / update.
DROP POLICY IF EXISTS "Trip editors can insert meetup pin" ON trip_meetup_pins;
CREATE POLICY "Trip editors can insert meetup pin" ON trip_meetup_pins
  FOR INSERT WITH CHECK (is_trip_member(trip_id, auth.uid(), 'editor'));

DROP POLICY IF EXISTS "Trip editors can update meetup pin" ON trip_meetup_pins;
CREATE POLICY "Trip editors can update meetup pin" ON trip_meetup_pins
  FOR UPDATE USING (is_trip_member(trip_id, auth.uid(), 'editor'))
  WITH CHECK (is_trip_member(trip_id, auth.uid(), 'editor'));

-- Editors / hosts / owner can clear the pin ("Everyone Here").
DROP POLICY IF EXISTS "Trip editors can delete meetup pin" ON trip_meetup_pins;
CREATE POLICY "Trip editors can delete meetup pin" ON trip_meetup_pins
  FOR DELETE USING (is_trip_member(trip_id, auth.uid(), 'editor'));

-- Enable Supabase Realtime so setting / updating / clearing a pin is live.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'trip_meetup_pins') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_meetup_pins;
  END IF;
END $$;