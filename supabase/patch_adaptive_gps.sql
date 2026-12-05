-- ============================================================================
-- patch_adaptive_gps.sql
-- Idempotent patch:
--   1. Activity `priority` column (must_see | flexible | optional)
--   2. `trip_live_locations` (opt-in live GPS + delay for Adaptive GPS)
--
-- Safe to run multiple times. Run against the same database as schema.sql
-- (after schema.sql, patch_community_rls.sql, patch_group_chat.sql,
-- patch_expenses.sql, patch_polls.sql, patch_packing.sql,
-- patch_live_safety.sql, patch_drive_and_profiles.sql).
-- ============================================================================

-- 1. Activity priority ------------------------------------------------------
ALTER TABLE activities ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'flexible';

-- Add the CHECK constraint only if it does not already exist.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'activities_priority_check'
  ) THEN
    ALTER TABLE activities
      ADD CONSTRAINT activities_priority_check
      CHECK (priority IN ('must_see', 'flexible', 'optional'));
  END IF;
END $$;

-- 2. Live member locations --------------------------------------------------
CREATE TABLE IF NOT EXISTS trip_live_locations (
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  accuracy_m DOUBLE PRECISION,
  delay_minutes INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_trip_live_locations_trip ON trip_live_locations(trip_id);

ALTER TABLE trip_live_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view live locations" ON trip_live_locations;
CREATE POLICY "Trip members can view live locations" ON trip_live_locations
  FOR SELECT USING (is_trip_member(trip_id, auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can insert live locations" ON trip_live_locations;
CREATE POLICY "Trip members can insert live locations" ON trip_live_locations
  FOR INSERT WITH CHECK (auth.uid() = user_id AND is_trip_member(trip_id, auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can update live locations" ON trip_live_locations;
CREATE POLICY "Trip members can update live locations" ON trip_live_locations
  FOR UPDATE USING (auth.uid() = user_id AND is_trip_member(trip_id, auth.uid(), 'member'));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'trip_live_locations') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_live_locations;
  END IF;
END $$;