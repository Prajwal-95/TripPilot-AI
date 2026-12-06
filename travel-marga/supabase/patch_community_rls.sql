-- =============================================================================
-- Travel Marga — patch: World Chat (community_messages) production hardening
-- =============================================================================
-- Apply once to the live Supabase project (Database → SQL Editor).
--
-- Goals:
--   1. Row Level Security so only authenticated users can read the global chat
--      and only the author can write/update/delete their own messages. The
--      backend uses the service-role client (bypasses RLS); these policies keep
--      the direct browser/Realtime surface safe.
--   2. Broadcast every new message live via Supabase Realtime by adding the
--      table to the ``supabase_realtime`` publication (idempotent).
--
-- All statements are idempotent / safe to re-run.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Row Level Security
-- ---------------------------------------------------------------------------
ALTER TABLE public.community_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_messages_select_authenticated" ON public.community_messages;
CREATE POLICY "community_messages_select_authenticated"
    ON public.community_messages FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "community_messages_insert_own" ON public.community_messages;
CREATE POLICY "community_messages_insert_own"
    ON public.community_messages FOR INSERT
    TO authenticated
    WITH CHECK (sender_id = auth.uid());

DROP POLICY IF EXISTS "community_messages_update_own" ON public.community_messages;
CREATE POLICY "community_messages_update_own"
    ON public.community_messages FOR UPDATE
    TO authenticated
    USING (sender_id = auth.uid())
    WITH CHECK (sender_id = auth.uid());

DROP POLICY IF EXISTS "community_messages_delete_own" ON public.community_messages;
CREATE POLICY "community_messages_delete_own"
    ON public.community_messages FOR DELETE
    TO authenticated
    USING (sender_id = auth.uid());

-- Full replica identity so UPDATE/DELETE Realtime payloads carry the old row.
ALTER TABLE public.community_messages REPLICA IDENTITY FULL;

-- ---------------------------------------------------------------------------
-- 2. Realtime — broadcast inserts/updates/deletes to every connected client
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'community_messages'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.community_messages;
    END IF;
END $$;

-- Done. World Chat now broadcasts live and is protected by RLS.