-- Visual Form Builder customer links (2026-12-30).
-- Run this ONCE in the Supabase SQL Editor before generating a Customer
-- Form Link for a builder-created (visual) form. Until it is applied,
-- the four built-in Customer Forms keep working exactly as before and
-- only custom-form link generation returns a clear setup message.
--
-- The link row snapshots the whole visual form (background page images +
-- field positions) in `template`, so the customer fills exactly what
-- staff designed and the submission prints at the same positions even
-- if the template is edited or deleted afterwards. Access stays
-- server-only (service role via /api/customer-forms); RLS unchanged.

alter table public.customer_form_links
  add column if not exists custom_form_id text,
  add column if not exists template jsonb;

alter table public.customer_form_links
  drop constraint if exists customer_form_links_form_type_check;
alter table public.customer_form_links
  add constraint customer_form_links_form_type_check
  check (form_type in ('income-affidavit','police-clearance','ration-card-reduction','non-creamy-layer','custom-form'));

alter table public.customer_form_submissions
  drop constraint if exists customer_form_submissions_form_type_check;
alter table public.customer_form_submissions
  add constraint customer_form_submissions_form_type_check
  check (form_type in ('income-affidavit','police-clearance','ration-card-reduction','non-creamy-layer','custom-form'));

comment on column public.customer_form_links.template is
  'Visual Form Builder snapshot (background pages + field positions) for custom-form links. Server API only.';
