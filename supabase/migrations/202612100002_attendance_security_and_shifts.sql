-- Attendance v2: explicit login/logout, office hours, GPS geofence and rotating QR tokens.
alter table public.staff_attendance
  add column if not exists late_minutes integer not null default 0,
  add column if not exists early_logout_minutes integer not null default 0,
  add column if not exists login_status text not null default 'on_time',
  add column if not exists logout_status text not null default 'pending',
  add column if not exists login_latitude double precision,
  add column if not exists login_longitude double precision,
  add column if not exists logout_latitude double precision,
  add column if not exists logout_longitude double precision;

create table if not exists public.staff_attendance_settings (
  id boolean primary key default true check (id = true),
  office_latitude double precision,
  office_longitude double precision,
  radius_meters integer not null default 50 check (radius_meters between 20 and 500),
  opening_time text not null default '10:00',
  closing_time text not null default '17:30',
  qr_validity_seconds integer not null default 60 check (qr_validity_seconds between 30 and 300),
  updated_at timestamptz not null default now()
);

insert into public.staff_attendance_settings (id)
values (true)
on conflict (id) do nothing;

create table if not exists public.staff_attendance_qr_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  created_by text not null
);
create index if not exists staff_attendance_qr_tokens_expiry_idx
  on public.staff_attendance_qr_tokens (expires_at);

alter table public.staff_attendance_settings enable row level security;
alter table public.staff_attendance_qr_tokens enable row level security;
revoke all on public.staff_attendance_settings from anon, authenticated;
revoke all on public.staff_attendance_qr_tokens from anon, authenticated;
grant all on public.staff_attendance_settings to service_role;
grant all on public.staff_attendance_qr_tokens to service_role;
