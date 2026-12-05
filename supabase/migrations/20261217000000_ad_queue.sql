-- Simple ads queue: at most 6 live ads per kind (product/store/banner). Extra paid ads wait
-- in order, and the next starts automatically the moment a live ad's time ends. Payment is
-- taken when the ad enters the queue; while it waits the merchant can cancel for a full refund.
-- Approved by Karam.
-- Rollback: restore request_ad_with_balance and admin_confirm_ad_payment from
-- 20261214000000_ad_balance.sql, drop the four queue functions below, unschedule the
-- 'ad-queue-promote' cron job, and restore the two check constraints (first delete any
-- 'cancelled' campaigns and 'refund' ledger rows, which the restored checks reject).

-- 1) 'cancelled' campaign status (merchant withdrew a waiting ad).
alter table public.ad_campaigns drop constraint if exists ad_campaigns_status_check;
alter table public.ad_campaigns add constraint ad_campaigns_status_check
  check (status in ('pending', 'active', 'paused', 'rejected', 'ended', 'cancelled'));

-- 2) 'refund' ledger kind (full refund of a cancelled waiting ad).
alter table public.ad_credit_transactions drop constraint if exists ad_credit_transactions_kind_check;
alter table public.ad_credit_transactions add constraint ad_credit_transactions_kind_check
  check (kind in ('manual_credit', 'adjustment', 'online_topup', 'ad_spend', 'refund'));

-- 3) The queue worker: ends ads whose time is over, then fills free slots per kind, oldest paid first.
create or replace function public.promote_ad_queue()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  krow record;
  cid uuid;
begin
  -- One promoter at a time (the cron job plus the payment functions).
  if not pg_try_advisory_xact_lock(hashtext('ad_queue_promote')) then
    return;
  end if;
  perform set_config('souqna.ad_internal', (select k from public.ad_internal_key limit 1), true);
  -- Time ran out: end live ads (a paused ad keeps its original end time, so it ends too).
  update public.ad_campaigns
  set status = 'ended', updated_at = now()
  where status in ('active', 'paused') and ends_at is not null and ends_at <= now();
  -- Fill free slots per kind with the oldest paid waiting ads.
  for krow in
    select distinct kind from public.ad_campaigns where status = 'pending' and payment_status = 'paid'
  loop
    while (select count(*) from public.ad_campaigns
           where kind = krow.kind and status in ('active', 'paused')
             and ends_at is not null and ends_at > now()) < 6
    loop
      cid := null;
      select a.id into cid from public.ad_campaigns a
      where a.kind = krow.kind and a.status = 'pending' and a.payment_status = 'paid'
      order by a.paid_at asc, a.created_at asc, a.id asc
      limit 1
      for update of a skip locked;
      exit when cid is null;
      update public.ad_campaigns
      set status = 'active',
          starts_at = now(),
          ends_at = now() + make_interval(days => coalesce(public.ad_duration_days(kind, period), 7))
      where id = cid;
    end loop;
  end loop;
end;
$$;
revoke all on function public.promote_ad_queue() from public, anon, authenticated;

-- 4) Merchant: request an ad and pay for it from the balance. Paid at once; the ad starts now
-- when a slot is free, otherwise it waits in the queue (position returned).
create or replace function public.request_ad_with_balance(
  p_store uuid, p_title text, p_kind text, p_period text, p_product uuid default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ad_campaigns%rowtype;
  bal numeric;
  ahead integer;
begin
  if auth.uid() is null or not public.is_store_member(p_store) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- One buyer of this store's balance at a time.
  perform 1 from public.stores where id = p_store for update;
  select coalesce(sum(amount), 0) into bal from public.ad_credit_transactions where store_id = p_store;
  -- The insert trigger sets the real price and the checks (kind, period, product, one open ad).
  insert into public.ad_campaigns (store_id, product_id, title, kind, period)
  values (p_store, case when p_kind = 'product' then p_product else null end, left(coalesce(p_title, ''), 120), p_kind, p_period)
  returning * into c;
  if bal < c.price then
    raise exception 'insufficient_balance' using errcode = 'P0001';
  end if;
  perform set_config('souqna.ad_internal', (select k from public.ad_internal_key limit 1), true);
  update public.ad_campaigns
  set payment_status = 'paid', paid_at = now(), payment_note = 'من رصيد الإعلانات'
  where id = c.id;
  perform set_config('souqna.ad_internal', '', true);
  insert into public.ad_credit_transactions (store_id, amount, kind, note, campaign_id, recorded_by)
  values (p_store, -c.price, 'ad_spend', left('إعلان: ' || c.title, 200), c.id, auth.uid());
  perform public.promote_ad_queue();
  select * into c from public.ad_campaigns where id = c.id;
  if c.status = 'pending' then
    select count(*) into ahead from public.ad_campaigns a
    where a.kind = c.kind and a.status = 'pending' and a.payment_status = 'paid'
      and (a.paid_at, a.created_at, a.id) < (c.paid_at, c.created_at, c.id);
    return json_build_object('ok', true, 'campaign_id', c.id, 'price', c.price, 'balance', bal - c.price, 'queued', true, 'ahead', ahead);
  end if;
  return json_build_object('ok', true, 'campaign_id', c.id, 'price', c.price, 'balance', bal - c.price, 'queued', false, 'ahead', 0);
end;
$$;
revoke all on function public.request_ad_with_balance(uuid, text, text, text, uuid) from public, anon;
grant execute on function public.request_ad_with_balance(uuid, text, text, text, uuid) to authenticated;

-- 5) Admin: the WhatsApp payment arrived. Records it; the ad starts now when a slot is free,
-- otherwise it waits in the queue.
create or replace function public.admin_confirm_ad_payment(p_id uuid, p_note text default '')
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ad_campaigns%rowtype;
begin
  if not coalesce(public.is_platform_admin(), false) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  select * into c from public.ad_campaigns where id = p_id for update;
  if not found then
    return json_build_object('ok', false, 'error', 'not_found');
  end if;
  if c.status <> 'pending' then
    return json_build_object('ok', false, 'error', 'not_pending');
  end if;
  update public.ad_campaigns
  set payment_status = 'paid', paid_at = now(), payment_note = left(coalesce(p_note, ''), 300)
  where id = p_id;
  perform public.promote_ad_queue();
  return json_build_object('ok', true, 'queued', (select status from public.ad_campaigns where id = p_id) = 'pending');
