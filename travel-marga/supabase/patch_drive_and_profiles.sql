-- =============================================================================
-- Travel Marga — patch: shared Drive album + verified traveler profiles
-- =============================================================================
-- Apply this once to the live Supabase project (Database → SQL Editor).
--
-- Live Supabase has NO public.users table. User identity (id, email,
-- display_name) comes from Supabase Auth (auth.users / the verified JWT).
-- Extended profile fields live in public.traveler_profiles. The backend
-- /api/v1/profiles/* endpoints read identity from the JWT and only touch
-- traveler_profiles, so this patch just guarantees the table + columns exist.
--
-- All statements are idempotent (IF NOT EXISTS) so re-running is safe.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. traveler_profiles — extended profile + trust badges (public card)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.traveler_profiles (
    user_id                 uuid PRIMARY KEY,
    display_name            text        NOT NULL,
    avatar_url              text,
    bio                     text,
    home_city               text,
    gender                  text,
    travel_styles           jsonb       NOT NULL DEFAULT '[]'::jsonb,
    languages               jsonb       NOT NULL DEFAULT '[]'::jsonb,
    emergency_contact_name  text,
    emergency_contact_phone text,
    is_email_verified       boolean     NOT NULL DEFAULT true,
    is_phone_verified       boolean     NOT NULL DEFAULT false,
    is_id_verified          boolean     NOT NULL DEFAULT false,
    updated_at              timestamptz NOT NULL DEFAULT now()
);

-- Columns added after the table first shipped (safe to re-run).
ALTER TABLE public.traveler_profiles
    ADD COLUMN IF NOT EXISTS avatar_url              text,
    ADD COLUMN IF NOT EXISTS bio                     text,
    ADD COLUMN IF NOT EXISTS home_city               text,
    ADD COLUMN IF NOT EXISTS gender                  text,
    ADD COLUMN IF NOT EXISTS travel_styles           jsonb       DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS languages               jsonb       DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS emergency_contact_name  text,
    ADD COLUMN IF NOT EXISTS emergency_contact_phone text,
    ADD COLUMN IF NOT EXISTS is_email_verified       boolean     DEFAULT true,
    ADD COLUMN IF NOT EXISTS is_phone_verified       boolean     DEFAULT false,
    ADD COLUMN IF NOT EXISTS is_id_verified          boolean     DEFAULT false,
    ADD COLUMN IF NOT EXISTS updated_at              timestamptz DEFAULT now();

-- avatar_url must hold compressed data:image/... base64 avatars (~15-45 KB), so
-- it must be TEXT — never VARCHAR(n) (which fails with "value too long").
ALTER TABLE public.traveler_profiles ALTER COLUMN avatar_url TYPE TEXT;

-- The SQLAlchemy model maps travel_styles / languages as JSON. Some early
-- deployments created them as text[] (ARRAY); that mismatch makes every INSERT
-- fail with ProgrammingError ("column is of type text[] but expression is of
-- type json") and the avatar is silently dropped. Force jsonb to match the
-- model. to_jsonb() is a no-op when the column is already jsonb, so this is
-- idempotent and safe to re-run.
ALTER TABLE public.traveler_profiles ALTER COLUMN travel_styles DROP DEFAULT;
ALTER TABLE public.traveler_profiles ALTER COLUMN travel_styles TYPE jsonb USING to_jsonb(travel_styles);
UPDATE public.traveler_profiles SET travel_styles = '{}'::jsonb WHERE travel_styles IS NULL;
ALTER TABLE public.traveler_profiles ALTER COLUMN travel_styles SET DEFAULT '[]'::jsonb;
ALTER TABLE public.traveler_profiles ALTER COLUMN travel_styles SET NOT NULL;

ALTER TABLE public.traveler_profiles ALTER COLUMN languages DROP DEFAULT;
ALTER TABLE public.traveler_profiles ALTER COLUMN languages TYPE jsonb USING to_jsonb(languages);
UPDATE public.traveler_profiles SET languages = '{}'::jsonb WHERE languages IS NULL;
ALTER TABLE public.traveler_profiles ALTER COLUMN languages SET DEFAULT '[]'::jsonb;
ALTER TABLE public.traveler_profiles ALTER COLUMN languages SET NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. trips — shared Google Drive album columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.trips
    ADD COLUMN IF NOT EXISTS shared_drive_url   text,
    ADD COLUMN IF NOT EXISTS shared_drive_label text;

-- ---------------------------------------------------------------------------
-- 3. Row Level Security — owner can read/write their own card; authenticated
--    users can read any card (hosts vetting applicants). The backend uses the
--    service-role client for writes, but enabling RLS keeps the anon/authenticated
--    surface safe if queried directly from the browser.
-- ---------------------------------------------------------------------------
ALTER TABLE public.traveler_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "traveler_profiles_select_authenticated" ON public.traveler_profiles;
CREATE POLICY "traveler_profiles_select_authenticated"
    ON public.traveler_profiles FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "traveler_profiles_insert_own" ON public.traveler_profiles;
CREATE POLICY "traveler_profiles_insert_own"
    ON public.traveler_profiles FOR INSERT
    TO authenticated
    WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "traveler_profiles_update_own" ON public.traveler_profiles;
CREATE POLICY "traveler_profiles_update_own"
    ON public.traveler_profiles FOR UPDATE
    TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- Done.