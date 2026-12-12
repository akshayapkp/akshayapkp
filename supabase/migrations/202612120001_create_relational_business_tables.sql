-- Akshaya PKP relational business database foundation.
-- Phase 1 only: create normalized tables without moving or deleting legacy data.
-- Application cutover and data migration are separate, verified phases.
-- All access is server-side through authenticated routes using service_role.

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  name text not null,
  mobile text,
  email text,
  address text,
  remarks text,
  total_paid numeric(14,2) not null default 0,
  gpay_paid numeric(14,2) not null default 0,
  cash_paid numeric(14,2) not null default 0,
  balance numeric(14,2) not null default 0,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists customers_mobile_idx on public.customers (mobile);
create index if not exists customers_name_lower_idx on public.customers (lower(name));

create table if not exists public.service_catalog (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  name text not null,
  service_charge numeric(14,2) not null default 0,
  department_charge numeric(14,2) not null default 0,
  active boolean not null default true,
  sort_order integer not null default 0,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists service_catalog_name_idx on public.service_catalog (lower(name));

create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  legacy_id text not null unique,
  bill_number text,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text,
  customer_mobile text,
  staff_name text,
  business_date date,
  billed_at timestamptz,
  total_amount numeric(14,2) not null default 0,
  received_amount numeric(14,2) not null default 0,
  cash_received numeric(14,2) not null default 0,
  gpay_amount numeric(14,2) not null default 0,
  pending_amount numeric(14,2) not null default 0,
  status text not null default 'completed',
  source_key text,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bills_business_date_idx on public.bills (business_date desc);
create index if not exists bills_customer_mobile_idx on public.bills (customer_mobile);
create index if not exists bills_status_idx on public.bills (status);

create table if not exists public.bill_items (
  id uuid primary key default gen_random_uuid(),
  legacy_id text,
  bill_id uuid not null references public.bills(id) on delete cascade,
  service_id uuid references public.service_catalog(id) on delete set null,
  service_name text not null,
  quantity numeric(12,3) not null default 1,
  service_charge numeric(14,2) not null default 0,
  department_charge numeric(14,2) not null default 0,
  wallet_name text,
  wallet_charge numeric(14,2) not null default 0,
  line_total numeric(14,2) not null default 0,
  status text,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists bill_items_bill_id_idx on public.bill_items (bill_id);
create unique index if not exists bill_items_legacy_identity_idx on public.bill_items (bill_id, legacy_id) where legacy_id is not null;

create table if not exists public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  legacy_id text,
  bill_id uuid not null references public.bills(id) on delete cascade,
  payment_method text not null,
  amount numeric(14,2) not null default 0,
  paid_at timestamptz not null default now(),
  reference text,
  staff_name text,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists bill_payments_bill_id_idx on public.bill_payments (bill_id);
create index if not exists bill_payments_paid_at_idx on public.bill_payments (paid_at desc);
create unique index if not exists bill_payments_legacy_identity_idx on public.bill_payments (bill_id, legacy_id) where legacy_id is not null;

create table if not exists public.service_entries (
  id uuid primary key default gen_random_uuid(),
  legacy_id text not null unique,
  bill_id uuid references public.bills(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  service_id uuid references public.service_catalog(id) on delete set null,
  entry_date date,
  occurred_at timestamptz,
  customer_name text,
  customer_mobile text,
  service_name text,
  staff_name text,
  quantity numeric(12,3) not null default 1,
  amount numeric(14,2) not null default 0,
  status text,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists service_entries_date_idx on public.service_entries (entry_date desc);
create index if not exists service_entries_customer_mobile_idx on public.service_entries (customer_mobile);
create index if not exists service_entries_bill_id_idx on public.service_entries (bill_id);

create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  legacy_id text not null unique,
  name text not null,
  opening_balance numeric(14,2) not null default 0,
  current_balance numeric(14,2) not null default 0,
  last_updated timestamptz,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists wallets_name_idx on public.wallets (lower(name));

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  legacy_id text not null unique,
  wallet_id uuid references public.wallets(id) on delete set null,
  wallet_legacy_id text,
  wallet_name text,
  transaction_type text not null,
  amount numeric(14,2) not null default 0,
  balance_after numeric(14,2),
  description text,
  occurred_at timestamptz,
  staff_name text,
  bill_legacy_id text,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists wallet_transactions_wallet_idx on public.wallet_transactions (wallet_id, occurred_at desc);
create index if not exists wallet_transactions_date_idx on public.wallet_transactions (occurred_at desc);
create index if not exists wallet_transactions_bill_idx on public.wallet_transactions (bill_legacy_id);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  legacy_id text not null unique,
  expense_date date,
  category text not null,
  description text,
  amount numeric(14,2) not null default 0,
  wallet_id uuid references public.wallets(id) on delete set null,
  wallet_legacy_id text,
  wallet_name text,
  staff_name text,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists expenses_date_idx on public.expenses (expense_date desc);
create index if not exists expenses_category_idx on public.expenses (lower(category));

create table if not exists public.staff_performance (
  id uuid primary key default gen_random_uuid(),
  legacy_id text not null unique,
  bill_legacy_id text,
  performance_date date,
  occurred_at timestamptz,
  staff_name text not null,
  customer_name text,
  phone text,
  total_services numeric(12,3) not null default 0,
  department_fee numeric(14,2) not null default 0,
  service_charge numeric(14,2) not null default 0,
  total_amount numeric(14,2) not null default 0,
  cash_amount numeric(14,2) not null default 0,
  gpay_upi_amount numeric(14,2) not null default 0,
  opening_balance numeric(14,2) not null default 0,
  commission numeric(14,2) not null default 0,
  login_time text,
  logout_time text,
  late_minutes integer not null default 0,
  early_logout_minutes integer not null default 0,
  login_status text,
  logout_status text,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists staff_performance_date_idx on public.staff_performance (performance_date desc);
create index if not exists staff_performance_staff_date_idx on public.staff_performance (lower(staff_name), performance_date desc);

create table if not exists public.pending_bills (
  id uuid primary key default gen_random_uuid(),
  legacy_id text not null unique,
  bill_legacy_id text,
  occurred_at timestamptz,
  staff_name text,
  customer_name text,
  phone text,
  total_amount numeric(14,2) not null default 0,
  status text not null default 'pending',
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pending_bills_date_idx on public.pending_bills (occurred_at desc);

create table if not exists public.salary_history (
  id uuid primary key default gen_random_uuid(),
  legacy_id text not null unique,
  staff_name text not null,
  payment_date date,
  amount numeric(14,2) not null default 0,
  payment_method text,
  notes text,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists salary_history_date_idx on public.salary_history (payment_date desc);

create table if not exists public.business_holidays (
  id uuid primary key default gen_random_uuid(),
  legacy_id text not null unique,
  holiday_date date not null,
  name text not null,
  legacy_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists business_holidays_date_idx on public.business_holidays (holiday_date);

create table if not exists public.business_settings (
  id uuid primary key default gen_random_uuid(),
  setting_key text not null unique,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.data_migration_logs (
  id uuid primary key default gen_random_uuid(),
  migration_key text not null,
  source_key text not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  source_count bigint,
  inserted_count bigint not null default 0,
  updated_count bigint not null default 0,
  skipped_count bigint not null default 0,
  error_count bigint not null default 0,
  status text not null default 'started',
  details jsonb not null default '{}'::jsonb
);
create index if not exists data_migration_logs_key_idx on public.data_migration_logs (migration_key, source_key, started_at desc);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor text,
  action text not null,
  entity_type text not null,
  entity_legacy_id text,
  occurred_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity_type, entity_legacy_id, occurred_at desc);
create index if not exists audit_logs_occurred_at_idx on public.audit_logs (occurred_at desc);

-- All public business tables are server-managed. No browser anon/authenticated
-- access is granted; existing signed application routes remain the trust boundary.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'customers','service_catalog','bills','bill_items','bill_payments',
    'service_entries','wallets','wallet_transactions','expenses',
    'staff_performance','pending_bills','salary_history','business_holidays',
    'business_settings','data_migration_logs','audit_logs'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from anon, authenticated', table_name);
    execute format('grant all on table public.%I to service_role', table_name);
  end loop;
end $$;

comment on table public.customers is 'Normalized customer master. legacy_payload preserves source fields during migration.';
comment on table public.bills is 'Normalized bill headers. Monetary values use numeric(14,2) to avoid floating-point rounding.';
comment on table public.bill_items is 'Normalized bill line items linked to bill headers.';
comment on table public.bill_payments is 'Payment ledger entries linked to bills; original payment breakdown is preserved in legacy_payload.';
comment on table public.wallets is 'Wallet master; current_balance is retained for compatibility and reconciled against transactions during migration.';
comment on table public.wallet_transactions is 'Append-oriented wallet transaction ledger.';
comment on table public.expenses is 'Normalized expense records with optional wallet linkage.';
comment on table public.staff_performance is 'Normalized staff performance summaries; original fields remain in legacy_payload.';
