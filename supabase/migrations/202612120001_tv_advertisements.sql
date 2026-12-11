-- Akshaya PKP TV Advertisement Manager
-- Isolated tables and a dedicated public display RPC. Admin writes are server-side only.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.tv_displays (
  id uuid primary key default gen_random_uuid(),
  display_name text not null default 'Akshaya PKP TV',
  token_hash text not null unique,
  is_active boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tv_display_settings (
  display_id uuid primary key references public.tv_displays(id) on delete cascade,
  settings jsonb not null default '{"transition":"fade","default_duration_seconds":10,"refresh_seconds":45,"fit_mode":"blur-contain","grace_period_days":3}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.tv_advertisements (
  id uuid primary key default gen_random_uuid(),
  display_id uuid not null references public.tv_displays(id) on delete cascade,
  title text not null,
  subtitle text not null default '',
  original_path text not null,
  display_path text not null,
  public_url text not null,
  duration_seconds integer not null default 10 check (duration_seconds between 3 and 600),
  sort_order integer not null default 0,
  status text not null default 'active' check (status in ('active','paused','expired','hidden','archived','pending_delete','deleted')),
  validity_type text not null default 'unlimited' check (validity_type in ('unlimited','days','date')),
  expires_at timestamptz,
  expiry_action text not null default 'delete' check (expiry_action in ('delete','hide','archive')),
  grace_period_days integer not null default 3 check (grace_period_days between 0 and 30),
  deletion_status text not null default 'not_scheduled' check (deletion_status in ('not_scheduled','pending','deleted','restored')),
  delete_after timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tv_ad_expiry_consistency check (
    (validity_type = 'unlimited' and expires_at is null)
    or (validity_type in ('days','date') and expires_at is not null)
  )
);

create index if not exists tv_advertisements_playlist_idx
  on public.tv_advertisements(display_id, status, sort_order, created_at);
create index if not exists tv_advertisements_expiry_idx
  on public.tv_advertisements(status, expires_at, delete_after);

alter table public.tv_displays enable row level security;
alter table public.tv_display_settings enable row level security;
alter table public.tv_advertisements enable row level security;

revoke all on public.tv_displays from anon, authenticated;
revoke all on public.tv_display_settings from anon, authenticated;
revoke all on public.tv_advertisements from anon, authenticated;
grant all on public.tv_displays to service_role;
grant all on public.tv_display_settings to service_role;
grant all on public.tv_advertisements to service_role;

-- TV clients can only retrieve the active playlist using a high-entropy display token.
create schema if not exists private;
grant usage on schema private to service_role;

drop function if exists public.get_tv_playlist(text);
create or replace function private.get_tv_playlist(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_display public.tv_displays%rowtype;
  v_settings jsonb;
  v_ads jsonb;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 200 then
    return jsonb_build_object('active', false, 'advertisements', '[]'::jsonb);
  end if;

  select * into v_display
  from public.tv_displays
  where token_hash = encode(digest(p_token, 'sha256'), 'hex')
    and is_active = true
  limit 1;

  if not found then
    return jsonb_build_object('active', false, 'advertisements', '[]'::jsonb);
  end if;

  update public.tv_displays set last_seen_at = now() where id = v_display.id;

  select settings into v_settings
  from public.tv_display_settings
  where display_id = v_display.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'title', a.title,
    'subtitle', a.subtitle,
    'image_url', a.public_url,
    'duration_seconds', a.duration_seconds,
    'sort_order', a.sort_order
  ) order by a.sort_order, a.created_at), '[]'::jsonb)
  into v_ads
  from public.tv_advertisements a
  where a.display_id = v_display.id
    and a.status = 'active'
    and (a.expires_at is null or a.expires_at > now());

  return jsonb_build_object(
    'active', true,
    'display_name', v_display.display_name,
    'settings', coalesce(v_settings, '{}'::jsonb),
    'advertisements', v_ads
  );
end;
$$;

revoke all on function private.get_tv_playlist(text) from public, anon, authenticated;
grant execute on function private.get_tv_playlist(text) to service_role;

-- Marks expired ads so they disappear from the TV immediately.
-- Actual Storage object deletion is performed by the protected Vercel Cron API
-- after the per-poster grace period; SQL cannot safely delete the Storage files itself.
create or replace function public.mark_expired_tv_ads()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.tv_advertisements
  set
    status = case expiry_action
      when 'hide' then 'hidden'
      when 'archive' then 'archived'
      else 'pending_delete'
    end,
    deletion_status = case when expiry_action = 'delete' then 'pending' else deletion_status end,
    delete_after = case when expiry_action = 'delete'
      then expires_at + make_interval(days => grace_period_days)
      else delete_after end,
    updated_at = now()
  where status = 'active'
    and expires_at is not null
    and expires_at <= now();

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.mark_expired_tv_ads() from public, anon, authenticated;
grant execute on function public.mark_expired_tv_ads() to service_role;

-- Dedicated public-media bucket. Upload and deletion are service-role API only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tv-advertisements', 'tv-advertisements', true, 12582912,
        array['image/jpeg','image/png','image/webp']::text[])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "TV advertisement images are publicly readable" on storage.objects;
create policy "TV advertisement images are publicly readable"
on storage.objects for select to public
using (bucket_id = 'tv-advertisements');
