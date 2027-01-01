-- Travel Desk (2027-01-01, Irfan approved the demo).
-- Bus (KSRTC + private) / Train / Flight ticket booking REQUESTS:
-- customer asks on the public page, staff quote on WhatsApp, take
-- payment, book on the agent portals, send the ticket.
-- Settings (mode on/off, service charges) live in
-- akshaya_shared_records (storage_key 'travel-desk') — no table
-- needed for them.
-- RLS is enabled with NO policies: only the server (service role,
-- via /api/travel-desk) can read or write. Customer names and
-- mobile numbers are never readable with the public/anon key.
-- Run once in Supabase before the feature goes live; until then the
-- pages show an honest not-started state and nothing crashes.

create sequence if not exists public.travel_desk_ref_seq;

create table if not exists public.travel_desk_requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  mode text not null check (mode in ('bus', 'train', 'flight')),
  customer_name text not null,
  mobile text not null,
  from_place text not null,
  to_place text not null,
  travel_date date not null,
  return_date date,
  passengers integer not null default 1 check (passengers between 1 and 20),
  options jsonb not null default '{}'::jsonb,
  note text not null default '',
  status text not null default 'new'
    check (status in ('new', 'checking', 'quote', 'paid', 'booked', 'sent', 'cancelled')),
  fare numeric(12, 2) not null default 0 check (fare >= 0),
  service_charge numeric(12, 2) not null default 0 check (service_charge >= 0),
  -- Commission the portal (CSC Safar etc.) pays the centre,
  -- entered by staff (often after booking). Centre income only;
  -- never added to the customer total.
  portal_commission numeric(12, 2) not null default 0
    check (portal_commission >= 0 and portal_commission <= 100000),
  payment_mode text not null default 'cash' check (payment_mode in ('cash', 'gpay')),
  pnr text not null default '',
  -- Service Entry bill created on Booked (deterministic
  -- 'TRAVEL-<reference>' so repeated clicks never double-enter).
  bill_id text not null default '',
  -- CSC/IRCTC agent rule: customer request + ID proof copy kept
  -- 6 months (penalty otherwise). Staff tick at booking; ID images
  -- are never collected through the public form.
  id_proof_kept boolean not null default false,
  display_bill_number text not null default '',
  handled_by text not null default '',
  paid_at timestamptz,
  booked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.travel_desk_requests enable row level security;

create index if not exists travel_desk_requests_status_idx
  on public.travel_desk_requests (status, created_at desc);
create index if not exists travel_desk_requests_mobile_idx
  on public.travel_desk_requests (mobile, created_at desc);
create index if not exists travel_desk_requests_booked_idx
  on public.travel_desk_requests (booked_at);

-- Customer reference TD-YYYY-####, allocated atomically so two
-- customers submitting together never get the same number.
create or replace function public.travel_desk_next_reference()
returns text
language sql
as $$
  select 'TD-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY')
         || '-' || lpad(nextval('public.travel_desk_ref_seq')::text, 4, '0');
$$;

-- Only the service role (server API) may execute it.
revoke all on function public.travel_desk_next_reference() from public, anon, authenticated;
