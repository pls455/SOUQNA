-- Phase 9b (Karam's decision, Telegram 55786154): ad credit top-up payable
-- online, with the credit price set by the admin. The PayUnit gateway stays
-- disabled (KARAM_PAY_ENABLED=false) until he approves a live test; this
-- migration only prepares the data paths.

-- 1) Admin-set price per ad credit (ILS). Default 1 = neutral placeholder.
alter table public.platform_settings add column if not exists ad_credit_price numeric(10,2) not null default 1;
alter table public.platform_settings drop constraint if exists platform_settings_ad_credit_price_check;
alter table public.platform_settings add constraint platform_settings_ad_credit_price_check check (ad_credit_price > 0);

-- 2) Payments can carry an ad-credit top-up.
alter table public.payments drop constraint if exists payments_type_check;
alter table public.payments
  add constraint payments_type_check check (type in ('subscription', 'service', 'ad_credit'));
alter table public.payments add column if not exists ad_credits integer;
alter table public.payments drop constraint if exists payments_ad_credits_check;
alter table public.payments add constraint payments_ad_credits_check
  check ((type = 'ad_credit') = (ad_credits is not null) and (ad_credits is null or ad_credits > 0));

-- 3) The ledger records online top-ups, each at most once per payment.
alter table public.ad_credit_transactions drop constraint if exists ad_credit_transactions_kind_check;
alter table public.ad_credit_transactions
  add constraint ad_credit_transactions_kind_check check (kind in ('manual_credit', 'adjustment', 'online_topup'));
alter table public.ad_credit_transactions add column if not exists payment_id uuid references public.payments(id) on delete set null;
create unique index if not exists idx_ad_credit_tx_payment on public.ad_credit_transactions (payment_id)
  where payment_id is not null;

-- 4) Activating an ad_credit payment credits the store's ad balance.
create or replace function public.activate_payment_internal(p_payment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  pay public.payments%rowtype;
  dates jsonb;
begin
  select * into pay from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'payment_not_found';
  end if;
  if pay.status = 'paid' then
    return jsonb_build_object('already_paid', true);
  end if;
  if pay.status not in ('pending', 'processing') then
    raise exception 'payment_not_payable';
  end if;

  if pay.type = 'ad_credit' then
    if pay.ad_credits is null or pay.ad_credits <= 0 then
      raise exception 'ad_credits_missing';
    end if;
    insert into public.ad_credit_transactions (store_id, amount, kind, note, payment_id)
    values (pay.store_id, pay.ad_credits, 'online_topup', 'شحن رصيد أونلاين', pay.id)
    on conflict (payment_id) where payment_id is not null do nothing;
    update public.payments set status = 'paid', paid_at = now(), activated_at = now() where id = p_payment_id;
    return jsonb_build_object('ad_credit_topup', true, 'credits', pay.ad_credits);
  end if;

  if pay.type <> 'subscription' or pay.plan_id is null or pay.plan_id not in ('pro', 'business', 'ultra') then
    update public.payments set status = 'paid', paid_at = now(), activated_at = now() where id = p_payment_id;
    return jsonb_build_object('plan_activated', false);
  end if;

  dates := public.activate_store_plan(pay.store_id, pay.plan_id, coalesce(pay.billing_period, 'monthly'), pay.payment_kind);

  if pay.discount_source = 'invite_code' then
    if pay.invite_code_id is null or not public.redeem_invite_code(pay.invite_code_id, pay.store_id, pay.plan_id) then
      raise exception 'invite_code_unavailable';
    end if;
  elsif pay.discount_source = 'invite_months' then
    update public.invite_code_redemptions set months_remaining = months_remaining - 1
    where id = (select r.id from public.invite_code_redemptions r
                where r.store_id = pay.store_id and r.months_remaining > 0
                order by r.redeemed_at desc limit 1);
  elsif pay.discount_source = 'referral_reward' then
    update public.referral_rewards
    set status = 'used', used_payment_id = p_payment_id, used_at = now()
    where id = pay.referral_reward_id and status = 'available';
    if not found then
      raise exception 'reward_unavailable';
    end if;
  end if;

  update public.payments set status = 'paid', paid_at = now(), activated_at = now() where id = p_payment_id;
  perform public.grant_referral_reward(pay.store_id, p_payment_id);
  return dates;
end;
$$;
revoke all on function public.activate_payment_internal(uuid) from public, anon, authenticated;

-- 5) Merchants cannot create ad_credit payments client-side either; they go
-- through the server endpoint which prices them from platform_settings.
create or replace function public.guard_payments_client_writes()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and not coalesce(public.is_platform_admin(), false) then
    if tg_op = 'INSERT' then
      if new.type = 'subscription' then
        raise exception 'use_create_subscription_payment';
      end if;
      if new.type = 'ad_credit' then
        raise exception 'use_create_ad_credit_payment';
      end if;
      if new.status not in ('pending', 'processing') then
        raise exception 'invalid_status';
      end if;
      new.plan_id := null; new.invite_code_id := null; new.discount_percent := null;
      new.discount_months := null; new.discount_source := null; new.referral_reward_id := null;
      new.payment_kind := 'new'; new.billing_period := 'monthly'; new.base_amount := null;
      new.paid_at := null; new.activated_at := null; new.ad_credits := null;
    else
      new.id := old.id; new.store_id := old.store_id; new.store_name := old.store_name;
      new.type := old.type; new.description := old.description; new.amount := old.amount;
      new.currency := old.currency; new.plan_id := old.plan_id; new.invite_code_id := old.invite_code_id;
      new.discount_percent := old.discount_percent; new.discount_months := old.discount_months;
      new.discount_source := old.discount_source; new.referral_reward_id := old.referral_reward_id;
      new.idempotency_key := old.idempotency_key; new.billing_period := old.billing_period;
      new.payment_kind := old.payment_kind; new.base_amount := old.base_amount;
      new.paid_at := old.paid_at; new.activated_at := old.activated_at; new.created_at := old.created_at;
      new.ad_credits := old.ad_credits;
      if new.status is distinct from old.status
         and not (old.status in ('pending', 'processing') and new.status in ('processing', 'failed', 'cancelled', 'expired')) then
        new.status := old.status;
      end if;
    end if;
  end if;
  return new;
end;
$$;
