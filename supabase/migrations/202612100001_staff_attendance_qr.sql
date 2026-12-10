-- Shared, server-managed attendance records for the office QR workflow.
-- Access is restricted to server routes using the Supabase service-role key.
create table if not exists public.staff_attendance (
  id uuid primary key default gen_random_uuid(),
  staff_key text not null,
  staff_name text not null,
  staff_role text not null default 'staff',
  attendance_date date not null,
  login_at timestamptz not null default now(),
  logout_at timestamptz,
  source text not null default 'qr',
  created_at timestamptz not null default now(),
  constraint staff_attendance_staff_day_unique unique (staff_key, attendance_date)
);

create index if not exists staff_attendance_date_idx
  on public.staff_attendance (attendance_date desc);
create index if not exists staff_attendance_staff_idx
  on public.staff_attendance (staff_key, attendance_date desc);

alter table public.staff_attendance enable row level security;
revoke all on public.staff_attendance from anon, authenticated;
grant all on public.staff_attendance to service_role;
