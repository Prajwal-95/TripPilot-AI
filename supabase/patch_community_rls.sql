-- ============================================================================
-- Travel Marga — Community & Trip-Application RLS Patch
-- Paste this into the Supabase SQL Editor.
--
-- Idempotent: safe to run more than once. Does NOT re-run the initial schema.
-- Adds/updates:
--   * trip_members table (role check includes 'member')
--   * community_messages table
--   * trip_applications table
--   * is_trip_member() function (role hierarchy includes 'member')
--   * RLS policies for trip_members / community_messages / trip_applications
--   * ALTER PUBLICATION supabase_realtime for realtime tables
-- ============================================================================

-- Enable UUID extension (required for uuid_generate_v4() defaults below).
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ---------------------------------------------------------------------------
-- 3. trip_members (owner / editor / viewer / member / host)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trip_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('host', 'member', 'owner', 'editor', 'viewer')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  calendar_token TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(trip_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_trip_members_trip_id ON trip_members(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_members_user_id ON trip_members(user_id);

-- ---------------------------------------------------------------------------
-- 17b. community_messages (general real-time chat)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS community_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sender_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL DEFAULT '',
  sender_avatar TEXT,
  message_type TEXT NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'trip_invite')),
  content TEXT NOT NULL DEFAULT '',
  trip_id UUID NULL REFERENCES trips(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_messages_created_at ON community_messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_messages_trip_id ON community_messages(trip_id);

-- ---------------------------------------------------------------------------
-- 17c. trip_applications (join requests via community chat)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trip_applications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  applicant_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  applicant_name TEXT NOT NULL DEFAULT '',
  applicant_email TEXT NOT NULL DEFAULT '',
  intro_message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(trip_id, applicant_id)
);

CREATE INDEX IF NOT EXISTS idx_trip_applications_trip_id ON trip_applications(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_applications_applicant_id ON trip_applications(applicant_id);
CREATE INDEX IF NOT EXISTS idx_trip_applications_status ON trip_applications(status);

-- ---------------------------------------------------------------------------
-- ROW LEVEL SECURITY
-- ---------------------------------------------------------------------------

-- Helper: check if user is a member of a trip with a given minimum role.
-- Role hierarchy: viewer < member < editor < host < owner
CREATE OR REPLACE FUNCTION is_trip_member(trip_id UUID, user_id UUID, min_role TEXT DEFAULT 'viewer')
RETURNS BOOLEAN
SET search_path = public
SECURITY DEFINER
AS $$
DECLARE
  role_hierarchy TEXT[] := ARRAY['viewer', 'member', 'editor', 'host', 'owner'];
  user_role TEXT;
  min_level INTEGER;
  user_level INTEGER;
BEGIN
  -- Fully qualify column references so the parameter names (trip_id, user_id)
  -- never collide with table columns (fixes 42702 "column reference is ambiguous").
  SELECT tm.role INTO user_role
  FROM trip_members tm
  WHERE tm.trip_id = $1 AND tm.user_id = $2;

  IF user_role IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT array_position(role_hierarchy, user_role) INTO user_level;
  SELECT array_position(role_hierarchy, $3) INTO min_level;

  RETURN user_level >= min_level;
END;
$$ LANGUAGE plpgsql STABLE;

-- Enable RLS on the tables touched by this patch (idempotent).
ALTER TABLE trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE community_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_applications ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- trip_members policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Trip members can view memberships" ON trip_members;
CREATE POLICY "Trip members can view memberships" ON trip_members
  FOR SELECT USING (
    user_id = auth.uid()
    OR is_trip_member(trip_id, auth.uid(), 'viewer')
  );

DROP POLICY IF EXISTS "Trip owners can manage members" ON trip_members;
CREATE POLICY "Trip owners can manage members" ON trip_members
  FOR ALL USING (
    is_trip_member(trip_id, auth.uid(), 'owner')
  );

-- ---------------------------------------------------------------------------
-- community_messages policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated users can view community messages" ON community_messages;
CREATE POLICY "Authenticated users can view community messages" ON community_messages
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Users can insert their own community messages" ON community_messages;
CREATE POLICY "Users can insert their own community messages" ON community_messages
  FOR INSERT WITH CHECK (auth.uid() = sender_id);

DROP POLICY IF EXISTS "Users can update their own community messages" ON community_messages;
CREATE POLICY "Users can update their own community messages" ON community_messages
  FOR UPDATE USING (auth.uid() = sender_id);

-- ---------------------------------------------------------------------------
-- trip_applications policies
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Trip members can view trip applications" ON trip_applications;
CREATE POLICY "Trip members can view trip applications" ON trip_applications
  FOR SELECT USING (
    applicant_id = auth.uid()
    OR is_trip_member(trip_id, auth.uid(), 'viewer')
  );

DROP POLICY IF EXISTS "Users can insert their own trip applications" ON trip_applications;
CREATE POLICY "Users can insert their own trip applications" ON trip_applications
  FOR INSERT WITH CHECK (auth.uid() = applicant_id);

DROP POLICY IF EXISTS "Trip owners can update trip applications" ON trip_applications;
CREATE POLICY "Trip owners can update trip applications" ON trip_applications
  FOR UPDATE USING (
    is_trip_member(trip_id, auth.uid(), 'owner')
    OR (SELECT trips.owner_id FROM trips WHERE trips.id = trip_applications.trip_id) = auth.uid()
  );

-- ---------------------------------------------------------------------------
-- Supabase Realtime publication
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'community_messages'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE community_messages';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'trip_applications'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE trip_applications';
  END IF;
END $$;

-- ============================================================================
-- End of patch
-- ============================================================================
