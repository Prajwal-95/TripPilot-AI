-- ============================================================================
-- community_trip_invites
-- Stores real user-published trip invites surfaced at the top of /dashboard.
-- Run this once against the Supabase project (SQL editor) to enable the
-- dedicated store. The API gracefully falls back to community_messages when
-- this table is absent, so this step is optional but recommended.
-- ============================================================================

create table if not exists public.community_trip_invites (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  owner_id uuid not null,
  owner_name text not null default '',
  title text not null default '',
  destination text not null default '',
  start_date text not null default '',
  end_date text not null default '',
  travelers integer not null default 1,
  budget_minor bigint not null default 0,
  currency text not null default 'INR',
  group_preference text not null default 'both',
  custom_message text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trip_id)
);

create index if not exists ix_community_trip_invites_owner_id
  on public.community_trip_invites (owner_id);
create index if not exists ix_community_trip_invites_created_at
  on public.community_trip_invites (created_at desc);

alter table public.community_trip_invites enable row level security;

-- Public read of published invites; writes happen through the service role.
drop policy if exists "community_trip_invites_public_read" on public.community_trip_invites;
create policy "community_trip_invites_public_read"
  on public.community_trip_invites for select
  using (true);