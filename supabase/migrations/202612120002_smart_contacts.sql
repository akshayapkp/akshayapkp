-- Smart Contacts directory for Akshaya PKP
-- No sample phone numbers are inserted: records must be sourced and verified by an administrator.
create table if not exists public.smart_contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_ml text,
  category text not null,
  district text not null,
  taluk text,
  local_body text,
  address text,
  phone_numbers text[] not null default '{}',
  whatsapp text,
  keywords text[] not null default '{}',
  source_url text,
  location_url text,
  verified boolean not null default false,
  active boolean not null default true,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint smart_contacts_district_check check (district in (
    'Thiruvananthapuram','Kollam','Pathanamthitta','Alappuzha','Kottayam','Idukki',
    'Ernakulam','Thrissur','Palakkad','Malappuram','Kozhikode','Wayanad','Kannur','Kasaragod'
  ))
);
create index if not exists smart_contacts_district_taluk_idx on public.smart_contacts (district, taluk);
create index if not exists smart_contacts_category_idx on public.smart_contacts (category);
create index if not exists smart_contacts_active_idx on public.smart_contacts (active);
alter table public.smart_contacts enable row level security;
drop policy if exists "Public can read active smart contacts" on public.smart_contacts;
create policy "Public can read active smart contacts" on public.smart_contacts
  for select to anon, authenticated using (active = true);
-- Writes intentionally have no public/anon policy. Admin CRUD must be routed through a
-- server-side authorization layer; the site's current browser localStorage login is not
-- a secure identity boundary and must not be used to authorize database writes.

-- Safe for databases where the table was created before the location field was added.
alter table public.smart_contacts add column if not exists location_url text;
