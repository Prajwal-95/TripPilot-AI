-- ============================================================================
-- patch_reactions.sql
--   Activity emoji reactions & star ratings (members-only).
--   The ORM models (app/models/activity_reaction.py) expect these tables, but
--   they were never added to schema.sql, so the live DB raised
--   UndefinedTableError (PGRST205) -> 500 on
--     POST /api/v1/activities/{id}/reactions
--     POST /api/v1/activities/{id}/ratings
--   Run this once against the live database (idempotent).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.activity_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  reaction TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_activity_reactions_user_activity_reaction UNIQUE (user_id, activity_id, reaction)
);

CREATE INDEX IF NOT EXISTS idx_activity_reactions_activity ON public.activity_reactions(activity_id);

ALTER TABLE public.activity_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view activity reactions" ON public.activity_reactions;
CREATE POLICY "Trip members can view activity reactions" ON public.activity_reactions
  FOR SELECT USING (is_trip_member(
    (SELECT v.trip_id FROM itinerary_versions v
       JOIN days d ON d.itinerary_version_id = v.id
       JOIN activities a ON a.day_id = d.id
      WHERE a.id = activity_id), auth.uid(), 'member'));

DROP POLICY IF EXISTS "Users can insert their own activity reactions" ON public.activity_reactions;
CREATE POLICY "Users can insert their own activity reactions" ON public.activity_reactions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own activity reactions" ON public.activity_reactions;
CREATE POLICY "Users can delete their own activity reactions" ON public.activity_reactions
  FOR DELETE USING (auth.uid() = user_id);


CREATE TABLE IF NOT EXISTS public.activity_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  activity_id UUID NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_activity_ratings_user_activity UNIQUE (user_id, activity_id)
);

CREATE INDEX IF NOT EXISTS idx_activity_ratings_activity ON public.activity_ratings(activity_id);

ALTER TABLE public.activity_ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Trip members can view activity ratings" ON public.activity_ratings;
CREATE POLICY "Trip members can view activity ratings" ON public.activity_ratings
  FOR SELECT USING (is_trip_member(
    (SELECT v.trip_id FROM itinerary_versions v
       JOIN days d ON d.itinerary_version_id = v.id
       JOIN activities a ON a.day_id = d.id
      WHERE a.id = activity_id), auth.uid(), 'member'));

DROP POLICY IF EXISTS "Users can insert their own activity ratings" ON public.activity_ratings;
CREATE POLICY "Users can insert their own activity ratings" ON public.activity_ratings
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own activity ratings" ON public.activity_ratings;
CREATE POLICY "Users can update their own activity ratings" ON public.activity_ratings
  FOR UPDATE USING (auth.uid() = user_id);