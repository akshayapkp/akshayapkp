-- Settings → Connections (2026-12-30): admin-managed external
-- connections (Gemini / OpenAI API keys, text-AI provider choice,
-- legacy Drive allowed email). Run ONCE in the Supabase SQL Editor
-- on Jan 1 push day, with Irfan. Until it runs, the site keeps using
-- the server (env) keys exactly as before and Connections shows a
-- setup-needed state for saving new keys.
--
-- secret_ciphertext holds ONLY AES-256-GCM ciphertext (encrypted in
-- our server code under a server-only secret) — never a plain key.
-- RLS on with NO policies and all client grants revoked: anon and
-- authenticated must not read these tables at all. Every read/write
-- goes through our admin-only server API with the service role, and
-- the API only ever returns a masked last-4 hint.

create table if not exists public.site_connections (
  id text primary key,
  secret_ciphertext text,
  masked_hint text,
  config jsonb not null default '{}'::jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.site_connections enable row level security;
revoke all on public.site_connections from anon, authenticated;

create table if not exists public.site_connection_audit (
  id bigint generated always as identity primary key,
  connection_id text not null,
  action text not null,
  actor text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.site_connection_audit enable row level security;
revoke all on public.site_connection_audit from anon, authenticated;

comment on table public.site_connections is
  'Admin-managed connection secrets (ciphertext only) + config. No client access; admin server API only, masked hints only.';
comment on table public.site_connection_audit is
  'Who changed which connection and when. Never contains key values.';
