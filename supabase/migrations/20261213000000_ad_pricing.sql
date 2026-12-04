-- Ads with fixed prices (paid over WhatsApp, recorded manually by the admin). Approved by Karam.
--
--  Ads (ILS): featured product 10/day or 49/week, featured store 25/week,
--  homepage banner 79/week. The price is set by the database, never by the browser.
--  An ad only goes live after the admin confirms the WhatsApp payment.
--
--
-- Rollback: alter table public.ad_campaigns drop the added columns; alter table public.platform_settings
-- drop the added columns; restore ad_campaigns_guard_update from 20261210000000_ads_referrals.sql.

-- ---------------------------------------------------------------------------
-- 1) Settings (admin editable)
-- ---------------------------------------------------------------------------
alter table public.platform_settings
  add column if not exists ad_price_product_day numeric(10,2) not null default 10,
  add column if not exists ad_price_product_week numeric(10,2) not null default 49,
  add column if not exists ad_price_store_week numeric(10,2) not null default 25,
  add column if not exists ad_price_banner_week numeric(10,2) not null default 79;

alter table public.platform_settings drop constraint if exists platform_settings_ad_prices_check;
alter table public.platform_settings add constraint platform_settings_ad_prices_check check (
  ad_price_product_day > 0 and ad_price_product_week > 0 and ad_price_store_week > 0 and ad_price_banner_week > 0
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
-- The update guard is switched off for this one backfill only.
alter table public.ad_campaigns disable trigger ad_campaigns_guard_update;
update public.ad_campaigns
set kind = case when product_id is null then 'store' else 'product' end,
    payment_status = 'paid',
    paid_at = coalesce(paid_at, created_at)
where price = 0 and payment_status = 'unpaid' and created_at < now();
alter table public.ad_campaigns enable trigger ad_campaigns_guard_update;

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

