create table if not exists public.google_drive_backup_connection (
  id boolean primary key default true check (id = true),
  google_email text not null,
  refresh_token_encrypted text not null,
  last_backup_at timestamptz,
  last_backup_file_id text,
  updated_at timestamptz not null default now()
);
alter table public.google_drive_backup_connection enable row level security;
revoke all on public.google_drive_backup_connection from anon, authenticated;
grant all on public.google_drive_backup_connection to service_role;
