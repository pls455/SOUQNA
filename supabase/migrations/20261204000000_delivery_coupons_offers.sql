-- Phase 3: per-store delivery rules, real coupons, scheduled sale offers.
--  * stores.min_order_amount / free_delivery_above (free delivery is judged on the
--    pre-discount subtotal, so a coupon can never wrongly grant it)
--  * coupons: percent or fixed, start/end dates, total + per-user limits, min order,
--    scope store/product/category; stores fund their own coupons (store_id)
--  * coupon_redemptions: every use is recorded; cancelling/rejecting the order
--    frees the use exactly once (paired with the stock restock transition)
--  * products.sale_price + sale_starts_at/sale_ends_at: scheduled offers that start
--    and end by themselves. Discounts never stack: the order applies the stronger of
--    the offer saving and the coupon, never both.
--  * orders.coupon_code / discount_amount; the DB remains the only price authority.
-- Rollback: drop function public.validate_coupon, public.coupon_discount_amount, public.coupon_check, public.product_effective_price;
--   restore orders_validate_insert/orders_restock from 20261203230000_product_variants.sql;
--   drop table public.coupon_redemptions;
--   alter table public.orders drop column coupon_code, drop column discount_amount;
--   alter table public.products drop column sale_price, drop column sale_starts_at, drop column sale_ends_at;
--   alter table public.coupons drop column store_id, drop column discount_type, drop column discount_value,
--     drop column starts_at, drop column max_per_user, drop column min_order_amount, drop column target_id;
--   alter table public.stores drop column min_order_amount, drop column free_delivery_above;

alter table public.stores add column if not exists min_order_amount numeric(10,2);
alter table public.stores add column if not exists free_delivery_above numeric(10,2);

alter table public.coupons add column if not exists store_id uuid references public.stores(id) on delete cascade;
alter table public.coupons add column if not exists discount_type text not null default 'percent' check (discount_type in ('percent', 'fixed'));
alter table public.coupons add column if not exists discount_value numeric(10,2);
alter table public.coupons add column if not exists starts_at date;
alter table public.coupons add column if not exists max_per_user integer;
alter table public.coupons add column if not exists min_order_amount numeric(10,2);
-- Scope 'product' -> target product id; scope 'category' -> target category id. Empty otherwise.
alter table public.coupons add column if not exists target_id text;

-- Open-ended offers: no forced end date, no forced usage cap, percent up to 100.
alter table public.coupons alter column expires_at drop not null;
alter table public.coupons alter column max_usage drop not null;
alter table public.coupons drop constraint if exists coupons_discount_percent_check;
alter table public.coupons add constraint coupons_discount_percent_check check (discount_percent between 1 and 100);
drop policy if exists "Public read active coupons" on public.coupons;
create policy "Public read active coupons" on public.coupons
  for select using (active = true and (expires_at is null or expires_at >= current_date));

alter table public.orders add column if not exists coupon_code text;
alter table public.orders add column if not exists discount_amount numeric(10,2) not null default 0;

alter table public.products add column if not exists sale_price numeric(10,2);
alter table public.products add column if not exists sale_starts_at timestamptz;
alter table public.products add column if not exists sale_ends_at timestamptz;

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  buyer_id uuid,
  customer_phone text,
  discount_amount numeric(10,2) not null,
  created_at timestamptz not null default now(),
  unique (order_id)
);
create index if not exists coupon_redemptions_coupon_phone on public.coupon_redemptions (coupon_id, customer_phone);
create index if not exists coupon_redemptions_coupon_buyer on public.coupon_redemptions (coupon_id, buyer_id);
create index if not exists coupon_redemptions_store on public.coupon_redemptions (store_id, created_at desc);

alter table public.coupon_redemptions enable row level security;

drop policy if exists "Store members read own redemptions" on public.coupon_redemptions;
create policy "Store members read own redemptions" on public.coupon_redemptions
  for select using (
    public.is_store_owner(store_id)
    or public.store_staff_can(store_id, 'manageProducts')
    or public.is_platform_admin()
  );

grant select on public.coupon_redemptions to authenticated;

