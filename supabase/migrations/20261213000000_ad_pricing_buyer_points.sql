-- Ads with fixed prices (paid over WhatsApp, recorded manually by the admin) and
-- buyer rewards (points + friend invites). Approved by Karam (Telegram 58403894).
--
--  Ads (ILS): featured product 10/day or 49/week, featured store 25/week,
--  homepage banner 79/week. The price is set by the database, never by the browser.
--  An ad only goes live after the admin confirms the WhatsApp payment.
--
--  Rewards: every 20 ILS spent (goods, after discounts) = 10 points (1 ILS).
--  10 points = 1 ILS off a later order (funded by SOUQNA; store coupons stay store-funded).
--  An invited friend's first received order gives the inviter 5 ILS (50 points).
--  Points only exist once the order is received (status 'completed').
--
-- Rollback: drop table public.buyer_points_ledger cascade; drop the functions/triggers named
-- below; alter table public.orders drop column points_used, drop column points_discount;
-- alter table public.ad_campaigns drop the added columns; alter table public.platform_settings
-- drop the added columns; restore ad_campaigns_guard_update from 20261210000000_ads_referrals.sql.

-- ---------------------------------------------------------------------------
-- 1) Settings (admin editable)
-- ---------------------------------------------------------------------------
alter table public.platform_settings
  add column if not exists ad_price_product_day numeric(10,2) not null default 10,
  add column if not exists ad_price_product_week numeric(10,2) not null default 49,
  add column if not exists ad_price_store_week numeric(10,2) not null default 25,
  add column if not exists ad_price_banner_week numeric(10,2) not null default 79,
  add column if not exists reward_spend_step numeric(10,2) not null default 20,
  add column if not exists reward_points_per_step integer not null default 10,
  add column if not exists reward_points_per_ils integer not null default 10,
  add column if not exists reward_referral_bonus_points integer not null default 50;

alter table public.platform_settings drop constraint if exists platform_settings_ad_prices_check;
alter table public.platform_settings add constraint platform_settings_ad_prices_check check (
  ad_price_product_day > 0 and ad_price_product_week > 0 and ad_price_store_week > 0 and ad_price_banner_week > 0
  and reward_spend_step > 0 and reward_points_per_step > 0 and reward_points_per_ils > 0 and reward_referral_bonus_points >= 0
);

-- ---------------------------------------------------------------------------
-- 2) Ad campaigns: kind, period, price, manual payment
-- ---------------------------------------------------------------------------
alter table public.ad_campaigns
  add column if not exists kind text not null default 'product',
  add column if not exists period text not null default 'week',
  add column if not exists price numeric(10,2) not null default 0,
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists paid_at timestamptz,
  add column if not exists payment_note text not null default '';

-- Rows created before this change (free trial campaigns) keep working as paid, price 0.
update public.ad_campaigns
set kind = case when product_id is null then 'store' else 'product' end,
    payment_status = 'paid',
    paid_at = coalesce(paid_at, created_at)
where price = 0 and payment_status = 'unpaid' and created_at < now();

alter table public.ad_campaigns drop constraint if exists ad_campaigns_kind_check;
alter table public.ad_campaigns add constraint ad_campaigns_kind_check check (kind in ('product', 'store', 'banner'));
alter table public.ad_campaigns drop constraint if exists ad_campaigns_period_check;
alter table public.ad_campaigns add constraint ad_campaigns_period_check check (period in ('day', 'week'));
alter table public.ad_campaigns drop constraint if exists ad_campaigns_payment_status_check;
alter table public.ad_campaigns add constraint ad_campaigns_payment_status_check check (payment_status in ('unpaid', 'paid'));

