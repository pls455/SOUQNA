-- Tamper-proof sales count. Additive: new table, new functions, new triggers. No existing column or policy changes.
-- Only completed orders count. The ledger is written by a SECURITY DEFINER trigger on real status changes;
-- nobody (anon, buyer, merchant) can write it directly. Clients read totals through get_product_sales().

create table if not exists public.product_sales (
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null,
  store_id uuid not null,
  quantity integer not null check (quantity > 0),
  counted boolean not null default true,      -- false = voided (order left "completed") or excluded
  exclude_reason text,                         -- 'self_order' when the buyer is the store's own owner/staff/phone
  counted_at timestamptz not null default now(),
  primary key (order_id, product_id)
);
create index if not exists product_sales_product_idx on public.product_sales (product_id) where counted;
alter table public.product_sales enable row level security;
revoke all on public.product_sales from anon, authenticated;

-- Freeze order facts that decide what a sale is. The app only ever updates status, timeline and internal_note.
create or replace function public.orders_freeze_sale_facts()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') and not public.is_platform_admin() then
    if new.items is distinct from old.items or new.store_id is distinct from old.store_id
       or new.buyer_id is distinct from old.buyer_id or new.customer_phone is distinct from old.customer_phone then
      raise exception 'order_facts_locked' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_orders_freeze_sale_facts on public.orders;
create trigger trg_orders_freeze_sale_facts before update of items, store_id, buyer_id, customer_phone
  on public.orders for each row execute function public.orders_freeze_sale_facts();

create or replace function public.orders_sales_ledger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_store record;
  v_self boolean := false;
  v_phone text;
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    select s.owner_id, s.phone into v_store from public.stores s where s.id = new.store_id;
    v_phone := regexp_replace(coalesce(new.customer_phone, ''), '\D', '', 'g');
    v_self := (new.buyer_id is not null and (
                 new.buyer_id = v_store.owner_id
                 or exists (select 1 from public.staff_members sm where sm.store_id = new.store_id and sm.user_id = new.buyer_id)))
              or (length(v_phone) >= 7 and right(v_phone, 9) = right(regexp_replace(coalesce(v_store.phone, ''), '\D', '', 'g'), 9));
    insert into public.product_sales (order_id, product_id, store_id, quantity, counted, exclude_reason)
    select new.id, pid, new.store_id, least(sum(q), 99), not v_self, case when v_self then 'self_order' end
    from (
      select nullif(i.elem ->> 'productId', '')::uuid as pid,
             greatest(coalesce(nullif(i.elem ->> 'quantity', '')::int, 1), 1) as q
      from jsonb_array_elements(new.items) as i(elem)
    ) x
    where pid is not null and exists (select 1 from public.products p where p.id = x.pid and p.store_id = new.store_id)
    group by pid
    on conflict (order_id, product_id) do update
      set counted = excluded.counted, exclude_reason = excluded.exclude_reason, counted_at = now();
  elsif old.status = 'completed' and new.status is distinct from 'completed' then
    -- Cancelled / rejected / re-opened after delivery: the sale no longer counts.
    update public.product_sales set counted = false, exclude_reason = coalesce(exclude_reason, 'reverted')
    where order_id = new.id;
  end if;
  return new;
end $$;
revoke all on function public.orders_sales_ledger() from public, anon, authenticated;
drop trigger if exists trg_orders_sales_ledger on public.orders;
create trigger trg_orders_sales_ledger after update of status on public.orders
  for each row execute function public.orders_sales_ledger();

-- Backfill from orders already completed (one-time, same rules).
insert into public.product_sales (order_id, product_id, store_id, quantity, counted, exclude_reason)
select o.id, x.pid, o.store_id, least(sum(x.q), 99), true, null
from public.orders o
cross join lateral (
  select nullif(i.elem ->> 'productId', '')::uuid as pid, greatest(coalesce(nullif(i.elem ->> 'quantity', '')::int, 1), 1) as q
  from jsonb_array_elements(o.items) as i(elem)
) x
join public.stores s on s.id = o.store_id
where o.status = 'completed' and x.pid is not null
  and exists (select 1 from public.products p where p.id = x.pid and p.store_id = o.store_id)
  and not ((o.buyer_id is not null and o.buyer_id = s.owner_id)
           or (length(regexp_replace(coalesce(o.customer_phone,''),'\D','','g')) >= 7
               and right(regexp_replace(coalesce(o.customer_phone,''),'\D','','g'), 9) = right(regexp_replace(coalesce(s.phone,''),'\D','','g'), 9)))
group by o.id, x.pid, o.store_id
on conflict do nothing;

-- Public read: totals only, for products the public can already see.
create or replace function public.get_product_sales()
returns table (product_id uuid, sold bigint)
language sql stable security definer set search_path = public as $$
  select ps.product_id, sum(ps.quantity)::bigint
  from public.product_sales ps
  join public.products p on p.id = ps.product_id and p.archived = false and p.paused_by_plan = false
  join public.stores s on s.id = p.store_id and s.status = 'approved'
  where ps.counted
  group by ps.product_id
$$;
revoke all on function public.get_product_sales() from public;
grant execute on function public.get_product_sales() to anon, authenticated;
