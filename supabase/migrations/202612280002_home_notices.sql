-- Home notices auto-update (Instinct updates ONLY this list via
-- POST /api/notices/update with a notices-only token).
-- Run this ONCE in the Supabase SQL Editor before enabling the token.
-- IMPORTANT: do NOT also run Instinct's separate 1-Notices-SQL.txt —
-- it creates a different home_notices schema that conflicts with this.
--
-- RLS on with NO public policy and all client grants revoked: the row
-- contains staff-only links inside the jsonb, so anon/authenticated
-- must not be able to read the table directly. All reads/writes go
-- through our server API routes with the service role; the public
-- GET /api/notices strips links before responding.
-- `previous` keeps the prior list for one-step rollback.

create table if not exists public.home_notices (
  id integer primary key check (id = 1),
  notices jsonb not null default '[]'::jsonb,
  previous jsonb,
  updated_at timestamptz not null default now()
);
alter table public.home_notices enable row level security;

drop policy if exists "home_notices_public_select" on public.home_notices;
revoke all on public.home_notices from anon, authenticated;

comment on table public.home_notices is
  'Homepage notices list (single row, includes staff-only links). No client access; server API only. Previous list kept for rollback.';
