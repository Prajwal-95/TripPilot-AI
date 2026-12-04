-- ============================================================================
-- patch_polls.sql
-- Idempotent patch: adds Group Polls & Activity Voting with members-only RLS
-- and Supabase Realtime.
--
--   group_polls, group_poll_options, group_poll_votes  (quick polls)
--   activity_votes                                     (per-activity up/down)
--
-- Safe to run multiple times. Run against the same database as schema.sql
-- (after schema.sql, patch_community_rls.sql, patch_group_chat.sql,
-- patch_expenses.sql).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. group_polls
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS group_polls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  created_by_id UUID NOT NULL,
  created_by_name TEXT NOT NULL,
  question TEXT NOT NULL,
  allow_multiple BOOLEAN NOT NULL DEFAULT FALSE,
  is_closed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_group_polls_trip ON group_polls(trip_id);

-- ---------------------------------------------------------------------------
-- 2. group_poll_options
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS group_poll_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID NOT NULL REFERENCES group_polls(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_group_poll_options_poll ON group_poll_options(poll_id);

-- ---------------------------------------------------------------------------
-- 3. group_poll_votes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS group_poll_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID NOT NULL REFERENCES group_polls(id) ON DELETE CASCADE,
  option_id UUID NOT NULL REFERENCES group_poll_options(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  user_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(poll_id, option_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_group_poll_votes_poll ON group_poll_votes(poll_id);
CREATE INDEX IF NOT EXISTS idx_group_poll_votes_user ON group_poll_votes(user_id);

-- ---------------------------------------------------------------------------
-- 4. activity_votes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activity_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  activity_id UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  value INTEGER NOT NULL CHECK (value IN (-1, 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(activity_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_activity_votes_trip ON activity_votes(trip_id);
CREATE INDEX IF NOT EXISTS idx_activity_votes_activity ON activity_votes(activity_id);

-- ---------------------------------------------------------------------------
-- 5. RLS: only verified trip members (role >= 'member') may read/write.
-- ---------------------------------------------------------------------------
ALTER TABLE group_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE group_poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view polls" ON group_polls;
CREATE POLICY "Trip members can view polls" ON group_polls
  FOR SELECT USING (is_trip_member(trip_id, auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can insert polls" ON group_polls;
CREATE POLICY "Trip members can insert polls" ON group_polls
  FOR INSERT WITH CHECK (auth.uid() = created_by_id AND is_trip_member(trip_id, auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can update polls" ON group_polls;
CREATE POLICY "Trip members can update polls" ON group_polls
  FOR UPDATE USING (is_trip_member(trip_id, auth.uid(), 'member'));

DROP POLICY IF EXISTS "Trip members can view poll options" ON group_poll_options;
CREATE POLICY "Trip members can view poll options" ON group_poll_options
  FOR SELECT USING (is_trip_member((SELECT trip_id FROM group_polls WHERE id = poll_id), auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can insert poll options" ON group_poll_options;
CREATE POLICY "Trip members can insert poll options" ON group_poll_options
  FOR INSERT WITH CHECK (is_trip_member((SELECT trip_id FROM group_polls WHERE id = poll_id), auth.uid(), 'member'));

DROP POLICY IF EXISTS "Trip members can view poll votes" ON group_poll_votes;
CREATE POLICY "Trip members can view poll votes" ON group_poll_votes
  FOR SELECT USING (is_trip_member((SELECT trip_id FROM group_polls WHERE id = poll_id), auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can insert poll votes" ON group_poll_votes;
CREATE POLICY "Trip members can insert poll votes" ON group_poll_votes
  FOR INSERT WITH CHECK (auth.uid() = user_id AND is_trip_member((SELECT trip_id FROM group_polls WHERE id = poll_id), auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can delete poll votes" ON group_poll_votes;
CREATE POLICY "Trip members can delete poll votes" ON group_poll_votes
  FOR DELETE USING (auth.uid() = user_id AND is_trip_member((SELECT trip_id FROM group_polls WHERE id = poll_id), auth.uid(), 'member'));

DROP POLICY IF EXISTS "Trip members can view activity votes" ON activity_votes;
CREATE POLICY "Trip members can view activity votes" ON activity_votes
  FOR SELECT USING (is_trip_member(trip_id, auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can insert activity votes" ON activity_votes;
CREATE POLICY "Trip members can insert activity votes" ON activity_votes
  FOR INSERT WITH CHECK (auth.uid() = user_id AND is_trip_member(trip_id, auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can update activity votes" ON activity_votes;
CREATE POLICY "Trip members can update activity votes" ON activity_votes
  FOR UPDATE USING (auth.uid() = user_id AND is_trip_member(trip_id, auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can delete activity votes" ON activity_votes;
CREATE POLICY "Trip members can delete activity votes" ON activity_votes
  FOR DELETE USING (auth.uid() = user_id AND is_trip_member(trip_id, auth.uid(), 'member'));

-- ---------------------------------------------------------------------------
-- 6. Enable Supabase Realtime for live vote bars.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'group_poll_votes') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE group_poll_votes;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'activity_votes') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE activity_votes;
  END IF;
END $$;