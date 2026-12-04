-- ============================================================================
-- patch_drive_and_profiles.sql
-- Idempotent patch:
--   1. Shared Google Drive photo album columns on `trips`
--   2. `traveler_profiles` (verified traveler cards & trust badges)
--
-- Safe to run multiple times. Run against the same database as schema.sql
-- (after schema.sql, patch_community_rls.sql, patch_group_chat.sql,
-- patch_expenses.sql, patch_polls.sql, patch_packing.sql, patch_live_safety.sql).
-- ============================================================================

-- 1. Shared Google Drive album columns on trips ---------------------------
ALTER TABLE trips ADD COLUMN IF NOT EXISTS shared_drive_url TEXT;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS shared_drive_label TEXT;

-- 2. Traveler profiles ----------------------------------------------------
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