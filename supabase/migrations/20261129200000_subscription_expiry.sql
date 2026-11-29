-- Subscription expiry: one calendar-month rule, daily expiry + reminders.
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

create or replace function public.process_subscription_expiry()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
  today date := public.local_today();
  d int;
  reminded int := 0;
  expired int := 0;
  plan_label text;
  elapsed numeric;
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

  -- 2) Expiry: the end date is the last paid day; downgrade the day after.
  for s in
    select * from public.stores
    where plan <> 'free' and plan_end_date < today
    for update
  loop
    -- stop an active featured period, keeping the hours it consumed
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
    set plan = 'free', plan_start_date = today, plan_end_date = public.add_plan_month(today)
    where id = s.id;
    expired := expired + 1;
    if s.owner_id is not null then
      perform public.create_notification(
        s.owner_id,
        'subscription_expired',
        'انتهى اشتراكك',
        'انتهى اشتراك متجر "' || s.name || '" وعاد إلى الباقة المجانية. يمكنك التجديد في أي وقت من صفحة الاشتراكات.',
        jsonb_build_object('store_id', s.id, 'previous_plan', s.plan)
      );
    end if;
  end loop;

  return jsonb_build_object('reminded', reminded, 'expired', expired, 'date', today);
end;
$$;

revoke all on function public.process_subscription_expiry() from public, anon, authenticated;

-- Payunit activation: same rule + local date.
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
    update public.stores
    set plan = plan,
        plan_start_date = public.local_today(),
        plan_end_date = public.add_plan_month(public.local_today())
    where id = pay.store_id;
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
