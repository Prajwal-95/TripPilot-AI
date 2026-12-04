-- ============================================================================
-- patch_live_safety.sql
-- Idempotent patch: adds Live Trip Mode one-tap safety check-ins.
--
--   trip_safety_checkins  (reached_safely | heading_next | need_help)
--
-- Members-only RLS + Supabase Realtime so co-travelers see live status pings.
--
-- Safe to run multiple times. Run against the same database as schema.sql
-- (after schema.sql, patch_community_rls.sql, patch_group_chat.sql,
-- patch_expenses.sql, patch_polls.sql, patch_packing.sql).
-- ============================================================================

CREATE TABLE IF NOT EXISTS trip_safety_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reached_safely', 'heading_next', 'need_help')),
  place_name TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_safety_checkins_trip_created ON trip_safety_checkins(trip_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trip_safety_checkins_user ON trip_safety_checkins(user_id);

ALTER TABLE trip_safety_checkins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view safety checkins" ON trip_safety_checkins;
CREATE POLICY "Trip members can view safety checkins" ON trip_safety_checkins
  FOR SELECT USING (is_trip_member(trip_id, auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can insert safety checkins" ON trip_safety_checkins;
CREATE POLICY "Trip members can insert safety checkins" ON trip_safety_checkins
  FOR INSERT WITH CHECK (auth.uid() = user_id AND is_trip_member(trip_id, auth.uid(), 'member'));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'trip_safety_checkins') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_safety_checkins;
  END IF;
END $$;