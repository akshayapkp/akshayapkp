-- Home notices auto-update (Instinct updates ONLY this list via
-- POST /api/notices/update with a notices-only token).
-- Run this ONCE in the Supabase SQL Editor before enabling the token.
-- RLS on: public may SELECT (notices are public), nobody may
-- insert/update/delete from the client — writes happen server-side
-- with the service role after token + validation checks.
-- `previous` keeps the prior list for one-step rollback.

create table if not exists public.home_notices (
  id integer primary key check (id = 1),
  notices jsonb not null default '[]'::jsonb,
  previous jsonb,
  updated_at timestamptz not null default now()
);
alter table public.home_notices enable row level security;

drop policy if exists "home_notices_public_select" on public.home_notices;
create policy "home_notices_public_select"
  on public.home_notices for select
  to anon, authenticated
  using (true);

comment on table public.home_notices is
  'Homepage notices list (single row). Public read; writes only via /api/notices/update token. Previous list kept for rollback.';
