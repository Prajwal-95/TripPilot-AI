-- =============================================================================
-- Travel Marga — patch: private follow requests (Instagram-style)
-- =============================================================================
-- Apply this once to the live Supabase project (Database → SQL Editor).
--
-- Live Supabase has NO public.users table. User identity (id, email) comes from
-- Supabase Auth (auth.users / the verified JWT). Extended profile fields live in
-- public.traveler_profiles.
--
-- This patch creates public.user_follows: one row per ordered pair
-- (follower_id, following_id) with status pending | accepted | declined.
--
-- Row Level Security is ENABLED so rows are strictly restricted to
-- auth.uid() = follower_id OR auth.uid() = following_id — nobody else can read
-- who follows whom.
--
-- All statements are idempotent (IF NOT EXISTS / IF NOT EXISTS policies) so
-- re-running is safe.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. user_follows — private follow requests + accepted follows
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_follows (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    follower_id     uuid NOT NULL,
    following_id    uuid NOT NULL,
    status          text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'accepted', 'declined')),
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (follower_id, following_id)
);

-- Helpful lookups for the owner-only feed and the accept/decline endpoints.
CREATE INDEX IF NOT EXISTS idx_user_follows_following_id
    ON public.user_follows (following_id);
CREATE INDEX IF NOT EXISTS idx_user_follows_follower_id
    ON public.user_follows (follower_id);
CREATE INDEX IF NOT EXISTS idx_user_follows_status
    ON public.user_follows (status);

-- ---------------------------------------------------------------------------
-- 2. Row Level Security — strictly owner-scoped
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_follows_select_owner_or_target" ON public.user_follows;
CREATE POLICY "user_follows_select_owner_or_target"
    ON public.user_follows FOR SELECT
    TO authenticated
    USING (auth.uid() = follower_id OR auth.uid() = following_id);

DROP POLICY IF EXISTS "user_follows_insert_own_follower" ON public.user_follows;
CREATE POLICY "user_follows_insert_own_follower"
    ON public.user_follows FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = follower_id);

DROP POLICY IF EXISTS "user_follows_update_own_target" ON public.user_follows;
CREATE POLICY "user_follows_update_own_target"
    ON public.user_follows FOR UPDATE
    TO authenticated
    USING (auth.uid() = following_id)
    WITH CHECK (auth.uid() = following_id);

DROP POLICY IF EXISTS "user_follows_delete_own" ON public.user_follows;
CREATE POLICY "user_follows_delete_own"
    ON public.user_follows FOR DELETE
    TO authenticated
    USING (auth.uid() = follower_id OR auth.uid() = following_id);

-- Done.
