-- Subscription expiry: one calendar-month rule, early renewal extends the
-- current end date, grace period (platform setting), daily expiry + reminders.
-- Products are never deleted: over-limit products are paused and restored.
-- Dates use Palestine local time (Asia/Hebron), not UTC or the browser clock.

create or replace function public.local_today()
returns date language sql stable as $$
  select (now() at time zone 'Asia/Hebron')::date
$$;

-- One rule for every flow: same day next month, clamped to month end
-- (Jan 31 -> Feb 28/29). Postgres interval math already clamps.
create or replace function public.add_plan_month(d date)
returns date language sql immutable as $$
  select (d + interval '1 month')::date
$$;

create or replace function public.add_plan_months(d date, n int)
returns date language sql immutable as $$
  select (d + make_interval(months => n))::date
$$;

-- Yearly billing: price = 12 x monthly x (100 - discount) / 100.
alter table public.platform_settings
  add column if not exists yearly_discount_percent int not null default 17
  check (yearly_discount_percent between 0 and 90);
alter table public.payments
  add column if not exists billing_period text not null default 'monthly'
  check (billing_period in ('monthly', 'yearly'));

-- Reminder log so each reminder is sent once per store and period.
create table if not exists public.subscription_reminders (
  store_id uuid not null references public.stores(id) on delete cascade,
  plan_end_date date not null,
  days_before int not null,
  sent_at timestamptz not null default now(),
  primary key (store_id, plan_end_date, days_before)
);
alter table public.subscription_reminders enable row level security;
-- no policies: only SECURITY DEFINER functions touch it.


-- Grace period (days after plan_end_date before dropping to free). Editable by admins.
alter table public.platform_settings
  add column if not exists subscription_grace_days int not null default 3
  check (subscription_grace_days between 0 and 60);

-- Products hidden because the store's plan limit shrank. Never deleted.
alter table public.products
  add column if not exists paused_by_plan boolean not null default false;

drop policy if exists "Public read active products" on public.products;
create policy "Public read active products" on public.products
  for select using (
    archived = false
    and paused_by_plan = false
    and exists (select 1 from public.stores s where s.id = store_id and s.status = 'approved')
  );

