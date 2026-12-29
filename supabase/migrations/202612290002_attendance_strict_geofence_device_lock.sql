-- Strict centre-only geofence (centre is ~300 sq ft) + device staff lock.
-- Run once in Supabase SQL Editor after approval, before/with the Jan 1 push.
-- Idempotent.

-- Device-change admin PIN (hash only; set from Attendance QR admin page).
alter table public.staff_attendance_settings
  add column if not exists device_change_pin_hash text;

-- Tighten radius: default 25 m, allowed 10-100 m (was 20-500).
update public.staff_attendance_settings
set radius_meters = 25
where id = true and radius_meters > 25;

alter table public.staff_attendance_settings
  alter column radius_meters set default 25;

do $$
begin
  alter table public.staff_attendance_settings
    drop constraint if exists staff_attendance_settings_radius_meters_check;
  alter table public.staff_attendance_settings
    add constraint staff_attendance_settings_radius_meters_check
    check (radius_meters between 10 and 100);
exception when others then
  raise notice 'radius constraint update skipped: %', sqlerrm;
end $$;
