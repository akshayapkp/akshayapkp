-- ഇന്നത്തെ വാർത്തകൾ hybrid news: Instinct updates ONLY this list via
-- POST /api/news/update with the same notices-only token; RSS backup cache
-- and staff-hidden ids live in the same single row.
-- Run this ONCE in the Supabase SQL Editor before the first news update.
-- RLS on with NO public policy and client grants revoked: all reads/writes
-- go through server API routes with the service role.

create table if not exists public.home_news (
  id integer primary key check (id = 1),
  items jsonb not null default '[]'::jsonb,
  previous jsonb,
  hidden_ids jsonb not null default '[]'::jsonb,
  rss_cache jsonb,
  updated_at timestamptz
);
alter table public.home_news enable row level security;

drop policy if exists "home_news_public_select" on public.home_news;
revoke all on public.home_news from anon, authenticated;

comment on table public.home_news is
  'Hybrid news list (single row): Instinct items, previous list for rollback, staff-hidden ids, RSS backup cache. No client access; server API only.';