-- Merchants manage their own store's coupons; buyers never read codes (validation is via RPC).
drop policy if exists "Store members manage own coupons" on public.coupons;
create policy "Store members manage own coupons" on public.coupons
  for all using (
    store_id is not null
    and (public.is_store_owner(store_id) or public.store_staff_can(store_id, 'manageProducts'))
  ) with check (
    store_id is not null
    and (public.is_store_owner(store_id) or public.store_staff_can(store_id, 'manageProducts'))
  );

-- Effective selling price: the scheduled sale price while the sale window is live.
create or replace function public.product_effective_price(p_price numeric, p_sale_price numeric, p_starts timestamptz, p_ends timestamptz)
returns numeric
language sql
stable
as $$
  select case
    when p_sale_price is not null and p_sale_price >= 0
      and (p_starts is null or now() >= p_starts)
      and (p_ends is null or now() <= p_ends)
    then p_sale_price
    else p_price
  end;
$$;

-- Discount a coupon gives on a pre-discount subtotal.
create or replace function public.coupon_discount_amount(c public.coupons, p_subtotal numeric)
returns numeric
language sql
stable
as $$
  select case
    when c.discount_type = 'fixed' then least(coalesce(c.discount_value, 0), p_subtotal)
    else round(p_subtotal * c.discount_percent / 100.0, 2)
  end;
$$;

-- 'ok' or a machine-readable rejection reason.
create or replace function public.coupon_check(
  c public.coupons,
  p_store_id uuid,
  p_subtotal numeric,
  p_items jsonb,
  p_buyer_id uuid,
  p_phone text
) returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_used int;
begin
  if not c.active then return 'inactive'; end if;
  if c.store_id is not null and c.store_id is distinct from p_store_id then return 'store_mismatch'; end if;
  if c.starts_at is not null and current_date < c.starts_at then return 'not_started'; end if;
  if c.expires_at is not null and current_date > c.expires_at then return 'expired'; end if;
  if c.min_order_amount is not null and p_subtotal < c.min_order_amount then return 'min_order'; end if;
  if c.max_usage is not null and c.usage_count >= c.max_usage then return 'usage_limit'; end if;
  if c.max_per_user is not null then
    select count(*) into v_used
    from public.coupon_redemptions r
    where r.coupon_id = c.id
      and ((p_buyer_id is not null and r.buyer_id = p_buyer_id)
        or (p_phone is not null and r.customer_phone = p_phone));
    if v_used >= c.max_per_user then return 'user_limit'; end if;
  end if;
  if c.scope = 'product' and c.target_id is not null then
    if not exists (
      select 1 from jsonb_array_elements(p_items) i
      where i->>'productId' = c.target_id
    ) then return 'scope_mismatch'; end if;
  elsif c.scope = 'category' and c.target_id is not null then
    if not exists (
      select 1 from jsonb_array_elements(p_items) i
      join public.products p on p.id = nullif(i->>'productId', '')::uuid
      where p.category_id::text = c.target_id
    ) then return 'scope_mismatch'; end if;
  end if;
  return 'ok';
end;
$function$;

-- Checkout preview: same rules the order trigger applies, without saving anything.
create or replace function public.validate_coupon(
  p_code text,
  p_store_id uuid,
  p_items jsonb,
  p_buyer_id uuid default null,
  p_phone text default null
) returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  c public.coupons;
  v_item jsonb;
  v_pid uuid;
  v_vid uuid;
  v_qty int;
  v_orig numeric;
  v_eff numeric;
  v_sub_orig numeric := 0;
  v_sub_eff numeric := 0;
  v_check text;
  v_coupon_disc numeric;
  v_offer_saving numeric;
