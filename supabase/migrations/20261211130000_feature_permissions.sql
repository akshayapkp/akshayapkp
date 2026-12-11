create table if not exists public.feature_permissions (
  id bigint primary key check (id = 1),
  permissions jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.feature_permissions enable row level security;

-- Browser clients must not access this table directly. The admin-only
-- Next.js API validates the signed HttpOnly session before using service_role.
revoke all on table public.feature_permissions from anon, authenticated;
grant select, insert, update, delete on table public.feature_permissions to service_role;
