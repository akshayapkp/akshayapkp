-- Drive Storage Pool (2027-01-01): record which connected Drive
-- account each Print Station job file was uploaded to.
-- Code handles the column being absent, so run this before/at
-- production promotion; uploads keep working either way.
alter table public.print_station_jobs
  add column if not exists drive_account_id text;
