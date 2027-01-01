-- Website Analyzer (2027-01-01, Irfan approved demo).
-- Daily tool-usage aggregates + grouped sanitized errors.
-- Privacy: feature name, IST date, staff login/role, error
-- kind/message (sanitized server-side) only. No customer names,
-- mobiles, documents, photos or query-string URLs are stored.
-- RLS enabled with NO policies: only the server (service role,
-- via /api/website-analyzer) can read/write.

create table if not exists public.analyzer_tool_usage_daily (
  feature_id text not null,
  feature_name text not null,
  usage_date date not null,
  staff_key text not null,
  staff_role text not null default '',
  open_count integer not null default 0,
  first_used_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  primary key (feature_id, usage_date, staff_key)
);

alter table public.analyzer_tool_usage_daily enable row level security;

create index if not exists analyzer_usage_date_idx
  on public.analyzer_tool_usage_daily (usage_date);

create table if not exists public.analyzer_errors (
  fingerprint text primary key,
  feature_name text not null,
  kind text not null,
  message text not null,
  error_count integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new', 'fixed')),
  fixed_at timestamptz
);

alter table public.analyzer_errors enable row level security;

create index if not exists analyzer_errors_last_seen_idx
  on public.analyzer_errors (last_seen_at desc);

-- Record one tool open, deduped: the same staff opening the same
-- tool again within p_dedupe_seconds only moves last_used_at and
-- does not increase the count. Returns true when counted.
create or replace function public.analyzer_record_usage(
  p_feature_id text,
  p_feature_name text,
  p_date date,
  p_staff_key text,
  p_staff_role text,
  p_dedupe_seconds integer
)
returns boolean
language plpgsql
as $$
declare
  v_last timestamptz;
begin
  select last_used_at into v_last
  from public.analyzer_tool_usage_daily
  where feature_id = p_feature_id
    and usage_date = p_date
    and staff_key = p_staff_key;

  if v_last is not null
     and v_last > now() - make_interval(secs => greatest(p_dedupe_seconds, 0)) then
    update public.analyzer_tool_usage_daily
       set last_used_at = now(), staff_role = p_staff_role
     where feature_id = p_feature_id
       and usage_date = p_date
       and staff_key = p_staff_key;
    return false;
  end if;

  insert into public.analyzer_tool_usage_daily
    (feature_id, feature_name, usage_date, staff_key, staff_role, open_count)
  values
    (p_feature_id, p_feature_name, p_date, p_staff_key, p_staff_role, 1)
  on conflict (feature_id, usage_date, staff_key) do update
    set open_count = public.analyzer_tool_usage_daily.open_count + 1,
        feature_name = excluded.feature_name,
        staff_role = excluded.staff_role,
        last_used_at = now();
  return true;
end;
$$;

-- Record one error occurrence, grouped by fingerprint. A fixed
-- error that happens again flips back to 'new' (new alert).
-- Returns true when this is a new (or recurring-after-fix) error.
create or replace function public.analyzer_record_error(
  p_fingerprint text,
  p_feature_name text,
  p_kind text,
  p_message text
)
returns boolean
language plpgsql
as $$
declare
  v_status text;
begin
  select status into v_status
  from public.analyzer_errors
  where fingerprint = p_fingerprint;

  if v_status is null then
    insert into public.analyzer_errors
      (fingerprint, feature_name, kind, message)
    values
      (p_fingerprint, p_feature_name, p_kind, p_message);
    return true;
  end if;

  update public.analyzer_errors
     set error_count = error_count + 1,
         last_seen_at = now(),
         message = p_message,
         status = 'new',
         fixed_at = null
   where fingerprint = p_fingerprint;
  return v_status = 'fixed';
end;
$$;

revoke all on function public.analyzer_record_usage(text, text, date, text, text, integer)
  from public, anon, authenticated;
revoke all on function public.analyzer_record_error(text, text, text, text)
  from public, anon, authenticated;
