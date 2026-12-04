-- ============================================================================
-- patch_packing.sql
-- Idempotent patch: adds the AI Smart Packing List & Shared Group Checklist.
--
--   trip_packing_items  (personal + group packing items with claim/check-off)
--
-- Personal items (scope = 'personal') are private to their owner; group items
-- (scope = 'group') are visible to every approved trip member.  Members-only
-- RLS + Supabase Realtime for live group check-offs.
--
-- Safe to run multiple times. Run against the same database as schema.sql
-- (after schema.sql, patch_community_rls.sql, patch_group_chat.sql,
-- patch_expenses.sql, patch_polls.sql).
-- ============================================================================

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

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'trip_packing_items') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE trip_packing_items;
  END IF;
END $$;