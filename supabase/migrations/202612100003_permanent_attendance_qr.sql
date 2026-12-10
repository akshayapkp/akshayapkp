-- Permanent office QR: one stable printable code, while server-side GPS validation
-- remains mandatory for every login/logout action.
alter table public.staff_attendance_settings
  add column if not exists permanent_qr_token text,
  add column if not exists permanent_qr_token_hash text;

-- Tighten the existing single-office geofence from the previous 50m default.
update public.staff_attendance_settings
set radius_meters = 30,
    updated_at = now()
where id = true and radius_meters > 30;

-- Keep a single configured office location; no multi-location table is introduced.
