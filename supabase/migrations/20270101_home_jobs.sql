-- Job notifications (ജോബ് തിരയാം) auto-update: Instinct updates ONLY this
-- list via POST /api/jobs/update with the same notices-only token.
-- Run this ONCE in the Supabase SQL Editor before the first jobs update.
--
-- RLS on with NO public policy and all client grants revoked: the row
-- contains staff-only source / category code / official link inside the
-- jsonb, so anon/authenticated must not read the table directly. All
-- reads/writes go through our server API routes with the service role;
-- the public GET /api/jobs strips staff fields before responding.
-- `previous` keeps the prior list for one-step rollback.

create table if not exists public.home_jobs (
  id integer primary key check (id = 1),
  jobs jsonb not null default '[]'::jsonb,
  previous jsonb,
  updated_at timestamptz not null default now()
);
alter table public.home_jobs enable row level security;

drop policy if exists "home_jobs_public_select" on public.home_jobs;
revoke all on public.home_jobs from anon, authenticated;

comment on table public.home_jobs is
  'Job notifications list (single row, includes staff-only source/category code/link). No client access; server API only. Previous list kept for rollback.';