-- Pause (oldest products stay) or restore products to match the store's
-- current plan limit. Idempotent: safe to call after any plan change.
create or replace function public.apply_plan_limits(p_store_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  lim int;
  paused int;
  restored int;
begin
  select coalesce(pl.max_products, 15) into lim
  from public.stores s left join public.subscription_plans pl on pl.id = s.plan
  where s.id = p_store_id;
  if lim is null then
    return jsonb_build_object('paused', 0, 'restored', 0);
  end if;

  with ranked as (
    select id, row_number() over (order by created_at asc, id) rn
    from public.products where store_id = p_store_id and archived = false
  ), upd as (
    update public.products p set paused_by_plan = (r.rn > lim)
    from ranked r
    where p.id = r.id and p.paused_by_plan is distinct from (r.rn > lim)
    returning p.paused_by_plan
  )
  select count(*) filter (where paused_by_plan), count(*) filter (where not paused_by_plan)
  into paused, restored from upd;
  return jsonb_build_object('paused', coalesce(paused, 0), 'restored', coalesce(restored, 0));
end;
$$;
revoke all on function public.apply_plan_limits(uuid) from public, anon, authenticated;

-- Server-side guard: merchants (API users) cannot change paused_by_plan
-- themselves. New or un-archived products are re-checked against the plan
-- limit, so the limit also holds when a client skips its own check.
create or replace function public.guard_product_plan_pause()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.paused_by_plan := false;
    else
      new.paused_by_plan := old.paused_by_plan;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists products_guard_plan_pause on public.products;
create trigger products_guard_plan_pause
  before insert or update on public.products
  for each row execute function public.guard_product_plan_pause();

create or replace function public.products_enforce_plan_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.apply_plan_limits(new.store_id);
  return null;
end;
$$;
drop trigger if exists products_enforce_plan_limit on public.products;
create trigger products_enforce_plan_limit
  after insert or update of archived on public.products
  for each row execute function public.products_enforce_plan_limit();

-- Plan changes. Columns: billing period of the running subscription, a
-- scheduled lower plan (takes effect at renewal), and the kind of each payment.
alter table public.stores
  add column if not exists billing_period text not null default 'monthly'
  check (billing_period in ('monthly', 'yearly'));
alter table public.stores
  add column if not exists next_plan text
  check (next_plan in ('free', 'pro', 'business', 'ultra'));
alter table public.payments
  add column if not exists payment_kind text not null default 'new'
  check (payment_kind in ('new', 'renewal', 'upgrade'));

-- Merchants (API users) must never write subscription columns themselves:
-- only the SECURITY DEFINER functions and platform admins do.
create or replace function public.guard_store_subscription_columns()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and not coalesce(public.is_platform_admin(), false) then
    if tg_op = 'INSERT' then
      new.plan := 'free';
      new.billing_period := 'monthly';
      new.next_plan := null;
    else
      new.plan := old.plan;
      new.plan_start_date := old.plan_start_date;
      new.plan_end_date := old.plan_end_date;
      new.billing_period := old.billing_period;
      new.next_plan := old.next_plan;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists stores_guard_subscription_columns on public.stores;
create trigger stores_guard_subscription_columns
  before insert or update on public.stores
  for each row execute function public.guard_store_subscription_columns();

-- Price of a plan for a billing period (yearly = 12 x monthly x (100 - discount) / 100).
create or replace function public.plan_price(p_plan text, p_period text)
returns numeric
language sql
stable
set search_path = public
as $$
  select case when p_period = 'yearly'
    then round(pl.monthly_price * 12 * (100 - coalesce((select yearly_discount_percent from public.platform_settings where id = 1), 17)) / 100.0, 2)
    else pl.monthly_price end
  from public.subscription_plans pl where pl.id = p_plan
$$;

-- What a plan change costs right now. Readable by the store's members and admins.
--   new       free or expired store: full price from today
--   renewal   same plan, still active: full price, extends from the end date
--   upgrade   higher plan, still active: price difference for the remaining
--             days of the running period; end date unchanged
--   downgrade lower plan (or free), still active: no payment, takes effect at renewal
create or replace function public.plan_change_quote(p_store_id uuid, p_plan text, p_period text default 'monthly')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s public.stores%rowtype;
  today date := public.local_today();
  active boolean;
  cur numeric;
  nxt numeric;
  period text;
  total int;
  remaining int;
  amount numeric;
  kind text;
begin
  if not (coalesce(public.is_platform_admin(), false) or coalesce(public.is_store_member(p_store_id), false)) then
    raise exception 'forbidden';
  end if;
  if p_period not in ('monthly', 'yearly') then
    raise exception 'invalid_period';
  end if;
  select * into s from public.stores where id = p_store_id;
  if not found then
    raise exception 'store_not_found';
  end if;
  select monthly_price into nxt from public.subscription_plans where id = p_plan;
  if nxt is null then
    raise exception 'invalid_plan';
  end if;
  select coalesce(monthly_price, 0) into cur from public.subscription_plans where id = s.plan;
  active := s.plan <> 'free' and s.plan_end_date >= today;
  period := p_period;
  if not active then
    kind := 'new';
    amount := public.plan_price(p_plan, period);
  elsif nxt = cur and p_plan = s.plan then
    kind := 'renewal';
    amount := public.plan_price(p_plan, period);
  elsif nxt > cur then
    kind := 'upgrade';
    period := s.billing_period;
    total := greatest(s.plan_end_date - s.plan_start_date, 1);
    remaining := least(greatest(s.plan_end_date - today, 1), total);
    amount := greatest(round((public.plan_price(p_plan, period) - public.plan_price(s.plan, period)) * remaining / total, 2), 0.01);
  else
    kind := 'downgrade';
    amount := 0;
  end if;
  return jsonb_build_object(
    'kind', kind, 'amount', amount, 'period', period,
    'current_plan', s.plan, 'current_end_date', s.plan_end_date,
    'remaining_days', remaining, 'total_days', total
  );
end;
$$;
revoke all on function public.plan_change_quote(uuid, text, text) from public, anon;
grant execute on function public.plan_change_quote(uuid, text, text) to authenticated;

-- Activate a paid plan. p_kind comes from the payment row:
--   upgrade: plan changes now, dates and billing period stay (price difference was paid)
--   otherwise: new/renewal. Early renewal adds the period to the current end
--   date; an expired or free store starts from today. A lower plan cannot be
--   activated while the current one is running (it is scheduled instead).
drop function if exists public.activate_store_plan(uuid, text);
drop function if exists public.activate_store_plan(uuid, text, text);
create or replace function public.activate_store_plan(p_store_id uuid, p_plan text, p_period text default 'monthly', p_kind text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.stores%rowtype;
  today date := public.local_today();
  active boolean;
  cur numeric;
  nxt numeric;
  months int := case when p_period = 'yearly' then 12 else 1 end;
  new_start date;
  new_end date;
begin
  select * into s from public.stores where id = p_store_id for update;
  if not found then
    raise exception 'store_not_found';
  end if;
  select coalesce(monthly_price, 0) into cur from public.subscription_plans where id = s.plan;
  select monthly_price into nxt from public.subscription_plans where id = p_plan;
  if nxt is null then
    raise exception 'invalid_plan';
  end if;
  active := s.plan <> 'free' and s.plan_end_date >= today;

  if p_kind = 'upgrade' then
    if not active or nxt <= cur then
      raise exception 'upgrade_not_applicable';
    end if;
    update public.stores
    set plan = p_plan, next_plan = null
    where id = p_store_id;
    perform public.apply_plan_limits(p_store_id);
    return jsonb_build_object('plan_start_date', s.plan_start_date, 'plan_end_date', s.plan_end_date);
  end if;

  if active and nxt < cur then
    raise exception 'downgrade_at_period_end';
  end if;
  new_start := case when active then s.plan_start_date else today end;
  new_end := public.add_plan_months(case when active then s.plan_end_date else today end, months);
  update public.stores
  set plan = p_plan, plan_start_date = new_start, plan_end_date = new_end,
      billing_period = case when p_period = 'yearly' then 'yearly' else 'monthly' end,
      next_plan = null
  where id = p_store_id;
  perform public.apply_plan_limits(p_store_id);
  return jsonb_build_object('plan_start_date', new_start, 'plan_end_date', new_end);
end;
$$;
revoke all on function public.activate_store_plan(uuid, text, text, text) from public, anon, authenticated;

drop function if exists public.admin_activate_store_plan(uuid, text);
drop function if exists public.admin_activate_store_plan(uuid, text, text);
create or replace function public.admin_activate_store_plan(p_store_id uuid, p_plan text, p_period text default 'monthly', p_kind text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden';
  end if;
  if p_plan not in ('pro', 'business', 'ultra') then
    raise exception 'invalid_plan';
  end if;
  if p_period not in ('monthly', 'yearly') then
    raise exception 'invalid_period';
  end if;
  if p_kind is not null and p_kind not in ('new', 'renewal', 'upgrade') then
    raise exception 'invalid_kind';
  end if;
  return public.activate_store_plan(p_store_id, p_plan, p_period, p_kind);
end;
$$;
revoke all on function public.admin_activate_store_plan(uuid, text, text, text) from public, anon;
grant execute on function public.admin_activate_store_plan(uuid, text, text, text) to authenticated;

-- Downgrade (or leaving for free) while a paid plan runs: no refund, the
-- current plan stays until the end date; renewal then uses the chosen plan.
-- p_plan = null cancels a scheduled change.
create or replace function public.schedule_plan_change(p_store_id uuid, p_plan text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.stores%rowtype;
  cur numeric;
  nxt numeric;
begin
  if not (coalesce(public.is_platform_admin(), false) or coalesce(public.is_store_member(p_store_id), false)) then
    raise exception 'forbidden';
  end if;
  select * into s from public.stores where id = p_store_id for update;
  if not found then
    raise exception 'store_not_found';
  end if;
  if p_plan is null then
    update public.stores set next_plan = null where id = p_store_id;
    return jsonb_build_object('next_plan', null);
  end if;
  if s.plan = 'free' or s.plan_end_date < public.local_today() then
    raise exception 'no_active_subscription';
  end if;
  select coalesce(monthly_price, 0) into cur from public.subscription_plans where id = s.plan;
  select monthly_price into nxt from public.subscription_plans where id = p_plan;
  if nxt is null then
    raise exception 'invalid_plan';
  end if;
  if nxt >= cur then
    raise exception 'not_a_downgrade';
  end if;
  update public.stores set next_plan = p_plan where id = p_store_id;
  return jsonb_build_object('next_plan', p_plan, 'effective_date', s.plan_end_date);
end;
$$;
revoke all on function public.schedule_plan_change(uuid, text) from public, anon;
grant execute on function public.schedule_plan_change(uuid, text) to authenticated;

create or replace function public.process_subscription_expiry()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
  today date := public.local_today();
  grace int := coalesce((select subscription_grace_days from public.platform_settings where id = 1), 3);
  d int;
  reminded int := 0;
  graced int := 0;
  expired int := 0;
  elapsed numeric;
  res jsonb;
begin
  -- 1) Reminders at 3 and 1 days before the end date (paid plans only).
  for s in
    select id, name, owner_id, plan, plan_end_date
    from public.stores
    where plan <> 'free' and status = 'approved' and owner_id is not null
      and (plan_end_date - today) in (3, 1)
  loop
    d := s.plan_end_date - today;
    insert into public.subscription_reminders (store_id, plan_end_date, days_before)
    values (s.id, s.plan_end_date, d)
    on conflict do nothing;
    if found then
      perform public.create_notification(
        s.owner_id,
        'subscription_expiring',
        case when d = 1 then 'اشتراكك ينتهي غداً' else 'اشتراكك ينتهي بعد 3 أيام' end,
        'ينتهي اشتراك متجر "' || s.name || '" بتاريخ ' || to_char(s.plan_end_date, 'YYYY-MM-DD')
          || '. جدّد الآن حتى لا يعود المتجر إلى الباقة المجانية.',
        jsonb_build_object('store_id', s.id, 'plan_end_date', s.plan_end_date, 'days_before', d)
      );
      reminded := reminded + 1;
    end if;
  end loop;

  -- 2) First day after the end date: tell the owner the grace period started.
  if grace > 0 then
    for s in
      select id, name, owner_id, plan_end_date
      from public.stores
      where plan <> 'free' and status = 'approved' and owner_id is not null
        and (today - plan_end_date) = 1 and coalesce(next_plan, '') <> 'free'
    loop
      insert into public.subscription_reminders (store_id, plan_end_date, days_before)
      values (s.id, s.plan_end_date, -1)
      on conflict do nothing;
      if found then
        perform public.create_notification(
          s.owner_id,
          'subscription_grace',
          'انتهى اشتراكك، لديك مهلة ' || grace || ' أيام',
          'انتهت مدة اشتراك متجر "' || s.name || '". جدّد خلال ' || grace
            || ' أيام وإلا يعود المتجر إلى الباقة المجانية وتُخفى المنتجات الزائدة عن حدها (لا تُحذف).',
          jsonb_build_object('store_id', s.id, 'grace_days', grace)
        );
        graced := graced + 1;
      end if;
    end loop;
  end if;

  -- 3) After the grace period: downgrade to free, pause over-limit products.
  for s in
    select * from public.stores
    where plan <> 'free'
      and plan_end_date + (case when next_plan = 'free' then 0 else grace end) < today
    for update
  loop
    if s.featured then
      elapsed := case when s.featured_since is not null
        then extract(epoch from (now() - s.featured_since)) / 3600.0 else 0 end;
      update public.stores
      set featured = false, featured_since = null,
          featured_hours_used = coalesce(
            case when featured_usage_month = to_char(now() at time zone 'utc', 'YYYY-MM')
                 then featured_hours_used else 0 end, 0) + elapsed,
          featured_usage_month = to_char(now() at time zone 'utc', 'YYYY-MM')
      where id = s.id;
    end if;
    update public.stores
    set plan = 'free', plan_start_date = today, plan_end_date = public.add_plan_month(today),
        billing_period = 'monthly', next_plan = null
    where id = s.id;
    res := public.apply_plan_limits(s.id);
    expired := expired + 1;
    if s.owner_id is not null then
      perform public.create_notification(
        s.owner_id,
        'subscription_expired',
        'عاد متجرك إلى الباقة المجانية',
        'انتهت المهلة وعاد متجر "' || s.name || '" إلى الباقة المجانية.'
          || case when (res->>'paused')::int > 0
               then ' أُخفي ' || (res->>'paused') || ' منتج زائد عن الحد، وتعود فوراً عند التجديد.'
               else '' end,
        jsonb_build_object('store_id', s.id, 'previous_plan', s.plan, 'paused_products', (res->>'paused')::int)
      );
    end if;
  end loop;

  return jsonb_build_object('reminded', reminded, 'graced', graced, 'expired', expired, 'date', today, 'grace_days', grace);
end;
$$;
revoke all on function public.process_subscription_expiry() from public, anon, authenticated;

-- Payunit activation: shared renewal rule + local date.
CREATE OR REPLACE FUNCTION public.payunit_activate_invoice_paid(p_secret text, p_event_id text, p_payment_id uuid, p_reference text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  expected text;
  pay public.payments%rowtype;
  plan text;
  inserted boolean;
begin
  select secret into expected from public.integration_secrets where id = 'payunit_activation';
  if expected is null or p_secret is null or p_secret <> expected then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized');
  end if;

  insert into public.webhook_events (event_id, provider, event_type, payload)
  values (p_event_id, 'payunit', 'invoice.paid', jsonb_build_object('payment_id', p_payment_id, 'reference', p_reference))
  on conflict (event_id) do nothing;
  get diagnostics inserted = row_count;
  if not inserted then
    return jsonb_build_object('ok', true, 'deduped', true);
  end if;

  select * into pay from public.payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'payment_not_found');
  end if;
  if pay.status = 'paid' then
    return jsonb_build_object('ok', true, 'already_paid', true);
  end if;

  update public.payments
  set status = 'paid', paid_at = now(), activated_at = now()
  where id = p_payment_id;

  plan := pay.plan_id;
  if plan is not null and plan in ('pro', 'business', 'ultra') then
    perform public.activate_store_plan(pay.store_id, plan, coalesce(pay.billing_period, 'monthly'), pay.payment_kind);
  end if;

  if pay.invite_code_id is not null then
    perform public.redeem_invite_code(pay.invite_code_id, pay.store_id, coalesce(plan, 'pro'));
  end if;

  return jsonb_build_object('ok', true, 'activated', true, 'plan', plan);
end;
$function$

;

-- Daily run at 22:05 UTC (00:05-01:05 Palestine time). Skipped quietly where
-- pg_cron cannot be enabled; call public.process_subscription_expiry() from
-- another scheduler in that case.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('subscription-expiry') where exists (select 1 from cron.job where jobname = 'subscription-expiry');
  perform cron.schedule('subscription-expiry', '5 22 * * *', 'select public.process_subscription_expiry()');
exception when others then
  raise notice 'pg_cron not scheduled: %', sqlerrm;
end $$;
