-- Merchant-invites-merchant rewards, plus fixes to the invite-code system.
--
-- Reward: the inviter gets a one-time discount (platform setting, default 20%)
-- on one monthly subscription payment. It is granted when the invited store's
-- FIRST paid plan is activated (admin confirmed the payment).
--
-- Discount rules (no stacking, one discount per payment):
--   1. An invite code typed for this payment always wins (it is single use).
--   2. Otherwise the larger of: the invitee's remaining invite months, or the
--      inviter's reward. Rewards and invite months only apply to monthly plans.
--
-- Depends on 20261129200000_subscription_expiry.sql (plan_change_quote,
-- activate_store_plan with kind, stores/payments billing columns).

-- ---------------------------------------------------------------- settings
alter table public.platform_settings
  add column if not exists referral_reward_percent int not null default 20
  check (referral_reward_percent between 0 and 100);
alter table public.platform_settings
  add column if not exists referral_monthly_cap int not null default 5
  check (referral_monthly_cap between 0 and 100);

-- ----------------------------------------------------------------- columns
alter table public.stores
  add column if not exists referred_by_store_id uuid references public.stores(id) on delete set null;

alter table public.invite_codes drop constraint if exists invite_codes_kind_check;
alter table public.invite_codes
  add constraint invite_codes_kind_check check (kind in ('founding_store', 'admin', 'referral'));

-- Months of discount still owed to the invited store after the first payment.
alter table public.invite_code_redemptions
  add column if not exists months_remaining int not null default 0;

alter table public.payments add column if not exists base_amount numeric;
alter table public.payments add column if not exists discount_source text
  check (discount_source in ('invite_code', 'invite_months', 'referral_reward'));
alter table public.payments add column if not exists referral_reward_id uuid;

-- ------------------------------------------------------------ rewards table
create table if not exists public.referral_rewards (
  id uuid primary key default gen_random_uuid(),
  inviter_store_id uuid not null references public.stores(id) on delete cascade,
  invited_store_id uuid not null unique references public.stores(id) on delete cascade,
  code_id uuid null references public.invite_codes(id) on delete set null,
  -- available: usable once. used: spent on a payment. capped: inviter hit the
  -- monthly cap. blocked: looked like a self-invite. revoked: admin removed it.
  status text not null check (status in ('available', 'used', 'capped', 'blocked', 'revoked')),
  reward_percent int not null default 20,
  reserved_payment_id uuid null,
  used_payment_id uuid null,
  used_at timestamptz null,
  trigger_payment_id uuid null,
  note text null,
  created_at timestamptz not null default now()
);
create index if not exists referral_rewards_inviter_idx on public.referral_rewards (inviter_store_id, status);
alter table public.referral_rewards enable row level security;
drop policy if exists "Admins manage referral rewards" on public.referral_rewards;
create policy "Admins manage referral rewards" on public.referral_rewards
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());
drop policy if exists "Inviters read own rewards" on public.referral_rewards;
create policy "Inviters read own rewards" on public.referral_rewards
  for select using (public.is_store_member(inviter_store_id));
-- Writes happen only inside SECURITY DEFINER functions (admins can also write).

-- ------------------------------------------------------------- abuse helper
-- True when two stores look like the same person: same owner account, or the
-- same phone / WhatsApp / email.
create or replace function public.stores_related(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.stores x, public.stores y
    where x.id = a and y.id = b and (
      (x.owner_id is not null and x.owner_id = y.owner_id)
      or (length(regexp_replace(coalesce(x.phone, ''), '\D', '', 'g')) >= 7
          and right(regexp_replace(coalesce(x.phone, ''), '\D', '', 'g'), 9) = right(regexp_replace(coalesce(y.phone, ''), '\D', '', 'g'), 9))
      or (length(regexp_replace(coalesce(x.whatsapp, ''), '\D', '', 'g')) >= 7
          and right(regexp_replace(coalesce(x.whatsapp, ''), '\D', '', 'g'), 9) = right(regexp_replace(coalesce(y.whatsapp, ''), '\D', '', 'g'), 9))
      or (coalesce(x.email, '') <> '' and lower(x.email) = lower(coalesce(y.email, '')))
    )
  )
