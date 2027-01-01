-- SMS Notifications (2027-01-01): sent-SMS log for the staff SMS
-- page (work-ready alerts, bulk announcements, credit reminders).
-- NOT for daily bills — Irfan's decision, cost control.
--
-- Run ONCE in the Supabase SQL Editor with Irfan, before real SMS
-- use. The Fast2SMS API key + SMS settings themselves live in the
-- existing site_connections table (rows sms_fast2sms /
-- sms_settings, key encrypted server-side) — no new table needed
-- for those, and the master switch ships OFF.
--
-- RLS on with NO policies and client grants revoked, same as
-- site_connections: every read/write goes through our staff
-- server API with the service role. Recipient numbers are NOT
-- stored here — only counts, cost estimate and a message preview.

create table if not exists public.sms_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  staff_name text not null default '',
  sms_type text not null default 'custom',
  recipients_count integer not null default 0,
  parts_per_message integer not null default 0,
  total_parts integer not null default 0,
  estimated_cost numeric(10,2) not null default 0,
  status text not null default 'queued'
    check (status in ('queued', 'sent', 'failed', 'mock')),
  provider_id text,
  message_preview text not null default ''
);

create index if not exists sms_log_created_at_idx
  on public.sms_log (created_at desc);
create index if not exists sms_log_status_created_idx
  on public.sms_log (status, created_at desc);

alter table public.sms_log enable row level security;
revoke all on public.sms_log from anon, authenticated;

comment on table public.sms_log is
  'SMS Notifications sent log (counts/cost/status only, no recipient numbers). Staff server API only.';
