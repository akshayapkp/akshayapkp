-- Visitors Count (2026-12-31, Irfan approved).
-- One row per visitor per IST day per public page group.
-- visitor_hash is an irreversible daily-rotating hash computed on the
-- server (random cookie id + secret + date). No names, no phone
-- numbers, no raw IP address or user-agent are stored.
-- RLS is enabled with NO policies: only the server (service role,
-- via /api/visitors) can read or write. Public/anon keys get nothing.

create table if not exists public.site_visitors (
  id bigint generated always as identity primary key,
  visitor_hash text not null,
  visit_date date not null,
  page_group text not null,
  device text not null check (device in ('mobile', 'desktop')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (visitor_hash, visit_date, page_group)
);

alter table public.site_visitors enable row level security;

create index if not exists site_visitors_date_idx
  on public.site_visitors (visit_date);
create index if not exists site_visitors_last_seen_idx
  on public.site_visitors (last_seen_at);

-- Aggregate stats in one call. Mirrors aggregateStats() in
-- lib/visitors-core.ts — keep the two in step.
-- The hash rotates daily, so count(distinct visitor_hash) over any
-- period equals the sum of that period's daily unique visitors.
create or replace function public.site_visitors_stats(
  p_today date,
  p_online_since timestamptz
)
returns jsonb
language sql
stable
as $$
  with month_rows as (
    select * from public.site_visitors
    where visit_date >= date_trunc('month', p_today)::date
      and visit_date <= p_today
  )
  select jsonb_build_object(
    'today', (select count(distinct visitor_hash) from public.site_visitors
              where visit_date = p_today),
    'week', (select count(distinct visitor_hash) from public.site_visitors
             where visit_date >= p_today - 6 and visit_date <= p_today),
    'month', (select count(distinct visitor_hash) from month_rows),
    'total', (select count(distinct visitor_hash) from public.site_visitors),
    'online', (select count(distinct visitor_hash) from public.site_visitors
               where last_seen_at >= p_online_since),
    'mobilePercent', coalesce((
      select round(100.0 * count(distinct visitor_hash) filter (where device = 'mobile')
                   / nullif(count(distinct visitor_hash), 0))
      from month_rows), 0),
    'pages', coalesce((
      select jsonb_agg(jsonb_build_object('group', page_group, 'count', c)
                       order by c desc)
      from (
        select page_group, count(distinct visitor_hash) as c
        from month_rows group by page_group
      ) g), '[]'::jsonb)
  );
$$;

-- Only the service role (server API) may execute it.
revoke all on function public.site_visitors_stats(date, timestamptz) from public, anon, authenticated;
