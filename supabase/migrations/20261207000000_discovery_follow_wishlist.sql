-- Phase 6: discovery signals, store follows, account-synced wishlist.
--  * products.sold_count: units from COMPLETED orders, maintained by a trigger
--    (increment on transition to completed, decrement if a completed order is
--    later cancelled/rejected). Backfilled from existing orders. Powers the
--    "الأكثر مبيعاً" sort and suggestions.
--  * store_follows: signed-in buyers follow stores; stores.followers_count is
--    trigger-maintained and publicly readable (added to the column grant).
--  * wishlist_items: the buyer's favorites synced to their account. Guests
--    keep using the browser-local list; nothing is written for them.
-- Rollback: drop table public.wishlist_items, public.store_follows;
--   alter table public.products drop column sold_count;
--   alter table public.stores drop column followers_count;
--   drop function public.orders_sold_count_delta(), public.store_follows_count_delta().

alter table public.products add column if not exists sold_count integer not null default 0;
alter table public.stores add column if not exists followers_count integer not null default 0;
grant select (followers_count) on public.stores to anon, authenticated;

-- Backfill sold counts from existing completed orders.
update public.products p
set sold_count = coalesce((
  select sum((i.elem ->> 'quantity')::int)
  from public.orders o
  cross join lateral jsonb_array_elements(o.items) as i(elem)
  where o.status = 'completed'
    and i.elem ->> 'productId' = p.id::text
), 0);

create or replace function public.orders_sold_count_delta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status is distinct from 'completed' and new.status = 'completed' then
    update public.products p
    set sold_count = p.sold_count + coalesce((
      select sum((i.elem ->> 'quantity')::int)
      from jsonb_array_elements(new.items) as i(elem)
      where i.elem ->> 'productId' = p.id::text
    ), 0)
    where p.id in (
      select nullif(i.elem ->> 'productId', '')::uuid
      from jsonb_array_elements(new.items) as i(elem)
    );
  elsif old.status = 'completed' and new.status in ('cancelled', 'rejected') then
    update public.products p
    set sold_count = greatest(0, p.sold_count - coalesce((
      select sum((i.elem ->> 'quantity')::int)
      from jsonb_array_elements(old.items) as i(elem)
      where i.elem ->> 'productId' = p.id::text
    ), 0))
    where p.id in (
      select nullif(i.elem ->> 'productId', '')::uuid
      from jsonb_array_elements(old.items) as i(elem)
    );
  end if;
  return new;
end;
$$;
drop trigger if exists orders_sold_count on public.orders;
create trigger orders_sold_count
  after update of status on public.orders
  for each row execute function public.orders_sold_count_delta();

create table if not exists public.store_follows (
  buyer_id uuid not null,
  store_id uuid not null references public.stores(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (buyer_id, store_id)
);
alter table public.store_follows enable row level security;
drop policy if exists "Buyers manage own follows" on public.store_follows;
create policy "Buyers manage own follows" on public.store_follows
  for all using (buyer_id = auth.uid()) with check (buyer_id = auth.uid());
drop policy if exists "Store members read follows" on public.store_follows;
create policy "Store members read follows" on public.store_follows
  for select using (public.is_store_member(store_id) or public.is_platform_admin());
grant select, insert, delete on public.store_follows to authenticated;

create or replace function public.store_follows_count_delta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.stores set followers_count = followers_count + 1 where id = new.store_id;
    return new;
  else
    update public.stores set followers_count = greatest(0, followers_count - 1) where id = old.store_id;
    return old;
  end if;
end;
$$;
drop trigger if exists store_follows_count on public.store_follows;
create trigger store_follows_count
  after insert or delete on public.store_follows
  for each row execute function public.store_follows_count_delta();

create table if not exists public.wishlist_items (
  buyer_id uuid not null,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (buyer_id, product_id)
);
alter table public.wishlist_items enable row level security;
drop policy if exists "Buyers manage own wishlist" on public.wishlist_items;
create policy "Buyers manage own wishlist" on public.wishlist_items
  for all using (buyer_id = auth.uid()) with check (buyer_id = auth.uid());
grant select, insert, delete on public.wishlist_items to authenticated;
