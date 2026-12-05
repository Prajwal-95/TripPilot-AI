-- ============================================================================
-- Travel Marga — Supabase Schema
-- Paste this into the Supabase SQL Editor.
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ---------------------------------------------------------------------------
-- 1. profiles (extends Supabase Auth users)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  bio TEXT,
  preferred_currency TEXT NOT NULL DEFAULT 'USD',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  subscription_tier TEXT NOT NULL DEFAULT 'free',
  upi_id TEXT,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 2. trips
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trips (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  destination TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  travelers INTEGER NOT NULL DEFAULT 1,
  budget_minor BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  estimated_budget_inr BIGINT NOT NULL DEFAULT 0,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  tags TEXT[] NOT NULL DEFAULT '{}',
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  group_preference TEXT NOT NULL DEFAULT 'both' CHECK (group_preference IN ('ladies_only', 'gents_only', 'both')),
  forked_from_id UUID REFERENCES trips(id) ON DELETE SET NULL,
  fork_count INTEGER NOT NULL DEFAULT 0,
  shared_drive_url TEXT,
  shared_drive_label TEXT,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trips_owner_id ON trips(owner_id);
CREATE INDEX IF NOT EXISTS idx_trips_deleted_at ON trips(deleted_at);
CREATE INDEX IF NOT EXISTS idx_trips_forked_from ON trips(forked_from_id);

-- ---------------------------------------------------------------------------
-- 3. trip_members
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
-- 4. itinerary_versions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS itinerary_versions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL DEFAULT 1,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('ai', 'manual')),
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  generation_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(trip_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_itinerary_versions_trip_id ON itinerary_versions(trip_id);
CREATE INDEX IF NOT EXISTS idx_itinerary_versions_current ON itinerary_versions(trip_id, is_current);

-- ---------------------------------------------------------------------------
-- 5. days
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS days (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  itinerary_version_id UUID NOT NULL REFERENCES itinerary_versions(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  day_index INTEGER NOT NULL DEFAULT 1,
  theme TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(itinerary_version_id, day_index)
);

CREATE INDEX IF NOT EXISTS idx_days_itinerary_version_id ON days(itinerary_version_id);

-- ---------------------------------------------------------------------------
-- 6. activities
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activities (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  day_id UUID NOT NULL REFERENCES days(id) ON DELETE CASCADE,
  position BIGINT NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'sightseeing',
  start_time TEXT NOT NULL DEFAULT '09:00',
  duration_min INTEGER NOT NULL DEFAULT 60,
  estimated_cost_minor BIGINT NOT NULL DEFAULT 0,
  location_name TEXT NOT NULL DEFAULT '',
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  location_unverified BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'flexible' CHECK (priority IN ('must_see', 'flexible', 'optional')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(day_id, position)
);

CREATE INDEX IF NOT EXISTS idx_activities_day_id ON activities(day_id);

-- ---------------------------------------------------------------------------
-- 7. expenses
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  paid_by_user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  amount_minor BIGINT NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  fx_rate DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  category TEXT NOT NULL DEFAULT 'other',
  spent_on DATE NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_trip_id ON expenses(trip_id);
CREATE INDEX IF NOT EXISTS idx_expenses_deleted_at ON expenses(deleted_at);

-- ---------------------------------------------------------------------------
-- 8. expense_splits
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS expense_splits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  expense_id UUID NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  share_minor BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expense_splits_expense_id ON expense_splits(expense_id);

-- ---------------------------------------------------------------------------
-- 9. messages
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES messages(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_messages_trip_id ON messages(trip_id);
CREATE INDEX IF NOT EXISTS idx_messages_parent_id ON messages(parent_id);

-- ---------------------------------------------------------------------------
-- 10. packing_items
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS packing_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  quantity INTEGER NOT NULL DEFAULT 1,
  assigned_to UUID REFERENCES profiles(id) ON DELETE SET NULL,
  is_packed BOOLEAN NOT NULL DEFAULT FALSE,
  packed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  packed_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_packing_items_trip_id ON packing_items(trip_id);
CREATE INDEX IF NOT EXISTS idx_packing_items_trip_category ON packing_items(trip_id, category);

-- ---------------------------------------------------------------------------
-- 11. bookings
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  booking_type TEXT NOT NULL CHECK (booking_type IN ('flight', 'train', 'lodging', 'rental_cab')),
  provider_name TEXT NOT NULL,
  confirmation_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed',
  title TEXT NOT NULL,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ,
  location_start TEXT,
  location_end TEXT,
  details JSONB,
  cost BIGINT,
  currency TEXT NOT NULL DEFAULT 'USD',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bookings_trip_id ON bookings(trip_id);

-- ---------------------------------------------------------------------------
-- 12. invites
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS invites (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor', 'viewer')),
  expires_at TIMESTAMPTZ,
  max_uses INTEGER,
  current_uses INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invites_trip_id ON invites(trip_id);

-- ---------------------------------------------------------------------------
-- 13. join_requests
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS join_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  message TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_join_requests_trip_id ON join_requests(trip_id);
CREATE INDEX IF NOT EXISTS idx_join_requests_user_id ON join_requests(user_id);

-- ---------------------------------------------------------------------------
-- 14. polls
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS polls (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  is_closed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_polls_trip_id ON polls(trip_id);

-- ---------------------------------------------------------------------------
-- 15. poll_options
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS poll_options (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  poll_id UUID NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  vote_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_poll_options_poll_id ON poll_options(poll_id);

-- ---------------------------------------------------------------------------
-- 16. votes (poll votes / activity votes)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS votes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  poll_option_id UUID REFERENCES poll_options(id) ON DELETE CASCADE,
  activity_id UUID REFERENCES activities(id) ON DELETE CASCADE,
  value INTEGER NOT NULL DEFAULT 0 CHECK (value IN (-1, 0, 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT vote_target_check CHECK (
    (poll_option_id IS NOT NULL) <> (activity_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_votes_user_id ON votes(user_id);
CREATE INDEX IF NOT EXISTS idx_votes_activity_id ON votes(activity_id);

-- ---------------------------------------------------------------------------
-- 17. comments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS comments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_comments_trip_id ON comments(trip_id);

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
-- 17d. trip_group_messages (private, members-only trip group chat)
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

CREATE INDEX IF NOT EXISTS idx_trip_group_messages_trip_created ON trip_group_messages(trip_id, created_at);

-- ---------------------------------------------------------------------------
-- 17e. trip_expenses & trip_expense_splits (Splitwise-style group expense
--      splitter & budget tracker). Members-only; see patch_expenses.sql.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trip_expenses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  paid_by_id UUID NOT NULL,
  paid_by_name TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other'
    CHECK (category IN ('stay', 'food', 'transport', 'activities', 'other')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  split_type TEXT NOT NULL DEFAULT 'equal' CHECK (split_type IN ('equal', 'custom')),
  is_settlement BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_expenses_trip_created ON trip_expenses(trip_id, created_at);
CREATE INDEX IF NOT EXISTS idx_trip_expenses_paid_by ON trip_expenses(paid_by_id);

CREATE TABLE IF NOT EXISTS trip_expense_splits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  expense_id UUID NOT NULL REFERENCES trip_expenses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  user_name TEXT NOT NULL,
  share_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (share_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_expense_splits_expense ON trip_expense_splits(expense_id);
CREATE INDEX IF NOT EXISTS idx_trip_expense_splits_user ON trip_expense_splits(user_id);

-- RLS: only verified trip members (role >= 'member') may read/write.
ALTER TABLE trip_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_expense_splits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view expenses" ON trip_expenses;
CREATE POLICY "Trip members can view expenses" ON trip_expenses
  FOR SELECT USING (is_trip_member(trip_id, auth.uid(), 'member'));

DROP POLICY IF EXISTS "Trip members can insert expenses" ON trip_expenses;
CREATE POLICY "Trip members can insert expenses" ON trip_expenses
  FOR INSERT WITH CHECK (
    auth.uid() = paid_by_id
    AND is_trip_member(trip_id, auth.uid(), 'member')
  );

DROP POLICY IF EXISTS "Trip members can delete expenses" ON trip_expenses;
CREATE POLICY "Trip members can delete expenses" ON trip_expenses
  FOR DELETE USING (is_trip_member(trip_id, auth.uid(), 'member'));

DROP POLICY IF EXISTS "Trip members can view expense splits" ON trip_expense_splits;
CREATE POLICY "Trip members can view expense splits" ON trip_expense_splits
  FOR SELECT USING (
    is_trip_member(
      (SELECT trip_id FROM trip_expenses WHERE id = expense_id),
      auth.uid(),
      'member'
    )
  );

DROP POLICY IF EXISTS "Trip members can insert expense splits" ON trip_expense_splits;
CREATE POLICY "Trip members can insert expense splits" ON trip_expense_splits
  FOR INSERT WITH CHECK (
    is_trip_member(
      (SELECT trip_id FROM trip_expenses WHERE id = expense_id),
      auth.uid(),
      'member'
    )
  );

DROP POLICY IF EXISTS "Trip members can delete expense splits" ON trip_expense_splits;
CREATE POLICY "Trip members can delete expense splits" ON trip_expense_splits
  FOR DELETE USING (
    is_trip_member(
      (SELECT trip_id FROM trip_expenses WHERE id = expense_id),
      auth.uid(),
      'member'
    )
  );

-- Enable Supabase Realtime so co-travelers see new expenses live.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'trip_expenses'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_expenses;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 17f. group_polls, group_poll_options, group_poll_votes & activity_votes
--      (Group Polls & Activity Voting). Members-only; see patch_polls.sql.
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

CREATE TABLE IF NOT EXISTS group_poll_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID NOT NULL REFERENCES group_polls(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_group_poll_options_poll ON group_poll_options(poll_id);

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

-- RLS: only verified trip members (role >= 'member') may read/write.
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

-- Enable Supabase Realtime for live vote bars.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'group_poll_votes') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE group_poll_votes;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'activity_votes') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE activity_votes;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 17g. trip_packing_items (AI Smart Packing List & Shared Group Checklist)
--      Personal items are private to their owner; group items are shared.
--      See patch_packing.sql.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trip_packing_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal', 'group')),
  owner_user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  created_by_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'essentials'
    CHECK (category IN ('clothing', 'electronics', 'documents', 'toiletries', 'health', 'group_gear', 'essentials')),
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  is_packed BOOLEAN NOT NULL DEFAULT FALSE,
  claimed_by_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  claimed_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_packing_items_trip ON trip_packing_items(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_packing_items_owner ON trip_packing_items(owner_user_id);

-- RLS: members may read/write group items and their own personal items.
ALTER TABLE trip_packing_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view packing items" ON trip_packing_items;
CREATE POLICY "Trip members can view packing items" ON trip_packing_items
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'member')
    AND (scope = 'group' OR owner_user_id = auth.uid())
  );
DROP POLICY IF EXISTS "Trip members can insert packing items" ON trip_packing_items;
CREATE POLICY "Trip members can insert packing items" ON trip_packing_items
  FOR INSERT WITH CHECK (
    is_trip_member(trip_id, auth.uid(), 'member')
    AND (scope = 'group' OR owner_user_id = auth.uid())
  );
DROP POLICY IF EXISTS "Trip members can update packing items" ON trip_packing_items;
CREATE POLICY "Trip members can update packing items" ON trip_packing_items
  FOR UPDATE USING (
    is_trip_member(trip_id, auth.uid(), 'member')
    AND (scope = 'group' OR owner_user_id = auth.uid())
  );
DROP POLICY IF EXISTS "Trip members can delete packing items" ON trip_packing_items;
CREATE POLICY "Trip members can delete packing items" ON trip_packing_items
  FOR DELETE USING (
    is_trip_member(trip_id, auth.uid(), 'member')
    AND (scope = 'group' OR owner_user_id = auth.uid())
  );

-- Enable Supabase Realtime so group claims / check-offs sync live.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'trip_packing_items') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_packing_items;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 17h. trip_safety_checkins (Live Trip Mode one-tap safety check-ins)
--      Members-only; see patch_live_safety.sql.
-- ---------------------------------------------------------------------------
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

-- RLS: trip members (role >= 'member') may read and post check-ins.
ALTER TABLE trip_safety_checkins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view safety checkins" ON trip_safety_checkins;
CREATE POLICY "Trip members can view safety checkins" ON trip_safety_checkins
  FOR SELECT USING (is_trip_member(trip_id, auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip members can insert safety checkins" ON trip_safety_checkins;
CREATE POLICY "Trip members can insert safety checkins" ON trip_safety_checkins
  FOR INSERT WITH CHECK (auth.uid() = user_id AND is_trip_member(trip_id, auth.uid(), 'member'));

-- Enable Supabase Realtime for live member status updates.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'trip_safety_checkins') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_safety_checkins;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 17h2. trip_live_locations (opt-in live GPS + delay for Adaptive GPS)
--        Members-only; see patch_adaptive_gps.sql. One row per (trip, user).
-- ---------------------------------------------------------------------------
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

-- RLS: trip members (role >= 'member') may read and upsert their own location.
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

-- Enable Supabase Realtime so co-travelers see live status/delay updates.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'trip_live_locations') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_live_locations;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 17h3. trip_meetup_pins (one active "Meetup Point & Live Countdown" per trip)
--        Members read; editors/hosts pin, update, or clear. See
--        patch_meetup_pin.sql. Realtime-enabled for the live countdown banner.
-- ---------------------------------------------------------------------------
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

DROP POLICY IF EXISTS "Trip members can view meetup pin" ON trip_meetup_pins;
CREATE POLICY "Trip members can view meetup pin" ON trip_meetup_pins
  FOR SELECT USING (is_trip_member(trip_id, auth.uid(), 'member'));
DROP POLICY IF EXISTS "Trip editors can insert meetup pin" ON trip_meetup_pins;
CREATE POLICY "Trip editors can insert meetup pin" ON trip_meetup_pins
  FOR INSERT WITH CHECK (is_trip_member(trip_id, auth.uid(), 'editor'));
DROP POLICY IF EXISTS "Trip editors can update meetup pin" ON trip_meetup_pins;
CREATE POLICY "Trip editors can update meetup pin" ON trip_meetup_pins
  FOR UPDATE USING (is_trip_member(trip_id, auth.uid(), 'editor'))
  WITH CHECK (is_trip_member(trip_id, auth.uid(), 'editor'));
DROP POLICY IF EXISTS "Trip editors can delete meetup pin" ON trip_meetup_pins;
CREATE POLICY "Trip editors can delete meetup pin" ON trip_meetup_pins
  FOR DELETE USING (is_trip_member(trip_id, auth.uid(), 'editor'));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'trip_meetup_pins') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_meetup_pins;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 17i. traveler_profiles (verified traveler cards & trust badges)
--       Public-readable; only the owner may edit their row.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS traveler_profiles (
  user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  bio TEXT,
  home_city TEXT,
  gender TEXT CHECK (gender IN ('female', 'male', 'non_binary', 'prefer_not_to_say')),
  travel_styles TEXT[] NOT NULL DEFAULT '{}',
  languages TEXT[] NOT NULL DEFAULT '{}',
  is_email_verified BOOLEAN NOT NULL DEFAULT TRUE,
  is_phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_id_verified BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- RLS: any authenticated user can read cards; only the owner edits their row.
ALTER TABLE traveler_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view traveler profiles" ON traveler_profiles;
CREATE POLICY "Authenticated users can view traveler profiles" ON traveler_profiles
  FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Users can insert their own traveler profile" ON traveler_profiles;
CREATE POLICY "Users can insert their own traveler profile" ON traveler_profiles
  FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users can update their own traveler profile" ON traveler_profiles;
CREATE POLICY "Users can update their own traveler profile" ON traveler_profiles
  FOR UPDATE USING (auth.uid() = user_id);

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
-- 18. reactions (activity / message reactions)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  activity_id UUID REFERENCES activities(id) ON DELETE CASCADE,
  message_id UUID REFERENCES messages(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT reaction_target_check CHECK (
    (activity_id IS NOT NULL) <> (message_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_reactions_activity_id ON reactions(activity_id);
CREATE INDEX IF NOT EXISTS idx_reactions_message_id ON reactions(message_id);

-- ---------------------------------------------------------------------------
-- 19. journal
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS journal (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  day_id UUID REFERENCES days(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_journal_trip_id ON journal(trip_id);

-- ---------------------------------------------------------------------------
-- 20. quests
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  completed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  verification_photo_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quests_trip_id ON quests(trip_id);

-- ---------------------------------------------------------------------------
-- 21. generation_jobs (AI generation tracking)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS generation_jobs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  prompt TEXT,
  result_version_id UUID REFERENCES itinerary_versions(id) ON DELETE SET NULL,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_generation_jobs_trip_id ON generation_jobs(trip_id);
CREATE INDEX IF NOT EXISTS idx_generation_jobs_status ON generation_jobs(status);

-- ---------------------------------------------------------------------------
-- 22. templates
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS templates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  destination TEXT NOT NULL,
  duration_days INTEGER NOT NULL,
  season TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  estimated_cost_inr BIGINT NOT NULL DEFAULT 0,
  estimated_cost_usd BIGINT NOT NULL DEFAULT 0,
  source_trip_id UUID REFERENCES trips(id) ON DELETE SET NULL,
  creator_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  fork_count INTEGER NOT NULL DEFAULT 0,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_templates_destination ON templates(destination);

-- ---------------------------------------------------------------------------
-- 23. trip_photos (Supabase Storage references)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trip_photos (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  storage_bucket TEXT NOT NULL DEFAULT 'trip-photos',
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_photos_trip_id ON trip_photos(trip_id);

-- ---------------------------------------------------------------------------
-- 24. audit_log
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID REFERENCES trips(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  diff JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_trip_id ON audit_log(trip_id);

-- ---------------------------------------------------------------------------
-- 25. weather_cache
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS weather_cache (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  forecast JSONB NOT NULL DEFAULT '{}'::jsonb,
  cached_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(trip_id, date)
);

CREATE INDEX IF NOT EXISTS idx_weather_cache_trip_id ON weather_cache(trip_id);

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE itinerary_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE days ENABLE ROW LEVEL SECURITY;
ALTER TABLE activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE packing_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE quests ENABLE ROW LEVEL SECURITY;
ALTER TABLE generation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE trip_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE weather_cache ENABLE ROW LEVEL SECURITY;

-- Helper: check if user is a member of a trip with a given minimum role
CREATE OR REPLACE FUNCTION trip_member_role(trip_id UUID, user_id UUID)
RETURNS TEXT AS $$
  SELECT role FROM trip_members
  WHERE trip_id = $1 AND user_id = $2;
$$ LANGUAGE sql STABLE;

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

-- ---------------------------------------------------------------------------
-- profiles policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Users can view their own profile" ON profiles
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile" ON profiles
  FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "Users can insert their own profile" ON profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- trips policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view trips they belong to" ON trips
  FOR SELECT USING (
    owner_id = auth.uid()
    OR is_trip_member(id, auth.uid(), 'viewer')
    OR (is_public AND deleted_at IS NULL)
  );

CREATE POLICY "Owners can insert trips" ON trips
  FOR INSERT WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Trip owners and editors can update trips" ON trips
  FOR UPDATE USING (
    owner_id = auth.uid()
    OR is_trip_member(id, auth.uid(), 'editor')
  );

CREATE POLICY "Trip owners can soft-delete trips" ON trips
  FOR UPDATE USING (
    owner_id = auth.uid()
    AND deleted_at IS NOT NULL
  );

-- ---------------------------------------------------------------------------
-- trip_members policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view memberships" ON trip_members
  FOR SELECT USING (
    user_id = auth.uid()
    OR is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Trip owners can manage members" ON trip_members
  FOR ALL USING (
    is_trip_member(trip_id, auth.uid(), 'owner')
  );

-- ---------------------------------------------------------------------------
-- itinerary_versions policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view itinerary versions" ON itinerary_versions
  FOR SELECT USING (
    is_trip_member(
      (SELECT t.id FROM trips t WHERE t.id = itinerary_versions.trip_id),
      auth.uid(), 'viewer'
    )
  );

CREATE POLICY "Trip editors can manage itinerary versions" ON itinerary_versions
  FOR ALL USING (
    is_trip_member(
      (SELECT t.id FROM trips t WHERE t.id = itinerary_versions.trip_id),
      auth.uid(), 'editor'
    )
  );

-- ---------------------------------------------------------------------------
-- days policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view days" ON days
  FOR SELECT USING (
    is_trip_member(
      (SELECT t.id FROM trips t JOIN itinerary_versions iv ON iv.trip_id = t.id WHERE iv.id = days.itinerary_version_id),
      auth.uid(), 'viewer'
    )
  );

CREATE POLICY "Trip editors can manage days" ON days
  FOR ALL USING (
    is_trip_member(
      (SELECT t.id FROM trips t JOIN itinerary_versions iv ON iv.trip_id = t.id WHERE iv.id = days.itinerary_version_id),
      auth.uid(), 'editor'
    )
  );

-- ---------------------------------------------------------------------------
-- activities policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view activities" ON activities
  FOR SELECT USING (
    is_trip_member(
      (SELECT t.id FROM trips t
       JOIN itinerary_versions iv ON iv.trip_id = t.id
       JOIN days d ON d.itinerary_version_id = iv.id
       WHERE d.id = activities.day_id),
      auth.uid(), 'viewer'
    )
  );

CREATE POLICY "Trip editors can manage activities" ON activities
  FOR ALL USING (
    is_trip_member(
      (SELECT t.id FROM trips t
       JOIN itinerary_versions iv ON iv.trip_id = t.id
       JOIN days d ON d.itinerary_version_id = iv.id
       WHERE d.id = activities.day_id),
      auth.uid(), 'editor'
    )
  );

-- ---------------------------------------------------------------------------
-- expenses policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view expenses" ON expenses
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Trip members can insert expenses" ON expenses
  FOR INSERT WITH CHECK (
    is_trip_member(trip_id, auth.uid(), 'editor')
  );

CREATE POLICY "Trip editors can update expenses" ON expenses
  FOR UPDATE USING (
    is_trip_member(trip_id, auth.uid(), 'editor')
  );

-- ---------------------------------------------------------------------------
-- messages policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view messages" ON messages
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Trip members can insert messages" ON messages
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Users can update their own messages" ON messages
  FOR UPDATE USING (
    auth.uid() = user_id
  );

-- ---------------------------------------------------------------------------
-- packing_items policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view packing items" ON packing_items
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Trip editors can manage packing items" ON packing_items
  FOR ALL USING (
    is_trip_member(trip_id, auth.uid(), 'editor')
  );

-- ---------------------------------------------------------------------------
-- bookings policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view bookings" ON bookings
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Trip editors can manage bookings" ON bookings
  FOR ALL USING (
    is_trip_member(trip_id, auth.uid(), 'editor')
  );

-- ---------------------------------------------------------------------------
-- invites policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view invites" ON invites
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Trip owners can manage invites" ON invites
  FOR ALL USING (
    is_trip_member(trip_id, auth.uid(), 'owner')
  );

-- ---------------------------------------------------------------------------
-- join_requests policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view join requests" ON join_requests
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Users can insert their own join requests" ON join_requests
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
  );

CREATE POLICY "Trip owners can update join requests" ON join_requests
  FOR UPDATE USING (
    is_trip_member(trip_id, auth.uid(), 'owner')
  );

-- ---------------------------------------------------------------------------
-- polls / poll_options / votes policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view polls" ON polls
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Trip members can insert polls" ON polls
  FOR INSERT WITH CHECK (
    is_trip_member(trip_id, auth.uid(), 'editor')
  );

CREATE POLICY "Trip members can view poll options" ON poll_options
  FOR SELECT USING (
    is_trip_member(
      (SELECT polls.trip_id FROM polls WHERE polls.id = poll_options.poll_id),
      auth.uid(), 'viewer'
    )
  );

CREATE POLICY "Users can insert their own votes" ON votes
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
  );

CREATE POLICY "Users can view votes on trips they belong to" ON votes
  FOR SELECT USING (
    (poll_option_id IS NOT NULL
     AND is_trip_member(
       (SELECT p.trip_id FROM polls p JOIN poll_options po ON po.poll_id = p.id WHERE po.id = votes.poll_option_id),
       auth.uid(), 'viewer'
     ))
    OR
    (activity_id IS NOT NULL
     AND is_trip_member(
       (SELECT t.id FROM trips t
        JOIN itinerary_versions iv ON iv.trip_id = t.id
        JOIN days d ON d.itinerary_version_id = iv.id
        WHERE d.id = (
          SELECT activities.day_id FROM activities WHERE activities.id = votes.activity_id
        )),
       auth.uid(), 'viewer'
     ))
  );

-- ---------------------------------------------------------------------------
-- comments policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view comments" ON comments
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Trip members can insert comments" ON comments
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Users can update their own comments" ON comments
  FOR UPDATE USING (
    auth.uid() = user_id
  );

-- ---------------------------------------------------------------------------
-- reactions policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Users can view reactions on trips they belong to" ON reactions
  FOR SELECT USING (
    (activity_id IS NOT NULL
     AND is_trip_member(
       (SELECT t.id FROM trips t
        JOIN itinerary_versions iv ON iv.trip_id = t.id
        JOIN days d ON d.itinerary_version_id = iv.id
        WHERE d.id = (
          SELECT activities.day_id FROM activities WHERE activities.id = reactions.activity_id
        )),
       auth.uid(), 'viewer'
     ))
    OR
    (message_id IS NOT NULL
     AND is_trip_member(
       (SELECT messages.trip_id FROM messages WHERE messages.id = reactions.message_id),
       auth.uid(), 'viewer'
     ))
  );

CREATE POLICY "Users can insert their own reactions" ON reactions
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
  );

-- ---------------------------------------------------------------------------
-- community_messages policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Authenticated users can view community messages" ON community_messages
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Users can insert their own community messages" ON community_messages
  FOR INSERT WITH CHECK (
    auth.uid() = sender_id
  );

CREATE POLICY "Users can update their own community messages" ON community_messages
  FOR UPDATE USING (
    auth.uid() = sender_id
  );

-- ---------------------------------------------------------------------------
-- trip_applications policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view trip applications" ON trip_applications
  FOR SELECT USING (
    applicant_id = auth.uid()
    OR is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Users can insert their own trip applications" ON trip_applications
  FOR INSERT WITH CHECK (
    auth.uid() = applicant_id
  );

CREATE POLICY "Trip owners can update trip applications" ON trip_applications
  FOR UPDATE USING (
    is_trip_member(trip_id, auth.uid(), 'owner')
    OR (SELECT trips.owner_id FROM trips WHERE trips.id = trip_applications.trip_id) = auth.uid()
  );

-- ---------------------------------------------------------------------------
-- trip_group_messages policies (private, members-only group chat)
-- Only the host (owner) and accepted co-travelers (member/editor/host/owner)
-- may read or post. Non-members get no rows and cannot insert.
-- ---------------------------------------------------------------------------
ALTER TABLE trip_group_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Trip members can view group chat messages" ON trip_group_messages
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'member')
  );

CREATE POLICY "Trip members can insert group chat messages" ON trip_group_messages
  FOR INSERT WITH CHECK (
    auth.uid() = sender_id
    AND is_trip_member(trip_id, auth.uid(), 'member')
  );

-- ============================================================================
-- Supabase Realtime publication
-- ============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE community_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE trip_applications;
ALTER PUBLICATION supabase_realtime ADD TABLE trip_group_messages;

-- ============================================================================
-- Auto-create profiles row on auth signup
-- ============================================================================
CREATE POLICY "Trip members can view journal entries" ON journal
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Users can manage their own journal entries" ON journal
  FOR ALL USING (
    auth.uid() = user_id
  );

-- ---------------------------------------------------------------------------
-- quests policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view quests" ON quests
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Trip editors can manage quests" ON quests
  FOR ALL USING (
    is_trip_member(trip_id, auth.uid(), 'editor')
  );

-- ---------------------------------------------------------------------------
-- generation_jobs policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Users can view their own generation jobs" ON generation_jobs
  FOR SELECT USING (
    auth.uid() = user_id
  );

CREATE POLICY "Users can insert their own generation jobs" ON generation_jobs
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
  );

-- ---------------------------------------------------------------------------
-- templates policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Anyone can view templates" ON templates
  FOR SELECT USING (true);

CREATE POLICY "Creators can manage their own templates" ON templates
  FOR ALL USING (
    auth.uid() = creator_id
  );

-- ---------------------------------------------------------------------------
-- trip_photos policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view trip photos" ON trip_photos
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

CREATE POLICY "Trip members can insert trip photos" ON trip_photos
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND is_trip_member(trip_id, auth.uid(), 'editor')
  );

-- ---------------------------------------------------------------------------
-- audit_log policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view audit log" ON audit_log
  FOR SELECT USING (
    trip_id IS NULL
    OR is_trip_member(trip_id, auth.uid(), 'viewer')
  );

-- ---------------------------------------------------------------------------
-- weather_cache policies
-- ---------------------------------------------------------------------------
CREATE POLICY "Trip members can view weather cache" ON weather_cache
  FOR SELECT USING (
    is_trip_member(trip_id, auth.uid(), 'viewer')
  );

-- ---------------------------------------------------------------------------
-- Auto-create profiles row on auth signup
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
SET search_path = public
SECURITY DEFINER
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'display_name', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- Supabase Storage buckets
-- ============================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('trip-photos', 'trip-photos', false)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for trip-photos bucket
CREATE POLICY "Authenticated users can upload trip photos" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'trip-photos'
    AND auth.uid() IS NOT NULL
  );

CREATE POLICY "Trip members can view trip photos" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'trip-photos'
    AND auth.uid() IS NOT NULL
  );

CREATE POLICY "Users can delete their own trip photos" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'trip-photos'
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================================
-- Updated-at triggers
-- ============================================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE tbl text;
BEGIN
  FOR tbl IN (
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  )
  LOOP
    -- Only manage the updated_at trigger on tables that actually have the column,
    -- otherwise the trigger raises "record new has no field updated_at" on UPDATE.
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'updated_at'
    ) THEN
      EXECUTE format(
        'DROP TRIGGER IF EXISTS update_%I_updated_at ON %I; '
        'CREATE TRIGGER update_%I_updated_at '
        'BEFORE UPDATE ON %I '
        'FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();',
        tbl, tbl, tbl, tbl
      );
    ELSE
      EXECUTE format('DROP TRIGGER IF EXISTS update_%I_updated_at ON %I;', tbl, tbl);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- End of schema
-- ============================================================================