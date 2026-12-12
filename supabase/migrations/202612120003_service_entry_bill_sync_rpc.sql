-- Preview-only first-slice relational bill sync. Apply to Development Supabase only.
create or replace function public.sync_service_entry_bill(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bill jsonb := p_payload->'bill';
  v_customer jsonb := p_payload->'customer';
  v_bill_id text := nullif(trim(v_bill->>'legacy_id'), '');
  v_customer_id uuid;
  v_db_bill_id uuid;
  v_performance jsonb := p_payload->'performance';
  v_item jsonb;
  v_entry jsonb;
begin
  if v_bill_id is null then raise exception 'bill.legacy_id is required'; end if;
  if jsonb_typeof(p_payload->'items') <> 'array' or jsonb_array_length(p_payload->'items') > 100 then
    raise exception 'items must be an array with at most 100 entries';
  end if;
  if jsonb_typeof(p_payload->'service_entries') <> 'array' or jsonb_array_length(p_payload->'service_entries') > 100 then
    raise exception 'service_entries must be an array with at most 100 entries';
  end if;

  if v_customer is not null and nullif(trim(v_customer->>'name'), '') is not null then
    insert into customers (legacy_id,name,mobile,email,address,remarks,total_paid,gpay_paid,cash_paid,balance,legacy_payload,updated_at)
    values (
      nullif(v_customer->>'legacy_id',''), trim(v_customer->>'name'),
      nullif(v_customer->>'mobile',''), nullif(v_customer->>'email',''),
      nullif(v_customer->>'address',''), nullif(v_customer->>'remarks',''),
      coalesce(nullif(v_customer->>'total_paid','')::numeric,0),
      coalesce(nullif(v_customer->>'gpay_paid','')::numeric,0),
      coalesce(nullif(v_customer->>'cash_paid','')::numeric,0),
      coalesce(nullif(v_customer->>'balance','')::numeric,0),
      coalesce(v_customer->'legacy_payload','{}'::jsonb), now()
    )
    on conflict (legacy_id) do update set
      name=excluded.name, mobile=excluded.mobile, email=excluded.email,
      address=excluded.address, remarks=excluded.remarks,
      total_paid=excluded.total_paid, gpay_paid=excluded.gpay_paid,
      cash_paid=excluded.cash_paid, balance=excluded.balance,
      legacy_payload=excluded.legacy_payload, updated_at=now()
    returning id into v_customer_id;
  end if;

  insert into bills (legacy_id,bill_number,customer_id,customer_name,customer_mobile,staff_name,business_date,billed_at,total_amount,received_amount,cash_received,gpay_amount,pending_amount,status,source_key,legacy_payload,updated_at)
  values (
    v_bill_id, v_bill_id, v_customer_id,
    coalesce(nullif(v_bill->>'customer_name',''),'Walk-in'),
    nullif(v_bill->>'customer_mobile',''), nullif(v_bill->>'staff_name',''),
    nullif(v_bill->>'business_date','')::date,
    nullif(v_bill->>'billed_at','')::timestamptz,
    coalesce(nullif(v_bill->>'total_amount','')::numeric,0),
    coalesce(nullif(v_bill->>'received_amount','')::numeric,0),
    coalesce(nullif(v_bill->>'cash_received','')::numeric,0),
    coalesce(nullif(v_bill->>'gpay_amount','')::numeric,0),
    coalesce(nullif(v_bill->>'pending_amount','')::numeric,0),
    coalesce(nullif(v_bill->>'status',''),'completed'),
    'service-entry', coalesce(v_bill->'legacy_payload','{}'::jsonb), now()
  )
  on conflict (legacy_id) do update set
    customer_id=excluded.customer_id, customer_name=excluded.customer_name,
    customer_mobile=excluded.customer_mobile, staff_name=excluded.staff_name,
    business_date=excluded.business_date, billed_at=excluded.billed_at,
    total_amount=excluded.total_amount, received_amount=excluded.received_amount,
    cash_received=excluded.cash_received, gpay_amount=excluded.gpay_amount,
    pending_amount=excluded.pending_amount, status=excluded.status,
    legacy_payload=excluded.legacy_payload, updated_at=now()
  returning id into v_db_bill_id;

  delete from bill_items where bill_id=v_db_bill_id;
  delete from bill_payments where bill_id=v_db_bill_id;
  delete from service_entries where bill_id=v_db_bill_id;

  for v_item in select value from jsonb_array_elements(p_payload->'items') loop
    insert into bill_items (legacy_id,bill_id,service_name,quantity,service_charge,department_charge,wallet_name,wallet_charge,line_total,status,legacy_payload)
    values (
      nullif(v_item->>'legacy_id',''), v_db_bill_id,
      coalesce(nullif(v_item->>'service_name',''),'Service'),
      greatest(coalesce(nullif(v_item->>'quantity','')::numeric,1),0.001),
      coalesce(nullif(v_item->>'service_charge','')::numeric,0),
      coalesce(nullif(v_item->>'department_charge','')::numeric,0),
      nullif(v_item->>'wallet_name',''),
      coalesce(nullif(v_item->>'wallet_charge','')::numeric,0),
      coalesce(nullif(v_item->>'line_total','')::numeric,0),
      nullif(v_item->>'status',''), coalesce(v_item->'legacy_payload','{}'::jsonb)
    );
  end loop;

  if coalesce(nullif(v_bill->>'cash_received','')::numeric,0) > 0 then
    insert into bill_payments (legacy_id,bill_id,payment_method,amount,paid_at,staff_name,legacy_payload)
    values (v_bill_id||':cash',v_db_bill_id,'cash',(v_bill->>'cash_received')::numeric,
      coalesce(nullif(v_bill->>'billed_at','')::timestamptz,now()),nullif(v_bill->>'staff_name',''),jsonb_build_object('source','service-entry'));
  end if;
  if coalesce(nullif(v_bill->>'gpay_amount','')::numeric,0) > 0 then
    insert into bill_payments (legacy_id,bill_id,payment_method,amount,paid_at,staff_name,legacy_payload)
    values (v_bill_id||':upi',v_db_bill_id,'upi',(v_bill->>'gpay_amount')::numeric,
      coalesce(nullif(v_bill->>'billed_at','')::timestamptz,now()),nullif(v_bill->>'staff_name',''),jsonb_build_object('source','service-entry'));
  end if;

  for v_entry in select value from jsonb_array_elements(p_payload->'service_entries') loop
    insert into service_entries (legacy_id,bill_id,customer_id,entry_date,occurred_at,customer_name,customer_mobile,service_name,staff_name,quantity,amount,status,legacy_payload,updated_at)
    values (
      coalesce(nullif(v_entry->>'legacy_id',''),v_bill_id||':entry:'||coalesce(v_entry->>'ordinal','0')),
      v_db_bill_id,v_customer_id,
      nullif(v_entry->>'entry_date','')::date,
      nullif(v_entry->>'occurred_at','')::timestamptz,
      coalesce(nullif(v_entry->>'customer_name',''),'Walk-in'),
      nullif(v_entry->>'customer_mobile',''),nullif(v_entry->>'service_name',''),
      nullif(v_entry->>'staff_name',''),
      coalesce(nullif(v_entry->>'quantity','')::numeric,1),
      coalesce(nullif(v_entry->>'amount','')::numeric,0),
      nullif(v_entry->>'status',''),coalesce(v_entry->'legacy_payload','{}'::jsonb),now()
    );
  end loop;

  if v_performance is not null then
    insert into staff_performance (legacy_id,bill_legacy_id,performance_date,occurred_at,staff_name,customer_name,phone,total_services,department_fee,service_charge,total_amount,cash_amount,gpay_upi_amount,opening_balance,commission,login_time,logout_time,legacy_payload)
    values (
      coalesce(nullif(v_performance->>'legacy_id',''),'PERF-'||v_bill_id),v_bill_id,
      nullif(v_performance->>'performance_date','')::date,
      nullif(v_performance->>'occurred_at','')::timestamptz,
      coalesce(nullif(v_performance->>'staff_name',''),'Unknown'),
      nullif(v_performance->>'customer_name',''),nullif(v_performance->>'phone',''),
      coalesce(nullif(v_performance->>'total_services','')::numeric,0),
      coalesce(nullif(v_performance->>'department_fee','')::numeric,0),
      coalesce(nullif(v_performance->>'service_charge','')::numeric,0),
      coalesce(nullif(v_performance->>'total_amount','')::numeric,0),
      coalesce(nullif(v_performance->>'cash_amount','')::numeric,0),
      coalesce(nullif(v_performance->>'gpay_upi_amount','')::numeric,0),
      coalesce(nullif(v_performance->>'opening_balance','')::numeric,0),
      coalesce(nullif(v_performance->>'commission','')::numeric,0),
      nullif(v_performance->>'login_time',''),nullif(v_performance->>'logout_time',''),
      coalesce(v_performance->'legacy_payload','{}'::jsonb)
    )
    on conflict (legacy_id) do update set
      bill_legacy_id=excluded.bill_legacy_id,performance_date=excluded.performance_date,
      occurred_at=excluded.occurred_at,staff_name=excluded.staff_name,
      customer_name=excluded.customer_name,phone=excluded.phone,
      total_services=excluded.total_services,department_fee=excluded.department_fee,
      service_charge=excluded.service_charge,total_amount=excluded.total_amount,
      cash_amount=excluded.cash_amount,gpay_upi_amount=excluded.gpay_upi_amount,
      opening_balance=excluded.opening_balance,commission=excluded.commission,
      login_time=excluded.login_time,logout_time=excluded.logout_time,
      legacy_payload=excluded.legacy_payload;
  end if;

  return jsonb_build_object('ok',true,'bill_id',v_bill_id,'relational_bill_id',v_db_bill_id);
end;
$$;

revoke all on function public.sync_service_entry_bill(jsonb) from public, anon, authenticated;
grant execute on function public.sync_service_entry_bill(jsonb) to service_role;