-- A store can only have one open request per product / per ad type at a time.
create unique index if not exists idx_ad_campaigns_one_open
  on public.ad_campaigns (store_id, kind, coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status in ('pending', 'active', 'paused');

-- Buyers see only live campaigns that have not run out.
drop policy if exists "Public read active campaigns" on public.ad_campaigns;
create policy "Public read active campaigns" on public.ad_campaigns
  for select using (status = 'active' and (ends_at is null or ends_at > now()));

-- Price and rules are set on the server when a merchant requests an ad.
create or replace function public.ad_campaigns_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.platform_settings%rowtype;
begin
  -- Free the slot of ads whose time is over.
  update public.ad_campaigns set status = 'ended', updated_at = now()
  where store_id = new.store_id and status = 'active' and ends_at is not null and ends_at <= now();

  select * into s from public.platform_settings limit 1;
  if new.kind = 'product' then
    if new.product_id is null or not exists (
      select 1 from public.products p where p.id = new.product_id and p.store_id = new.store_id
    ) then
      raise exception 'ad_product_required' using errcode = 'P0001';
    end if;
    new.price := case new.period when 'day' then s.ad_price_product_day else s.ad_price_product_week end;
  elsif new.kind = 'store' then
    new.product_id := null;
    if new.period <> 'week' then raise exception 'ad_period_invalid' using errcode = 'P0001'; end if;
    new.price := s.ad_price_store_week;
  elsif new.kind = 'banner' then
    new.product_id := null;
    if new.period <> 'week' then raise exception 'ad_period_invalid' using errcode = 'P0001'; end if;
    new.price := s.ad_price_banner_week;
  end if;
  new.status := 'pending';
  new.payment_status := 'unpaid';
  new.paid_at := null;
  new.payment_note := '';
  new.starts_at := null;
  new.ends_at := null;
  new.admin_note := null;
  return new;
end;
$$;

drop trigger if exists ad_campaigns_before_insert on public.ad_campaigns;
create trigger ad_campaigns_before_insert
  before insert on public.ad_campaigns
  for each row execute function public.ad_campaigns_before_insert();

-- Update guard: merchants may only pause/resume; nobody can go live unpaid; time runs out by itself.
create or replace function public.ad_campaigns_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Expiry housekeeping is allowed for anyone once the time is over.
  if old.status = 'active' and new.status = 'ended' and old.ends_at is not null and old.ends_at <= now() then
    new.updated_at := now();
    return new;
  end if;
  if public.is_platform_admin() then
    if new.status = 'active' and new.payment_status <> 'paid' then
      raise exception 'ad_unpaid' using errcode = 'P0001';
    end if;
    if new.status = 'active' and (new.starts_at is null or new.ends_at is null) then
      new.starts_at := coalesce(new.starts_at, now());
      new.ends_at := coalesce(new.ends_at, new.starts_at + case new.period when 'day' then interval '1 day' else interval '7 days' end);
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

-- Admin: the WhatsApp payment arrived. Records it and starts the ad.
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
  set payment_status = 'paid',
      paid_at = now(),
      payment_note = left(coalesce(p_note, ''), 300),
      status = 'active',
      starts_at = now(),
      ends_at = now() + case c.period when 'day' then interval '1 day' else interval '7 days' end
  where id = p_id;
  return json_build_object('ok', true);
end;
$$;
revoke all on function public.admin_confirm_ad_payment(uuid, text) from public, anon;
grant execute on function public.admin_confirm_ad_payment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Buyer points
-- ---------------------------------------------------------------------------
alter table public.orders
  add column if not exists points_used integer not null default 0,
  add column if not exists points_discount numeric(10,2) not null default 0;
alter table public.orders drop constraint if exists orders_points_check;
alter table public.orders add constraint orders_points_check check (points_used >= 0 and points_discount >= 0);

create table if not exists public.buyer_points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  kind text not null check (kind in ('earn', 'earn_reversal', 'redeem', 'refund', 'referral_bonus', 'adjust')),
  points integer not null check (points <> 0),
  note text not null default '',
  source_user_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_points_ledger_user on public.buyer_points_ledger (user_id, created_at desc);
create index if not exists idx_points_ledger_order on public.buyer_points_ledger (order_id);
-- One bonus per invited friend, ever.
create unique index if not exists idx_points_ledger_one_bonus
  on public.buyer_points_ledger (source_user_id) where kind = 'referral_bonus';
alter table public.buyer_points_ledger enable row level security;

drop policy if exists "Users read own points" on public.buyer_points_ledger;
create policy "Users read own points" on public.buyer_points_ledger
  for select using (user_id = auth.uid() or public.is_platform_admin());
-- No insert/update/delete policies: only the functions below write to it.

-- 3a) At order time: apply the points the buyer chose (priced by the database).
create or replace function public.orders_apply_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_per integer;
  v_bal integer;
  v_disc numeric;
  v_max integer;