$$;
revoke all on function public.stores_related(uuid, uuid) from public, anon, authenticated;

-- --------------------------------------------------------- invite codes: all
-- Every approved store gets one code. The first 10 stores keep their single-use
-- founding code; everyone else gets an unlimited-use referral code.
create or replace function public.get_store_invite_code(p_store_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  is_founding boolean;
  existing_code text;
  new_code text;
  st text;
begin
  if not public.is_store_member(p_store_id) and not public.is_platform_admin() then
    return null;
  end if;

  select c.code into existing_code
  from public.invite_codes c
  where c.kind in ('founding_store', 'referral') and c.store_id = p_store_id
  limit 1;
  if existing_code is not null then
    return existing_code;
  end if;

  select s.status,
         (select count(*) from public.stores s2 where s2.created_at <= s.created_at) <= 10
    into st, is_founding
  from public.stores s
  where s.id = p_store_id;
  if st is distinct from 'approved' then
    return null;
  end if;

  new_code := 'SOUQNA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.invite_codes (code, kind, store_id, max_uses)
  values (new_code, case when coalesce(is_founding, false) then 'founding_store' else 'referral' end,
          p_store_id, case when coalesce(is_founding, false) then 1 else 1000000 end)
  on conflict (code) do nothing;
  select c.code into existing_code from public.invite_codes c
  where c.store_id = p_store_id and c.kind in ('founding_store', 'referral') limit 1;
  return existing_code;
end;
$$;
grant execute on function public.get_store_invite_code(uuid) to authenticated;

-- What the merchant card shows: code, kind, reward state, counts.
create or replace function public.get_store_referral_info(p_store_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  k text;
begin
  if not (coalesce(public.is_store_member(p_store_id), false) or coalesce(public.is_platform_admin(), false)) then
    return null;
  end if;
  v_code := public.get_store_invite_code(p_store_id);
  select kind into k from public.invite_codes where code = v_code;
  return jsonb_build_object(
    'code', v_code,
    'kind', k,
    'reward_percent', coalesce((select referral_reward_percent from public.platform_settings where id = 1), 20),
    'reward_available', exists (
      select 1 from public.referral_rewards r
      where r.inviter_store_id = p_store_id and r.status = 'available'
        and (r.reserved_payment_id is null
             or not exists (select 1 from public.payments p where p.id = r.reserved_payment_id and p.status in ('pending', 'processing')))
    ),
    'invited_total', (select count(*) from public.stores s where s.referred_by_store_id = p_store_id),
    'rewards_total', (select count(*) from public.referral_rewards r where r.inviter_store_id = p_store_id and r.status in ('available', 'used'))
  );
end;
$$;
revoke all on function public.get_store_referral_info(uuid) from public, anon;
grant execute on function public.get_store_referral_info(uuid) to authenticated;

-- ------------------------------------------------------------- validate code
create or replace function public.validate_invite_code(p_code text, p_store_id uuid, p_plan_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.invite_codes%rowtype;
  discount int;
begin
  if not (coalesce(public.is_store_member(p_store_id), false) or coalesce(public.is_platform_admin(), false)) then
    raise exception 'forbidden';
  end if;
  select * into c from public.invite_codes where upper(code) = upper(trim(p_code));
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'كود الدعوة غير موجود.');
  end if;
  if not c.active then
    return jsonb_build_object('valid', false, 'reason', 'كود الدعوة معطل.');
  end if;
  if c.expires_at is not null and c.expires_at < now() then
    return jsonb_build_object('valid', false, 'reason', 'انتهت صلاحية كود الدعوة.');
  end if;
  if c.uses_count >= c.max_uses then
    return jsonb_build_object('valid', false, 'reason', 'تم استهلاك كود الدعوة.');
  end if;
  if c.store_id is not null then
    if c.store_id = p_store_id or public.stores_related(c.store_id, p_store_id) then
      return jsonb_build_object('valid', false, 'reason', 'لا يمكن استخدام كود متجرك أو متجر مرتبط بك.');
    end if;
    -- Store codes are for new merchants: no earlier paid plan, no earlier store code.
    if exists (select 1 from public.stores s where s.id = p_store_id and s.referred_by_store_id is not null)
       or exists (select 1 from public.invite_code_redemptions r join public.invite_codes c2 on c2.id = r.code_id
                  where r.store_id = p_store_id and c2.store_id is not null)
       or exists (select 1 from public.payments p where p.store_id = p_store_id and p.status = 'paid' and p.type = 'subscription' and p.amount > 0) then
      return jsonb_build_object('valid', false, 'reason', 'كود دعوة المتاجر للتجار الجدد الذين لم يشتركوا من قبل.');
    end if;
  end if;
  if p_plan_id not in ('pro', 'business', 'ultra') then
    return jsonb_build_object('valid', false, 'reason', 'الكود لا ينطبق على هذه الخطة.');
  end if;
  discount := case p_plan_id
    when 'pro' then c.discount_pro_percent
    when 'business' then c.discount_business_percent
    when 'ultra' then c.discount_ultra_percent
    else 0
  end;
  if discount <= 0 then
    return jsonb_build_object('valid', false, 'reason', 'الكود لا يمنح خصماً على هذه الخطة.');
  end if;
  return jsonb_build_object(
    'valid', true,
    'code_id', c.id,
    'discount_percent', discount,
    'discount_months', c.discount_months
  );
end;
$$;

-- ------------------------------------------------------------- redeem (fixed)
-- Called only from activation. No client can call it any more (it used to be
-- open to every signed-in user, who could burn any code).
-- The first month is paid now; months_remaining keeps the rest of the offer.
create or replace function public.redeem_invite_code(p_code_id uuid, p_store_id uuid, p_plan_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.invite_codes%rowtype;
  discount int;
begin
  update public.invite_codes
  set uses_count = uses_count + 1
  where id = p_code_id and active and uses_count < max_uses
    and (expires_at is null or expires_at >= now())
  returning * into c;
  if not found then
    return false;
  end if;
  discount := case p_plan_id
    when 'pro' then c.discount_pro_percent
    when 'business' then c.discount_business_percent
    when 'ultra' then c.discount_ultra_percent
    else 0
  end;
  insert into public.invite_code_redemptions (code_id, store_id, plan_id, discount_percent, discount_months, months_remaining)
  values (p_code_id, p_store_id, p_plan_id, discount, c.discount_months, greatest(c.discount_months - 1, 0));
  if c.store_id is not null then
    update public.stores
    set referred_by_store_id = c.store_id
    where id = p_store_id and referred_by_store_id is null
      and c.store_id <> p_store_id
      and not public.stores_related(c.store_id, p_store_id);
  end if;
  return true;
end;
$$;
revoke all on function public.redeem_invite_code(uuid, uuid, text) from public, anon, authenticated;

-- ------------------------------------------------------------------- pricing
-- Single source for what a subscription payment costs, with the one discount
-- that applies. Used by the preview and by payment creation.
create or replace function public.price_subscription_payment(p_store_id uuid, p_plan text, p_period text, p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  st text;
  q jsonb;
  kind text;
  period text;
  base numeric;
  pct int := 0;
  src text;
  v_code_id uuid;
  v_months int;
  v jsonb;
  b_pct int := 0;
  b_code uuid;
  c_pct int := 0;
  reward_id uuid;
begin
  if not (coalesce(public.is_platform_admin(), false) or coalesce(public.is_store_member(p_store_id), false)) then
    raise exception 'forbidden';
  end if;
  select status into st from public.stores where id = p_store_id;
  if st is distinct from 'approved' then
    return jsonb_build_object('ok', false, 'error', 'المتجر غير معتمد أو غير مرتبط بحسابك.');
  end if;
  q := public.plan_change_quote(p_store_id, p_plan, p_period);
  kind := q->>'kind';
  if kind = 'downgrade' then
    return jsonb_build_object('ok', false, 'code', 'downgrade',
      'error', 'الانتقال إلى باقة أقل يتم عند نهاية الاشتراك الحالي بدون دفع. اختر جدولة التخفيض.');
  end if;
  period := q->>'period';
  base := (q->>'amount')::numeric;

  if nullif(trim(coalesce(p_code, '')), '') is not null then
    if period <> 'monthly' or kind not in ('new', 'renewal') then
      return jsonb_build_object('ok', false, 'error', 'كود الدعوة متاح للاشتراك الشهري الجديد أو التجديد فقط.');
    end if;
    v := public.validate_invite_code(p_code, p_store_id, p_plan);
    if not coalesce((v->>'valid')::boolean, false) then
      return jsonb_build_object('ok', false, 'error', coalesce(v->>'reason', 'تعذر التحقق من كود الدعوة.'));
    end if;
    pct := (v->>'discount_percent')::int;
    src := 'invite_code';
    v_code_id := (v->>'code_id')::uuid;
    v_months := (v->>'discount_months')::int;
  elsif period = 'monthly' then
    if kind in ('new', 'renewal') then
      select case p_plan when 'pro' then c.discount_pro_percent when 'business' then c.discount_business_percent
                         when 'ultra' then c.discount_ultra_percent else 0 end, r.code_id
        into b_pct, b_code
      from public.invite_code_redemptions r join public.invite_codes c on c.id = r.code_id
      where r.store_id = p_store_id and r.months_remaining > 0
      order by r.redeemed_at desc limit 1;
      b_pct := coalesce(b_pct, 0);
    end if;
    select r.id, r.reward_percent into reward_id, c_pct
    from public.referral_rewards r
    where r.inviter_store_id = p_store_id and r.status = 'available'
      and (r.reserved_payment_id is null
           or not exists (select 1 from public.payments p where p.id = r.reserved_payment_id and p.status in ('pending', 'processing')))
    order by r.created_at limit 1;
    c_pct := coalesce(c_pct, 0);
    if c_pct > b_pct then
      pct := c_pct; src := 'referral_reward';
    elsif b_pct > 0 then
      pct := b_pct; src := 'invite_months'; v_code_id := b_code;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true, 'kind', kind, 'period', period,
    'base_amount', base, 'discount_percent', pct, 'discount_source', src,
    'amount', round(base * (100 - pct) / 100.0, 2),
    'invite_code_id', v_code_id, 'discount_months', v_months,
    'reward_id', case when src = 'referral_reward' then reward_id end,
    'remaining_days', q->'remaining_days', 'total_days', q->'total_days',
    'current_end_date', q->'current_end_date'
  );
end;
$$;
revoke all on function public.price_subscription_payment(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.preview_subscription_payment(p_store_id uuid, p_plan text, p_period text default 'monthly', p_code text default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.price_subscription_payment(p_store_id, p_plan, p_period, p_code)
$$;
revoke all on function public.preview_subscription_payment(uuid, text, text, text) from public, anon;
grant execute on function public.preview_subscription_payment(uuid, text, text, text) to authenticated;

-- Creates the pending payment with a server-computed amount. Clients can no
-- longer insert subscription payments themselves (see the guard trigger).
create or replace function public.create_subscription_payment(
  p_store_id uuid, p_plan text, p_period text default 'monthly', p_code text default null,
  p_status text default 'pending', p_idempotency_key text default null, p_description text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p jsonb;
  pay_id uuid := gen_random_uuid();
  existing record;
  v_store_name text;
begin
  if p_plan not in ('pro', 'business', 'ultra') then
    return jsonb_build_object('ok', false, 'error', 'الخطة غير مؤهلة للدفع.');
  end if;
  if p_status not in ('pending', 'processing') then
    raise exception 'invalid_status';
  end if;
  p := public.price_subscription_payment(p_store_id, p_plan, p_period, p_code);
  if not coalesce((p->>'ok')::boolean, false) then
    return p;
  end if;
  if p_idempotency_key is not null then
    select id, amount, status into existing from public.payments
    where idempotency_key = p_idempotency_key and store_id = p_store_id and status in ('pending', 'processing');
    if found then
      return p || jsonb_build_object('payment_id', existing.id, 'amount', existing.amount, 'status', existing.status, 'idempotent', true);
    end if;
  end if;
  select name into v_store_name from public.stores where id = p_store_id;
  insert into public.payments (
    id, store_id, store_name, type, description, amount, status, currency, plan_id,
    billing_period, payment_kind, base_amount, discount_percent, discount_months, discount_source,
    invite_code_id, referral_reward_id, idempotency_key)
  values (
    pay_id, p_store_id, coalesce(v_store_name, ''), 'subscription',
    coalesce(p_description, 'SOUQNA subscription ' || p_plan || ' ' || (p->>'period') || ' ' || (p->>'kind') || ' (WhatsApp manual)'),
    (p->>'amount')::numeric, p_status, 'ILS', p_plan,
    p->>'period', p->>'kind', (p->>'base_amount')::numeric,
    nullif((p->>'discount_percent')::int, 0), (p->>'discount_months')::int, p->>'discount_source',
    (p->>'invite_code_id')::uuid, (p->>'reward_id')::uuid, p_idempotency_key);
  if (p->>'reward_id') is not null then
    update public.referral_rewards set reserved_payment_id = pay_id where id = (p->>'reward_id')::uuid;
  end if;
  return p || jsonb_build_object('payment_id', pay_id, 'status', p_status);
end;
$$;
revoke all on function public.create_subscription_payment(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.create_subscription_payment(uuid, text, text, text, text, text, text) to authenticated;

-- ------------------------------------------------------------ reward granting
-- Called after the invited store's payment is activated.
create or replace function public.grant_referral_reward(p_invited_store_id uuid, p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  inv uuid;
  inviter_owner uuid;
  inviter_status text;
  invited_name text;
  pct int := coalesce((select referral_reward_percent from public.platform_settings where id = 1), 20);
  cap int := coalesce((select referral_monthly_cap from public.platform_settings where id = 1), 5);
  month_start timestamptz := date_trunc('month', now() at time zone 'Asia/Hebron') at time zone 'Asia/Hebron';
  granted int;
  st text;
  v_note text := null;
  new_id uuid;
begin
  select referred_by_store_id, name into inv, invited_name from public.stores where id = p_invited_store_id;
  if inv is null then
    return;
  end if;
  -- Only the invited store's first paid activation counts.
  if exists (select 1 from public.payments p where p.store_id = p_invited_store_id and p.status = 'paid'
             and p.type = 'subscription' and p.amount > 0 and p.id <> p_payment_id) then
    return;
  end if;
  if exists (select 1 from public.payments p where p.id = p_payment_id and p.amount <= 0) then
    return;
  end if;
  select owner_id, status into inviter_owner, inviter_status from public.stores where id = inv;
  if inviter_status is distinct from 'approved' then
    st := 'blocked'; v_note := 'متجر الداعي غير معتمد';
  elsif public.stores_related(inv, p_invited_store_id) then
    st := 'blocked'; v_note := 'متجران مرتبطان (نفس الحساب أو الهاتف أو الإيميل)';
  else
    select count(*) into granted from public.referral_rewards r
    where r.inviter_store_id = inv and r.status in ('available', 'used') and r.created_at >= month_start;
    if granted >= cap then
      st := 'capped'; v_note := 'تجاوز الداعي السقف الشهري للمكافآت';
    else
      st := 'available';
    end if;
  end if;
  insert into public.referral_rewards (inviter_store_id, invited_store_id, code_id, status, reward_percent, trigger_payment_id, note)
  values (inv, p_invited_store_id,
          (select r.code_id from public.invite_code_redemptions r join public.invite_codes c on c.id = r.code_id
            where r.store_id = p_invited_store_id and c.store_id = inv order by r.redeemed_at limit 1),
          st, pct, p_payment_id, v_note)
  on conflict (invited_store_id) do nothing
  returning id into new_id;
  if new_id is not null and st = 'available' then
    perform public.create_notification(
      inviter_owner, 'referral_reward',
      'ربحت خصم ' || pct || '% على اشتراكك',
      'اشترك المتجر "' || coalesce(invited_name, '') || '" عبر دعوتك. لديك خصم ' || pct
        || '% على دفعة اشتراكك الشهري القادمة، يظهر تلقائياً عند الدفع.',
      jsonb_build_object('invited_store_id', p_invited_store_id, 'reward_percent', pct)
    );
  end if;
end;
$$;
revoke all on function public.grant_referral_reward(uuid, uuid) from public, anon, authenticated;

-- --------------------------------------------------------------- activation
-- One place that turns a paid payment into an active plan: plan change,
-- discount consumption, invite redemption and the inviter's reward.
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

create or replace function public.admin_activate_payment(p_payment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce(public.is_platform_admin(), false) then
    raise exception 'forbidden';
  end if;
  return public.activate_payment_internal(p_payment_id);
end;
$$;
revoke all on function public.admin_activate_payment(uuid) from public, anon;
grant execute on function public.admin_activate_payment(uuid) to authenticated;

-- Karam Pay webhook path (secret-gated): same activation.
CREATE OR REPLACE FUNCTION public.payunit_activate_invoice_paid(p_secret text, p_event_id text, p_payment_id uuid, p_reference text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  expected text;
  inserted boolean;
  pay public.payments%rowtype;
  res jsonb;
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

  select * into pay from public.payments where id = p_payment_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'payment_not_found');
  end if;
  if pay.status = 'paid' then
    return jsonb_build_object('ok', true, 'already_paid', true);
  end if;
  res := public.activate_payment_internal(p_payment_id);
  return jsonb_build_object('ok', true, 'activated', true, 'plan', pay.plan_id);
end;
$function$;

-- ------------------------------------------------------- payments write guard
-- Merchants (API users) cannot create subscription payments, set amounts, mark
-- anything paid or edit plan/discount fields. They can still cancel their own
-- open payment and store provider references.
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
      if new.status not in ('pending', 'processing') then
        raise exception 'invalid_status';
      end if;
      new.plan_id := null; new.invite_code_id := null; new.discount_percent := null;
      new.discount_months := null; new.discount_source := null; new.referral_reward_id := null;
      new.payment_kind := 'new'; new.billing_period := 'monthly'; new.base_amount := null;
      new.paid_at := null; new.activated_at := null;
    else
      new.id := old.id; new.store_id := old.store_id; new.store_name := old.store_name;
      new.type := old.type; new.description := old.description; new.amount := old.amount;
      new.currency := old.currency; new.plan_id := old.plan_id; new.invite_code_id := old.invite_code_id;
      new.discount_percent := old.discount_percent; new.discount_months := old.discount_months;
      new.discount_source := old.discount_source; new.referral_reward_id := old.referral_reward_id;
      new.idempotency_key := old.idempotency_key; new.billing_period := old.billing_period;
      new.payment_kind := old.payment_kind; new.base_amount := old.base_amount;
      new.paid_at := old.paid_at; new.activated_at := old.activated_at; new.created_at := old.created_at;
      if new.status is distinct from old.status
         and not (old.status in ('pending', 'processing') and new.status in ('processing', 'failed', 'cancelled', 'expired')) then
        new.status := old.status;
      end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists payments_guard_client_writes on public.payments;
create trigger payments_guard_client_writes
  before insert or update on public.payments
  for each row execute function public.guard_payments_client_writes();

-- ------------------------------------------------------------- admin review
create or replace function public.admin_list_referrals()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not coalesce(public.is_platform_admin(), false) then
    raise exception 'forbidden';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'status', r.status, 'reward_percent', r.reward_percent, 'note', r.note,
      'inviter_name', i.name, 'invited_name', d.name,
      'created_at', r.created_at, 'used_at', r.used_at) order by r.created_at desc)
    from (select * from public.referral_rewards order by created_at desc limit 200) r
    join public.stores i on i.id = r.inviter_store_id
    join public.stores d on d.id = r.invited_store_id
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_referrals() from public, anon;
grant execute on function public.admin_list_referrals() to authenticated;

create or replace function public.admin_revoke_referral_reward(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce(public.is_platform_admin(), false) then
    raise exception 'forbidden';
  end if;
  update public.referral_rewards set status = 'revoked', note = coalesce(note || ' · ', '') || 'أُلغيت من الإدارة'
  where id = p_id and status = 'available';
  return found;
end;
$$;
revoke all on function public.admin_revoke_referral_reward(uuid) from public, anon;
grant execute on function public.admin_revoke_referral_reward(uuid) to authenticated;
