-- TV poster scheduling: start date, TV/homepage placement, pin.
-- Run once in Supabase SQL Editor after Irfan's OK (Jan 1 push set).
alter table public.tv_advertisements
  add column if not exists starts_at timestamptz,
  add column if not exists show_on text not null default 'tv'
    check (show_on in ('tv', 'homepage', 'both')),
  add column if not exists pinned boolean not null default false;
create index if not exists tv_advertisements_schedule_idx
  on public.tv_advertisements(display_id, status, starts_at, expires_at);