begin
  new.points_discount := 0;
  new.points_used := greatest(coalesce(new.points_used, 0), 0);
  if new.points_used = 0 then
    return new;
  end if;
  if new.buyer_id is null or (auth.uid() is not null and new.buyer_id is distinct from auth.uid()) then
    raise exception 'points_need_account' using errcode = 'P0001';
  end if;
  select reward_points_per_ils into v_per from public.platform_settings limit 1;
  v_per := coalesce(v_per, 10);
  if new.points_used % v_per <> 0 then
    raise exception 'points_invalid' using errcode = 'P0001';
  end if;
  perform 1 from public.profiles where id = new.buyer_id for update;
  select coalesce(sum(points), 0) into v_bal from public.buyer_points_ledger where user_id = new.buyer_id;
  if v_bal < new.points_used then
    raise exception 'points_insufficient' using errcode = 'P0001';
  end if;
  v_disc := new.points_used::numeric / v_per;
  -- Points only cover goods, never delivery, and never more than what is left to pay for them
  -- (whole shekels). When the buyer asked for more, the order simply uses fewer points.
  v_max := floor(greatest(new.subtotal - coalesce(new.discount_amount, 0), 0))::integer;
  if v_disc > v_max then
    v_disc := v_max;
    new.points_used := v_max * v_per;
  end if;
  if new.points_used = 0 then
    return new;
  end if;
  new.points_discount := v_disc;
  new.total := new.total - v_disc;
  return new;
end;
$$;

-- Named with a "z" so it fires after orders_validate_insert has priced the order.
drop trigger if exists trg_orders_z_points on public.orders;
create trigger trg_orders_z_points
  before insert on public.orders
  for each row execute function public.orders_apply_points();

create or replace function public.orders_points_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.points_used > 0 and new.buyer_id is not null then
    insert into public.buyer_points_ledger (user_id, order_id, kind, points, note)
    values (new.buyer_id, new.id, 'redeem', -new.points_used, 'استخدام نقاط في الطلب ' || coalesce(new.order_number, ''));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_points_after_insert on public.orders;
create trigger trg_orders_points_after_insert
  after insert on public.orders
  for each row execute function public.orders_points_after_insert();

-- 3b) When the order status changes: earn on received, give back on cancel, invite bonus.
create or replace function public.orders_points_on_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.platform_settings%rowtype;
  v_closed text[] := array['rejected', 'cancelled'];
  v_base numeric;
  v_pts integer;
  v_net integer;
  v_held integer;
  v_referrer uuid;
begin
  if new.status = old.status or new.buyer_id is null then
    return new;
  end if;
  select * into s from public.platform_settings limit 1;

  -- Received: points are earned now (not before).
  if new.status = 'completed' then
    select coalesce(sum(points), 0) into v_net from public.buyer_points_ledger
    where order_id = new.id and kind in ('earn', 'earn_reversal');
    if v_net <= 0 then
      v_base := greatest(new.subtotal - coalesce(new.discount_amount, 0) - coalesce(new.points_discount, 0), 0);
      v_pts := floor(v_base / coalesce(s.reward_spend_step, 20))::integer * coalesce(s.reward_points_per_step, 10);
      if v_pts > 0 then
        insert into public.buyer_points_ledger (user_id, order_id, kind, points, note)
        values (new.buyer_id, new.id, 'earn', v_pts, 'نقاط من الطلب ' || coalesce(new.order_number, ''));
      end if;
    end if;
    -- Invite bonus: the invited friend's FIRST received order.
    select referrer_id into v_referrer from public.buyer_referrals where referee_id = new.buyer_id;
    if v_referrer is not null
       and coalesce(s.reward_referral_bonus_points, 0) > 0
       and not exists (select 1 from public.orders o where o.buyer_id = new.buyer_id and o.status = 'completed' and o.id <> new.id)
       and not exists (select 1 from public.stores st where st.id = new.store_id and st.owner_id = v_referrer) then
      insert into public.buyer_points_ledger (user_id, order_id, kind, points, note, source_user_id)
      values (v_referrer, new.id, 'referral_bonus', s.reward_referral_bonus_points, 'مكافأة دعوة صديق', new.buyer_id)
      on conflict do nothing;
    end if;
  end if;

  -- Left "received" for a cancelled/rejected order: take the earned points back.
  if old.status = 'completed' and new.status = any (v_closed) then
    select coalesce(sum(points), 0) into v_net from public.buyer_points_ledger
    where order_id = new.id and kind in ('earn', 'earn_reversal');
    if v_net > 0 then
      insert into public.buyer_points_ledger (user_id, order_id, kind, points, note)
      values (new.buyer_id, new.id, 'earn_reversal', -v_net, 'إلغاء نقاط طلب ملغي ' || coalesce(new.order_number, ''));
    end if;
  end if;

  -- Cancelled/rejected: give back the points the buyer spent on it.
  if new.status = any (v_closed) and not (old.status = any (v_closed)) and new.points_used > 0 then
    select -coalesce(sum(points), 0) into v_held from public.buyer_points_ledger
    where order_id = new.id and kind in ('redeem', 'refund');
    if v_held > 0 then
      insert into public.buyer_points_ledger (user_id, order_id, kind, points, note)
      values (new.buyer_id, new.id, 'refund', v_held, 'إرجاع نقاط الطلب ' || coalesce(new.order_number, ''));
    end if;
  elsif old.status = any (v_closed) and not (new.status = any (v_closed)) and new.points_used > 0 then
    -- Re-opened: the discount applies again, so the points are spent again.
    select -coalesce(sum(points), 0) into v_held from public.buyer_points_ledger
    where order_id = new.id and kind in ('redeem', 'refund');
    if v_held <= 0 then
      insert into public.buyer_points_ledger (user_id, order_id, kind, points, note)
      values (new.buyer_id, new.id, 'redeem', -new.points_used, 'إعادة استخدام نقاط الطلب ' || coalesce(new.order_number, ''));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_points_on_status on public.orders;
