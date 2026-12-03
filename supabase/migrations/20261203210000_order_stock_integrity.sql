-- Phase 1: order integrity and stock.
--  * stock is checked and deducted atomically when the order row is inserted
--    (conditional UPDATE takes the product row lock, so two orders for the last piece cannot both win)
--  * a product that is unavailable, archived or paused by the plan cannot be ordered
--  * quantity per line must be 1..99
--  * client_request_id (unique) makes a retried order idempotent
--  * stock is returned exactly once when an order becomes rejected/cancelled, and taken again
--    (with a stock check) if the order is re-opened
-- Existing orders are untouched: they never deducted stock, so stock_deducted stays false and they never restore.
-- Rollback: drop trigger trg_orders_restock on public.orders; drop function public.orders_restock();
--   alter table public.orders drop column client_request_id, drop column stock_deducted, drop column stock_restored;
--   and restore the previous orders_validate_insert() from migration history (price rewrite + delivery fee only).
alter table public.orders add column if not exists client_request_id text;
alter table public.orders add column if not exists stock_deducted boolean not null default false;
alter table public.orders add column if not exists stock_restored boolean not null default false;
create unique index if not exists orders_client_request_id_key on public.orders (client_request_id) where client_request_id is not null;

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
  v_qty integer;
  v_price numeric;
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
    order by nullif(t.item->>'productId', ''), t.ord
  loop
    begin
      v_pid := nullif(v_row.item->>'productId', '')::uuid;
      v_qty := coalesce(nullif(v_row.item->>'quantity', '')::integer, 1);
    exception when others then
      raise exception 'items_invalid' using errcode = 'P0001';
    end;
    if v_pid is null or v_qty < 1 or v_qty > 99 then
      raise exception 'quantity_invalid' using errcode = 'P0001';
    end if;

    -- Atomic check + deduct: takes the row lock; a concurrent order waits and re-checks.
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

    -- Rewrite the item's price from the database; keep client display fields.
    v_items := v_items || jsonb_build_array(jsonb_build_object('ord', v_row.ord, 'item', jsonb_set(v_row.item, '{price}', to_jsonb(v_price), true)));
    v_sub := v_sub + v_price * v_qty;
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
      v_qty := coalesce(nullif(v_item->>'quantity', '')::integer, 1);
      if v_pid is not null and v_qty > 0 then
        update public.products set stock = stock + v_qty where id = v_pid;
      end if;
    end loop;
    new.stock_restored := true;
  elsif old.status = any (v_closed) and not (new.status = any (v_closed)) and old.stock_restored then
    -- Order re-opened: take the pieces again, only if they are still available.
    for v_item in select * from jsonb_array_elements(old.items) loop
      v_pid := nullif(v_item->>'productId', '')::uuid;
      v_qty := coalesce(nullif(v_item->>'quantity', '')::integer, 1);
      if v_pid is not null and v_qty > 0 then
        update public.products set stock = stock - v_qty where id = v_pid and stock >= v_qty;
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

drop trigger if exists trg_orders_restock on public.orders;
create trigger trg_orders_restock before update of status on public.orders
  for each row execute function public.orders_restock();
