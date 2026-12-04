-- ============================================================================
-- patch_expenses.sql
-- Idempotent patch: adds the Splitwise-style group expense splitter & budget
-- tracker (trip_expenses + trip_expense_splits) with members-only RLS and
-- Supabase Realtime.
--
-- Safe to run multiple times. Run against the same database as schema.sql
-- (after schema.sql and patch_group_chat.sql).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. trip_expenses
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

-- ---------------------------------------------------------------------------
-- 2. trip_expense_splits
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 3. RLS: only verified trip members (role >= 'member') may read/write.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 4. Enable Supabase Realtime for trip_expenses (live co-traveler updates).
-- ---------------------------------------------------------------------------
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