create trigger trg_orders_points_on_status
  after update of status on public.orders
  for each row execute function public.orders_points_on_status();

-- 3c) What the buyer sees.
create or replace function public.get_my_points()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.platform_settings%rowtype;
  v_uid uuid := auth.uid();
  v_bal integer;
  v_pending integer;
  v_code text;
  v_invited integer;
  v_rewarded integer;
  v_items json;
begin
  if v_uid is null then
    return json_build_object('ok', false, 'error', 'not_signed_in');
  end if;
  select * into s from public.platform_settings limit 1;
  select coalesce(sum(points), 0) into v_bal from public.buyer_points_ledger where user_id = v_uid;
  -- Points the open orders will give once they are received.
  select coalesce(sum(floor(greatest(o.subtotal - coalesce(o.discount_amount, 0) - coalesce(o.points_discount, 0), 0)
                            / s.reward_spend_step)::integer * s.reward_points_per_step), 0)
    into v_pending
  from public.orders o
  where o.buyer_id = v_uid and o.status in ('new', 'accepted', 'preparing', 'out_for_delivery');
  v_code := public.ensure_my_referral_code();
  select count(*) into v_invited from public.buyer_referrals where referrer_id = v_uid;
  select count(*) into v_rewarded from public.buyer_points_ledger where user_id = v_uid and kind = 'referral_bonus';
  select coalesce(json_agg(t), '[]'::json) into v_items from (
    select l.kind, l.points, l.note, l.created_at
    from public.buyer_points_ledger l where l.user_id = v_uid
    order by l.created_at desc limit 30
  ) t;
  return json_build_object(
    'ok', true,
    'balance', v_bal,
    'pending', v_pending,
    'points_per_ils', s.reward_points_per_ils,
    'spend_step', s.reward_spend_step,
    'points_per_step', s.reward_points_per_step,
    'bonus_points', s.reward_referral_bonus_points,
    'referral_code', v_code,
    'invited', v_invited,
    'rewarded', v_rewarded,
    'items', v_items
  );
end;
$$;
revoke all on function public.get_my_points() from public, anon;
grant execute on function public.get_my_points() to authenticated;

-- 3d) Admin: manual correction + overview.
create or replace function public.admin_adjust_points(p_user uuid, p_points integer, p_note text)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce(public.is_platform_admin(), false) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if p_points is null or p_points = 0 or abs(p_points) > 100000 or coalesce(btrim(p_note), '') = '' then
    return json_build_object('ok', false, 'error', 'invalid');
  end if;
  insert into public.buyer_points_ledger (user_id, kind, points, note)
  values (p_user, 'adjust', p_points, left(btrim(p_note), 200));
  return json_build_object('ok', true);
end;
$$;
revoke all on function public.admin_adjust_points(uuid, integer, text) from public, anon;
grant execute on function public.admin_adjust_points(uuid, integer, text) to authenticated;

create or replace function public.admin_points_overview()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.platform_settings%rowtype;
  v_out json;
begin
  if not coalesce(public.is_platform_admin(), false) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  select * into s from public.platform_settings limit 1;
  select json_build_object(
    'outstanding_points', coalesce(sum(points), 0),
    'outstanding_ils', coalesce(sum(points), 0)::numeric / s.reward_points_per_ils,
    'earned_points', coalesce(sum(points) filter (where kind in ('earn', 'referral_bonus')), 0),
    'spent_points', coalesce(-sum(points) filter (where kind = 'redeem'), 0),
    'users', count(distinct user_id)
  ) into v_out from public.buyer_points_ledger;
  return v_out;
end;
$$;
revoke all on function public.admin_points_overview() from public, anon;
grant execute on function public.admin_points_overview() to authenticated;