begin
  select * into c from public.coupons where lower(code) = lower(trim(p_code));
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'invalid_code');
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pid := nullif(v_item->>'productId', '')::uuid;
    v_vid := nullif(v_item->>'variantId', '')::uuid;
    v_qty := greatest(coalesce(nullif(v_item->>'quantity', '')::int, 1), 1);
    if v_pid is null then
      return jsonb_build_object('ok', false, 'reason', 'items_invalid');
    end if;
    select p.price,
           public.product_effective_price(p.price, p.sale_price, p.sale_starts_at, p.sale_ends_at)
      into v_orig, v_eff
      from public.products p where p.id = v_pid;
    if not found then
      return jsonb_build_object('ok', false, 'reason', 'items_invalid');
    end if;
    if v_vid is not null then
      select coalesce(v.price, v_orig), coalesce(v.price, v_eff)
        into v_orig, v_eff
        from public.product_variants v where v.id = v_vid and v.product_id = v_pid;
      if not found then
        return jsonb_build_object('ok', false, 'reason', 'items_invalid');
      end if;
    end if;
    v_sub_orig := v_sub_orig + v_orig * v_qty;
    v_sub_eff := v_sub_eff + v_eff * v_qty;
  end loop;

  v_check := public.coupon_check(c, p_store_id, v_sub_orig, p_items, p_buyer_id, p_phone);
  if v_check <> 'ok' then
    return jsonb_build_object('ok', false, 'reason', v_check);
  end if;

  v_coupon_disc := public.coupon_discount_amount(c, v_sub_orig);
  v_offer_saving := v_sub_orig - v_sub_eff;

  -- No stacking: the buyer gets the stronger of the coupon and the sale offers.
  return jsonb_build_object(
    'ok', true,
    'code', c.code,
    'discount_amount', greatest(v_coupon_disc, v_offer_saving),
    'coupon_discount', v_coupon_disc,
    'offer_saving', v_offer_saving,
    'subtotal', v_sub_orig
  );
end;
$function$;

create or replace function public.orders_validate_insert()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_row record;
  v_p record;
  v_items jsonb := '[]'::jsonb;
  v_pid uuid;
  v_vid uuid;
  v_qty integer;
  v_price numeric;
  v_eff numeric;
  v_color text;
  v_size text;
  v_has_variants boolean;
  v_sub_orig numeric := 0;
  v_sub_eff numeric := 0;
  v_fee numeric := null;
  v_store_fees jsonb;
  v_store_name text;
  v_min_order numeric;
  v_free_above numeric;
  v_coupon public.coupons;
  v_coupon_code text;
  v_check text;
  v_coupon_disc numeric := 0;
  v_offer_saving numeric := 0;
  v_discount numeric := 0;
