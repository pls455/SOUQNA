-- Merchant ad balance (ILS). The merchant tops up once over WhatsApp, the admin records the
-- top-up, and each ad request is paid from the balance automatically. Approved by Karam.
-- Reuses public.ad_credit_transactions (empty in prod when this was written) as the ledger.
-- Rollback: drop the three functions below, drop column campaign_id, drop table ad_internal_key, restore the old kind check and
-- the "Admins record ad credit" insert policy, restore ad_campaigns_guard_update from 20261213000000.

-- Ad durations (days) per ad type, editable by the admin next to the prices.
alter table public.platform_settings
  add column if not exists ad_days_product_day integer not null default 1,
  add column if not exists ad_days_product_week integer not null default 7,
  add column if not exists ad_days_store_week integer not null default 7,
  add column if not exists ad_days_banner_week integer not null default 7;
alter table public.platform_settings drop constraint if exists platform_settings_ad_days_check;
alter table public.platform_settings add constraint platform_settings_ad_days_check check (
  ad_days_product_day between 1 and 365 and ad_days_product_week between 1 and 365
  and ad_days_store_week between 1 and 365 and ad_days_banner_week between 1 and 365
);
create or replace function public.ad_duration_days(p_kind text, p_period text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_kind = 'product' and p_period = 'day' then ad_days_product_day
    when p_kind = 'product' then ad_days_product_week
    when p_kind = 'store' then ad_days_store_week
    else ad_days_banner_week
  end from public.platform_settings limit 1;
$$;

alter table public.ad_credit_transactions drop constraint if exists ad_credit_transactions_kind_check;
alter table public.ad_credit_transactions
  add constraint ad_credit_transactions_kind_check
  check (kind in ('manual_credit', 'adjustment', 'online_topup', 'ad_spend'));
alter table public.ad_credit_transactions
  add column if not exists campaign_id uuid references public.ad_campaigns(id) on delete set null;
-- One charge per campaign, ever.
create unique index if not exists idx_ad_credit_one_spend
  on public.ad_credit_transactions (campaign_id) where kind = 'ad_spend';

-- Nobody writes the ledger directly any more: only the functions below (so every change is logged).
drop policy if exists "Admins record ad credit" on public.ad_credit_transactions;
revoke insert, update, delete on public.ad_credit_transactions from anon, authenticated;

-- Secret that only the balance function knows (clients cannot read this table), so nobody can
-- fake the "paid from balance" flag below from the outside.
create table if not exists public.ad_internal_key (k text primary key);
alter table public.ad_internal_key enable row level security;
revoke all on public.ad_internal_key from public, anon, authenticated;
insert into public.ad_internal_key (k) select md5(gen_random_uuid()::text || gen_random_uuid()::text)
where not exists (select 1 from public.ad_internal_key);

-- Update guard: also lets the balance function go live (flag lives only inside that transaction).
create or replace function public.ad_campaigns_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status = 'active' and new.status = 'ended' and old.ends_at is not null and old.ends_at <= now() then
    new.updated_at := now();
    return new;
  end if;
  if public.is_platform_admin() or coalesce(current_setting('souqna.ad_internal', true), '') = (select k from public.ad_internal_key limit 1) then
    if new.status = 'active' and new.payment_status <> 'paid' then
      raise exception 'ad_unpaid' using errcode = 'P0001';
    end if;
    if new.status = 'active' and (new.starts_at is null or new.ends_at is null) then
      new.starts_at := coalesce(new.starts_at, now());
      new.ends_at := coalesce(new.ends_at, new.starts_at + make_interval(days => coalesce(public.ad_duration_days(new.kind, new.period), 7)));
    end if;
    new.updated_at := now();
    return new;
  end if;
  if new.store_id is distinct from old.store_id
     or new.product_id is distinct from old.product_id then
    raise exception 'Campaign store and product cannot change';
  end if;
  if (old.status = 'active' and new.status = 'paused')
     or (old.status = 'paused' and new.status = 'active') then
    null;
  elsif old.status = 'pending' and new.status = 'pending' then
    null;
  else
    raise exception 'Status change not allowed for merchants';
  end if;
  new.kind := old.kind;
  new.period := old.period;
  new.price := old.price;
  new.payment_status := old.payment_status;
  new.paid_at := old.paid_at;
  new.payment_note := old.payment_note;
  new.starts_at := old.starts_at;
  new.ends_at := old.ends_at;
  new.admin_note := old.admin_note;
  new.updated_at := now();
  return new;
end;
$$;

-- Balance of one store (members and admins only).
create or replace function public.get_store_ad_balance(p_store uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.is_store_member(p_store) or coalesce(public.is_platform_admin(), false)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return coalesce((select sum(amount) from public.ad_credit_transactions where store_id = p_store), 0);
end;
$$;
revoke all on function public.get_store_ad_balance(uuid) from public, anon;
grant execute on function public.get_store_ad_balance(uuid) to authenticated;

-- Admin: add (or take back) balance after the WhatsApp payment. Always logged with who did it.
create or replace function public.admin_add_ad_credit(p_store uuid, p_amount numeric, p_note text default '')
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  bal numeric;
begin
  if not coalesce(public.is_platform_admin(), false) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 100000 then
    return json_build_object('ok', false, 'error', 'amount_invalid');
  end if;
  if not exists (select 1 from public.stores where id = p_store) then
    return json_build_object('ok', false, 'error', 'store_not_found');
  end if;
  perform 1 from public.stores where id = p_store for update;
  select coalesce(sum(amount), 0) into bal from public.ad_credit_transactions where store_id = p_store;
  if bal + p_amount < 0 then
    return json_build_object('ok', false, 'error', 'would_be_negative', 'balance', bal);
  end if;
  insert into public.ad_credit_transactions (store_id, amount, kind, note, recorded_by)
  values (p_store, p_amount, case when p_amount > 0 then 'manual_credit' else 'adjustment' end,
          left(coalesce(nullif(trim(p_note), ''), case when p_amount > 0 then 'شحن رصيد' else 'تعديل' end), 200), auth.uid());
  return json_build_object('ok', true, 'balance', bal + p_amount);
end;
$$;
revoke all on function public.admin_add_ad_credit(uuid, numeric, text) from public, anon;
grant execute on function public.admin_add_ad_credit(uuid, numeric, text) to authenticated;

-- Merchant: request an ad and pay for it from the balance, in one step.
-- Not enough balance => error 'insufficient_balance' and nothing is saved (use the WhatsApp flow instead).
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
  set payment_status = 'paid', paid_at = now(), payment_note = 'من رصيد الإعلانات',
      status = 'active', starts_at = now(),
      ends_at = now() + make_interval(days => coalesce(public.ad_duration_days(c.kind, c.period), 7))
  where id = c.id;
  perform set_config('souqna.ad_internal', '', true);
  insert into public.ad_credit_transactions (store_id, amount, kind, note, campaign_id, recorded_by)
  values (p_store, -c.price, 'ad_spend', left('إعلان: ' || c.title, 200), c.id, auth.uid());
  return json_build_object('ok', true, 'campaign_id', c.id, 'price', c.price, 'balance', bal - c.price);
end;
$$;
revoke all on function public.request_ad_with_balance(uuid, text, text, text, uuid) from public, anon;
grant execute on function public.request_ad_with_balance(uuid, text, text, text, uuid) to authenticated;

-- Admin: the WhatsApp payment arrived. Records it and starts the ad (duration from settings).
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
  set payment_status = 'paid', paid_at = now(), payment_note = left(coalesce(p_note, ''), 300),
      status = 'active', starts_at = now(),
      ends_at = now() + make_interval(days => coalesce(public.ad_duration_days(c.kind, c.period), 7))
  where id = p_id;
  return json_build_object('ok', true);
end;
$$;
revoke all on function public.admin_confirm_ad_payment(uuid, text) from public, anon;
grant execute on function public.admin_confirm_ad_payment(uuid, text) to authenticated;
