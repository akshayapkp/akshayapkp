-- Print Station customer document metadata.
alter table if exists public.print_station_jobs
  add column if not exists customer_mobile text,
  add column if not exists drive_file_id text,
  add column if not exists drive_file_url text;
