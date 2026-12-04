-- ============================================================================
-- patch_group_chat.sql
-- Idempotent patch: adds the Safety & Group Preference filter to trips and the
-- private, members-only trip group chat (trip_group_messages) with strict RLS.
--
-- Safe to run multiple times. Run against the same database as schema.sql.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. group_preference on trips (Ladies Only | Gents Only | Both Allowed)
-- ---------------------------------------------------------------------------
ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS group_preference TEXT NOT NULL DEFAULT 'both';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'trips_group_preference_check'
  ) THEN
    ALTER TABLE trips
      ADD CONSTRAINT trips_group_preference_check
      CHECK (group_preference IN ('ladies_only', 'gents_only', 'both'));
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. trip_group_messages (private trip group chat)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trip_group_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL DEFAULT '',
  sender_avatar TEXT,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_group_messages_trip_created
  ON trip_group_messages(trip_id, created_at);

-- ---------------------------------------------------------------------------
-- 3. RLS: only the host and accepted members may read/post
-- ---------------------------------------------------------------------------
ALTER TABLE trip_group_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view group chat messages" ON trip_group_messages;
CREATE POLICY "Trip members can view group chat messages" ON trip_group_messages
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'member')
  );

DROP POLICY IF EXISTS "Trip members can insert group chat messages" ON trip_group_messages;
CREATE POLICY "Trip members can insert group chat messages" ON trip_group_messages
  FOR INSERT WITH CHECK (
    auth.uid() = sender_id
    AND is_trip_member(trip_id, auth.uid(), 'member')
  );

-- ---------------------------------------------------------------------------
-- 4. Enable Supabase Realtime for the group chat table
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'trip_group_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_group_messages;
  END IF;
END $$;