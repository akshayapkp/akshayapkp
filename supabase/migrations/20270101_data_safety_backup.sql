-- Data Safety / Backup (2027-01-01, Irfan directed).
-- Backup history log + real database-size function for the admin
-- Data Safety page. Weekly backups go to Google Drive; this table
-- only records when/what/where — never the backup contents.
-- RLS enabled with NO policies: only the server (service role,
-- via /api/data-safety) can read or write.

create table if not exists public.data_backup_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  filename text not null,
  size_bytes bigint,
  table_count integer,
  row_count integer,
  destination text not null default 'Google Drive',
  status text not null check (status in ('success', 'failed', 'download-only')),
  checksum text,
  trigger text not null default 'manual',
  db_size_bytes bigint,
  created_by text,
  message text
);

alter table public.data_backup_log enable row level security;

create index if not exists data_backup_log_created_idx
  on public.data_backup_log (created_at desc);

-- Real database size in bytes for the usage meter (500 MB free
-- limit). Server-only execution.
create or replace function public.data_safety_db_size()
returns bigint
language sql
stable
as $$
  select pg_database_size(current_database());
$$;

revoke all on function public.data_safety_db_size() from public, anon, authenticated;
