-- Customer Forms one-time links + submissions (AkshayaHub model).
-- Run this ONCE in the Supabase SQL Editor before the Jan 1 deploy goes live.
-- Access is server-only (service role via /api/customer-forms); RLS is on and
-- no anon/authenticated policies are created, so the public customer page can
-- never read staff data and tokens are only ever checked server-side.
-- Only the SHA-256 hash of each one-time token is stored, never the token.

create table if not exists public.customer_form_links (
  id uuid primary key,
  token_hash text not null unique,
  form_type text not null check (form_type in ('income-affidavit','police-clearance','ration-card-reduction','non-creamy-layer')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by text not null default ''
);
alter table public.customer_form_links enable row level security;
create index if not exists customer_form_links_expires_idx
  on public.customer_form_links (expires_at);

create table if not exists public.customer_form_submissions (
  id uuid primary key,
  reference text not null unique,
  form_type text not null check (form_type in ('income-affidavit','police-clearance','ration-card-reduction','non-creamy-layer')),
  data jsonb not null default '{}'::jsonb,
  customer_name text not null default '',
  mobile text not null default '',
  status text not null default 'new' check (status in ('new','downloaded','printed')),
  created_at timestamptz not null default now()
);
alter table public.customer_form_submissions enable row level security;
create index if not exists customer_form_submissions_created_idx
  on public.customer_form_submissions (created_at desc);

comment on table public.customer_form_links is
  'One-time Customer Forms fill links (token stored as SHA-256 hash, 24h expiry, single use). Server API only.';
comment on table public.customer_form_submissions is
  'Customer Forms submissions from one-time links; staff inbox downloads the generated Malayalam PDF. Server API only.';