end;
$$;
revoke all on function public.admin_confirm_ad_payment(uuid, text) from public, anon;
grant execute on function public.admin_confirm_ad_payment(uuid, text) to authenticated;

-- 6) Slot counts per kind (any signed-in user; aggregate numbers only).
create or replace function public.ad_slots_info(p_kind text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  occ integer;
  qd integer;
begin
  if p_kind not in ('product', 'store', 'banner') then
    return json_build_object('ok', false, 'error', 'kind_invalid');
  end if;
  select count(*) into occ from public.ad_campaigns
  where kind = p_kind and status in ('active', 'paused') and ends_at is not null and ends_at > now();
  select count(*) into qd from public.ad_campaigns
  where kind = p_kind and status = 'pending' and payment_status = 'paid';
  return json_build_object('ok', true, 'cap', 6, 'occupied', occ, 'queued', qd);
end;
$$;
revoke all on function public.ad_slots_info(text) from public, anon;
grant execute on function public.ad_slots_info(text) to authenticated;

-- 7) One campaign's queue position (store members and admins).
create or replace function public.ad_queue_info(p_id uuid)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.ad_campaigns%rowtype;
  ahead integer;
begin
  if auth.uid() is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into c from public.ad_campaigns where id = p_id;
  if not found then
    return json_build_object('ok', false, 'error', 'not_found');
  end if;
  if not (public.is_store_member(c.store_id) or coalesce(public.is_platform_admin(), false)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if c.status = 'pending' and c.payment_status = 'paid' then
    select count(*) into ahead from public.ad_campaigns a
    where a.kind = c.kind and a.status = 'pending' and a.payment_status = 'paid'
      and (a.paid_at, a.created_at, a.id) < (c.paid_at, c.created_at, c.id);
    return json_build_object('ok', true, 'status', c.status, 'queued', true, 'ahead', ahead, 'position', ahead + 1);
  end if;
  return json_build_object('ok', true, 'status', c.status, 'queued', false, 'ahead', 0, 'position', 0);
end;
$$;
revoke all on function public.ad_queue_info(uuid) from public, anon;
grant execute on function public.ad_queue_info(uuid) to authenticated;

-- 8) Merchant (or admin): cancel a waiting ad. Balance-paid ads get a full refund to the balance;
-- WhatsApp-paid ads have no ledger row, so their refund stays manual. A started ad cannot cancel.
create or replace function public.cancel_queued_ad(p_id uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.ad_campaigns%rowtype;
  refund numeric := 0;
begin
  if auth.uid() is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into c from public.ad_campaigns where id = p_id for update;
  if not found then
    return json_build_object('ok', false, 'error', 'not_found');
  end if;
  if not (public.is_store_member(c.store_id) or coalesce(public.is_platform_admin(), false)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if c.status <> 'pending' then
    return json_build_object('ok', false, 'error', 'not_queued');
  end if;
  if c.payment_status = 'paid' then
    select -t.amount into refund from public.ad_credit_transactions t
    where t.campaign_id = p_id and t.kind = 'ad_spend'
    limit 1;
    if coalesce(refund, 0) > 0
       and not exists (select 1 from public.ad_credit_transactions t where t.campaign_id = p_id and t.kind = 'refund') then
      insert into public.ad_credit_transactions (store_id, amount, kind, note, campaign_id, recorded_by)
      values (c.store_id, refund, 'refund', left('استرجاع إعلان ملغى: ' || c.title, 200), p_id, auth.uid());
    else
      refund := 0;
    end if;
  end if;
  perform set_config('souqna.ad_internal', (select k from public.ad_internal_key limit 1), true);
  update public.ad_campaigns set status = 'cancelled' where id = p_id;
  perform set_config('souqna.ad_internal', '', true);
  return json_build_object('ok', true, 'refunded', coalesce(refund, 0));
end;
$$;
revoke all on function public.cancel_queued_ad(uuid) from public, anon;
grant execute on function public.cancel_queued_ad(uuid) to authenticated;

-- 9) Promote every minute, so a waiting ad starts the moment a live ad's time ends.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'ad-queue-promote') then
    perform cron.unschedule('ad-queue-promote');
  end if;
  perform cron.schedule('ad-queue-promote', '* * * * *', 'select public.promote_ad_queue();');
end
$$;