begin
  -- Spam guard: 10 orders per phone per hour (covers guest checkout).
  if not public.check_rate_limit('order:' || regexp_replace(coalesce(new.customer_phone, ''), '\D', '', 'g'), 10, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  if jsonb_typeof(new.items) is distinct from 'array' or jsonb_array_length(new.items) = 0 then
    raise exception 'items_invalid' using errcode = 'P0001';
  end if;

  select s.delivery_fees, s.name, s.min_order_amount, s.free_delivery_above
    into v_store_fees, v_store_name, v_min_order, v_free_above
  from public.stores s where s.id = new.store_id and s.status = 'approved';
  if not found then
    raise exception 'store_unavailable' using errcode = 'P0001';
  end if;

  -- Sorted by product id so concurrent orders lock products in the same order (no deadlock).
  for v_row in
    select t.ord, t.item
    from jsonb_array_elements(new.items) with ordinality as t(item, ord)
    order by nullif(t.item->>'productId', ''), nullif(t.item->>'variantId', ''), t.ord
  loop
    begin
      v_pid := nullif(v_row.item->>'productId', '')::uuid;
      v_vid := nullif(v_row.item->>'variantId', '')::uuid;
      v_qty := coalesce(nullif(v_row.item->>'quantity', '')::integer, 1);
    exception when others then
      raise exception 'items_invalid' using errcode = 'P0001';
    end;
    if v_pid is null or v_qty < 1 or v_qty > 99 then
      raise exception 'quantity_invalid' using errcode = 'P0001';
    end if;

    select exists (select 1 from public.product_variants v where v.product_id = v_pid)
      into v_has_variants;

    if v_has_variants then
      if v_vid is null then
        raise exception 'variant_required' using errcode = 'P0001';
      end if;

      -- Atomic check + deduct on the variant row; price comes from the variant, else the product.
      update public.product_variants v
         set stock = v.stock - v_qty
        from public.products p
       where v.id = v_vid
         and v.product_id = v_pid
         and p.id = v_pid
         and p.store_id = new.store_id
         and p.archived = false
         and p.available = true
         and p.paused_by_plan = false
         and v.stock >= v_qty
      returning coalesce(v.price, p.price),
                coalesce(v.price, public.product_effective_price(p.price, p.sale_price, p.sale_starts_at, p.sale_ends_at)),
                v.color, v.size
        into v_price, v_eff, v_color, v_size;

      if not found then
        select p.name, p.store_id, p.archived, p.available, p.paused_by_plan into v_p
          from public.products p where p.id = v_pid;
        if not found then
          raise exception 'unknown_product' using errcode = 'P0001';
        elsif v_p.store_id is distinct from new.store_id then
          raise exception 'product_store_mismatch' using errcode = 'P0001';
        elsif v_p.archived or not v_p.available or v_p.paused_by_plan then
          raise exception 'product_unavailable' using errcode = 'P0001', detail = v_p.name;
        elsif not exists (select 1 from public.product_variants v where v.id = v_vid and v.product_id = v_pid) then
          raise exception 'unknown_variant' using errcode = 'P0001', detail = v_p.name;
        else
          raise exception 'out_of_stock' using errcode = 'P0001', detail = v_p.name;
        end if;
      end if;

      -- Rewrite price and the chosen color/size from the database (original price; the
      -- sale/coupon saving is the order-level discount so the lines stay explainable).
      v_items := v_items || jsonb_build_array(jsonb_build_object('ord', v_row.ord, 'item',
        jsonb_set(jsonb_set(jsonb_set(v_row.item, '{price}', to_jsonb(v_price), true),
                            '{selectedColor}', to_jsonb(v_color), true),
                            '{selectedSize}', to_jsonb(v_size), true)));
      v_sub_orig := v_sub_orig + v_price * v_qty;
      v_sub_eff := v_sub_eff + v_eff * v_qty;
    else
      -- Legacy path: product without variants.
      update public.products p
         set stock = p.stock - v_qty
       where p.id = v_pid
         and p.store_id = new.store_id
         and p.archived = false
         and p.available = true
         and p.paused_by_plan = false
         and p.stock >= v_qty
      returning p.price,
                public.product_effective_price(p.price, p.sale_price, p.sale_starts_at, p.sale_ends_at)
        into v_price, v_eff;

      if not found then
        select p.name, p.store_id, p.archived, p.available, p.paused_by_plan, p.stock into v_p
          from public.products p where p.id = v_pid;
        if not found then
          raise exception 'unknown_product' using errcode = 'P0001';
        elsif v_p.store_id is distinct from new.store_id then
          raise exception 'product_store_mismatch' using errcode = 'P0001';
        elsif v_p.archived or not v_p.available or v_p.paused_by_plan then
          raise exception 'product_unavailable' using errcode = 'P0001', detail = v_p.name;
        else
          raise exception 'out_of_stock' using errcode = 'P0001', detail = v_p.name;
        end if;
      end if;

      v_items := v_items || jsonb_build_array(jsonb_build_object('ord', v_row.ord, 'item', jsonb_set(v_row.item, '{price}', to_jsonb(v_price), true)));
      v_sub_orig := v_sub_orig + v_price * v_qty;
      v_sub_eff := v_sub_eff + v_eff * v_qty;
    end if;
  end loop;

  select coalesce(jsonb_agg(x->'item' order by (x->>'ord')::int), '[]'::jsonb) into v_items
  from jsonb_array_elements(v_items) x;

  -- Minimum order is judged on the selling (effective) subtotal.
  if v_min_order is not null and v_sub_eff < v_min_order then
    raise exception 'below_min_order' using errcode = 'P0001', detail = v_min_order::text;
  end if;

  -- Delivery fee from the store's own fee table for the region, when set.
  -- Free delivery is judged on the ORIGINAL subtotal: a coupon must never grant it.
  if v_store_fees ? new.region then
    v_fee := (v_store_fees ->> new.region)::numeric;
    if v_free_above is not null and v_sub_orig >= v_free_above then
      v_fee := 0;
    end if;
  end if;

  -- Coupon: validated and priced here, never in the browser.
  v_coupon_code := nullif(trim(coalesce(new.coupon_code, '')), '');
  if v_coupon_code is not null then
    select * into v_coupon from public.coupons where lower(code) = lower(v_coupon_code) for update;
    if not found then
      raise exception 'invalid_coupon' using errcode = 'P0001';
    end if;
    v_check := public.coupon_check(v_coupon, new.store_id, v_sub_orig, new.items, new.buyer_id, new.customer_phone);
    if v_check <> 'ok' then
      raise exception 'coupon_not_valid' using errcode = 'P0001', detail = v_check;
    end if;
    v_coupon_disc := public.coupon_discount_amount(v_coupon, v_sub_orig);
  end if;

  -- No stacking: the stronger of coupon vs scheduled-offer saving applies.
  v_offer_saving := v_sub_orig - v_sub_eff;
  v_discount := greatest(v_coupon_disc, v_offer_saving);

  new.items := v_items;
  new.subtotal := v_sub_orig;
  new.discount_amount := v_discount;
  new.delivery_fee := v_fee;
  new.total := v_sub_orig - v_discount + coalesce(v_fee, 0);
  new.store_name := v_store_name;
  new.coupon_code := case when v_coupon_code is not null then v_coupon.code else null end;
  new.stock_deducted := true;
  new.stock_restored := false;
  return new;
end;
$function$;

-- Coupon use is recorded AFTER the order row exists (a BEFORE trigger cannot satisfy
-- the redemption's foreign key). usage_count moves with the redemption.
create or replace function public.orders_record_coupon()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_coupon public.coupons;
begin
  if new.coupon_code is null then
    return new;
  end if;
  select * into v_coupon from public.coupons where id = (
    select id from public.coupons where lower(code) = lower(new.coupon_code)
  ) for update;
  if not found then
    return new;
  end if;
  insert into public.coupon_redemptions (coupon_id, order_id, store_id, buyer_id, customer_phone, discount_amount)
  values (v_coupon.id, new.id, new.store_id, new.buyer_id, new.customer_phone,
          public.coupon_discount_amount(v_coupon, new.subtotal))
  on conflict (order_id) do nothing;
  update public.coupons set usage_count = usage_count + 1 where id = v_coupon.id;
  return new;
end;
$function$;

drop trigger if exists trg_orders_record_coupon on public.orders;
create trigger trg_orders_record_coupon after insert on public.orders
  for each row execute function public.orders_record_coupon();

create or replace function public.orders_restock()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_item jsonb;
  v_pid uuid;
  v_vid uuid;
  v_qty integer;
  v_closed text[] := array['rejected', 'cancelled'];
begin
  if new.status = old.status or not old.stock_deducted then
    return new;
  end if;

  if new.status = any (v_closed) and not (old.status = any (v_closed)) and not old.stock_restored then
    -- Order closed without delivery: give the pieces back once, and free the coupon use once.
    for v_item in select * from jsonb_array_elements(old.items) loop
      v_pid := nullif(v_item->>'productId', '')::uuid;
      v_vid := nullif(v_item->>'variantId', '')::uuid;
      v_qty := coalesce(nullif(v_item->>'quantity', '')::integer, 1);
      if v_qty > 0 then
        if v_vid is not null then
          update public.product_variants set stock = stock + v_qty where id = v_vid;
        elsif v_pid is not null then
          update public.products set stock = stock + v_qty where id = v_pid;
        end if;
      end if;
    end loop;
    update public.coupons c set usage_count = greatest(c.usage_count - 1, 0)
    from public.coupon_redemptions r
    where r.order_id = old.id and r.coupon_id = c.id;
    delete from public.coupon_redemptions where order_id = old.id;
    new.stock_restored := true;
  elsif old.status = any (v_closed) and not (new.status = any (v_closed)) and old.stock_restored then
    -- Order re-opened: take the pieces again, only if they are still available.
    for v_item in select * from jsonb_array_elements(old.items) loop
      v_pid := nullif(v_item->>'productId', '')::uuid;
      v_vid := nullif(v_item->>'variantId', '')::uuid;
      v_qty := coalesce(nullif(v_item->>'quantity', '')::integer, 1);
      if v_qty > 0 then
        if v_vid is not null then
          update public.product_variants set stock = stock - v_qty where id = v_vid and stock >= v_qty;
        elsif v_pid is not null then
          update public.products set stock = stock - v_qty where id = v_pid and stock >= v_qty;
        end if;
        if not found then
          raise exception 'out_of_stock' using errcode = 'P0001';
        end if;
      end if;
    end loop;
    new.stock_restored := false;
  end if;
  return new;
end;
$function$;
