create index if not exists bill_items_service_id_idx on public.bill_items (service_id);
create index if not exists bills_customer_id_idx on public.bills (customer_id);
create index if not exists expenses_wallet_id_idx on public.expenses (wallet_id);
create index if not exists service_entries_customer_id_idx on public.service_entries (customer_id);
create index if not exists service_entries_service_id_idx on public.service_entries (service_id);