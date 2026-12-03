-- Phase 2: product variants, per-color images and low-stock alerts.
--  * product_variants: independent color x size rows with their own stock,
--    optional price override (null = product price) and optional alert threshold
--  * products.color_images: {"color": [image urls]} shown when the buyer picks that color
--  * products.low_stock_threshold: product-level default (variant threshold wins, then 3)
--  * orders_validate_insert: an item whose product has variants must name variantId;
--    stock is deducted from the variant row (atomic, same locking as Phase 1) and the
--    price is rewritten from the variant/product, never from the browser
--  * orders_restock: variant stock is returned/rededucted exactly like product stock
--  * notify_low_stock: one in-app notification to the store owner when stock crosses
--    the threshold downward (edits and order deductions both count)
-- Existing products keep working unchanged: no variants rows = the legacy product.stock path.
-- Rollback: drop trigger trg_variants_low_stock on public.product_variants;
--   drop trigger trg_products_low_stock on public.products;
--   drop function public.notify_low_stock();
--   restore orders_validate_insert/orders_restock from 20261203210000_order_stock_integrity.sql;
--   drop table public.product_variants;
--   alter table public.products drop column color_images, drop column low_stock_threshold;

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  color text not null default '',
  size text not null default '',
  price numeric(10,2),
  stock integer not null default 0 check (stock >= 0),
  low_stock_threshold integer,
  created_at timestamptz not null default now()
);
create unique index if not exists product_variants_unique on public.product_variants (product_id, color, size);
create index if not exists product_variants_product_idx on public.product_variants (product_id);

alter table public.products add column if not exists color_images jsonb not null default '{}'::jsonb;
alter table public.products add column if not exists low_stock_threshold integer;

alter table public.product_variants enable row level security;

drop policy if exists "Public read variants of active products" on public.product_variants;
create policy "Public read variants of active products" on public.product_variants
  for select using (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and p.archived = false
        and p.paused_by_plan = false
        and exists (select 1 from public.stores s where s.id = p.store_id and s.status = 'approved')
    )
  );

drop policy if exists "Store members manage own variants" on public.product_variants;
create policy "Store members manage own variants" on public.product_variants
  for all using (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and (public.is_store_owner(p.store_id) or public.store_staff_can(p.store_id, 'manageProducts'))
    )
  ) with check (
    exists (
      select 1 from public.products p
      where p.id = product_id
        and (public.is_store_owner(p.store_id) or public.store_staff_can(p.store_id, 'manageProducts'))
    )
  );

grant select on public.product_variants to anon, authenticated;
grant insert, update, delete on public.product_variants to authenticated;

-- Effective threshold for one stock row: variant value, else product value, else 3.
create or replace function public.notify_low_stock()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_threshold int;
  v_owner uuid;
  v_product_name text;
  v_store_id uuid;
  v_label text;
begin
  if TG_TABLE_NAME = 'product_variants' then
    select coalesce(new.low_stock_threshold, p.low_stock_threshold, 3),
           p.name, p.store_id
      into v_threshold, v_product_name, v_store_id
      from public.products p where p.id = new.product_id;
    v_label := v_product_name || coalesce(
      ' (' || nullif(concat_ws(' · ', nullif(new.color, ''), nullif(new.size, '')), '') || ')', '');
  else
    -- Plain products only: a product with variants alerts per variant instead.
    if exists (select 1 from public.product_variants v where v.product_id = new.id) then
      return new;
    end if;
    v_threshold := coalesce(new.low_stock_threshold, 3);
    v_product_name := new.name;
    v_store_id := new.store_id;
    v_label := new.name;
  end if;

  if v_threshold is null or not (old.stock > v_threshold and new.stock <= v_threshold) then
    return new;
  end if;

  select owner_id into v_owner from public.stores where id = v_store_id;
  perform public.create_notification(
    v_owner,
    'stock_low',
    case when new.stock <= 0 then 'نفد مخزون منتج' else 'تنبيه: مخزون منخفض' end,
    case when new.stock <= 0
      then 'نفد مخزون ' || v_label || '. حدّث الكمية ليظهر متاحاً للزبائن.'
      else 'مخزون ' || v_label || ' وصل إلى ' || new.stock || ' قطعة (حد التنبيه ' || v_threshold || ').'
    end,
    jsonb_build_object('store_id', v_store_id, 'stock', new.stock, 'threshold', v_threshold)
  );
  return new;
end;
$function$;

drop trigger if exists trg_products_low_stock on public.products;
create trigger trg_products_low_stock after update of stock on public.products
  for each row execute function public.notify_low_stock();

drop trigger if exists trg_variants_low_stock on public.product_variants;
create trigger trg_variants_low_stock after update of stock on public.product_variants
  for each row execute function public.notify_low_stock();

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
  v_color text;
  v_size text;
  v_has_variants boolean;
  v_sub numeric := 0;
  v_fee numeric := null;
  v_store_fees jsonb;
  v_store_name text;
begin
  -- Spam guard: 10 orders per phone per hour (covers guest checkout).
  if not public.check_rate_limit('order:' || regexp_replace(coalesce(new.customer_phone, ''), '\D', '', 'g'), 10, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  if jsonb_typeof(new.items) is distinct from 'array' or jsonb_array_length(new.items) = 0 then
    raise exception 'items_invalid' using errcode = 'P0001';
  end if;

  select s.delivery_fees, s.name into v_store_fees, v_store_name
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
      returning coalesce(v.price, p.price), v.color, v.size
        into v_price, v_color, v_size;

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

      -- Rewrite price and the chosen color/size from the database.
      v_items := v_items || jsonb_build_array(jsonb_build_object('ord', v_row.ord, 'item',
        jsonb_set(jsonb_set(jsonb_set(v_row.item, '{price}', to_jsonb(v_price), true),
                            '{selectedColor}', to_jsonb(v_color), true),
                            '{selectedSize}', to_jsonb(v_size), true)));
      v_sub := v_sub + v_price * v_qty;
    else
      -- Legacy path: product without variants, unchanged from Phase 1.
      update public.products p
         set stock = p.stock - v_qty
       where p.id = v_pid
         and p.store_id = new.store_id
         and p.archived = false
         and p.available = true
         and p.paused_by_plan = false
         and p.stock >= v_qty
      returning p.price into v_price;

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
      v_sub := v_sub + v_price * v_qty;
    end if;
  end loop;

  select coalesce(jsonb_agg(x->'item' order by (x->>'ord')::int), '[]'::jsonb) into v_items
  from jsonb_array_elements(v_items) x;

  -- Delivery fee from the store's own fee table for the region, when set.
  -- A region without a fee stays null: the app shows "fee agreed with the store".
  if v_store_fees ? new.region then
    v_fee := (v_store_fees ->> new.region)::numeric;
  end if;

  new.items := v_items;
  new.subtotal := v_sub;
  new.delivery_fee := v_fee;
  new.total := v_sub + coalesce(v_fee, 0);
  new.store_name := v_store_name;
  new.stock_deducted := true;
  new.stock_restored := false;
  return new;
end;
$function$;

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
    -- Order closed without delivery: give the pieces back once.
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
