-- Real store ratings: only buyers with a completed order can rate a store,
-- one rating per order. Aggregates (stores.rating, stores.review_count) are
-- maintained by the submit_store_rating RPC.

create table if not exists public.store_ratings (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '',
  customer_phone text,
  created_at timestamptz not null default now()
);

create index if not exists store_ratings_store_idx on public.store_ratings(store_id);

alter table public.store_ratings enable row level security;

-- Ratings are public to read; writes happen only through the RPC below.
drop policy if exists store_ratings_select_all on public.store_ratings;
create policy store_ratings_select_all on public.store_ratings
  for select using (true);

create or replace function public.submit_store_rating(
  p_order_id uuid,
  p_rating integer,
  p_comment text default '',
  p_customer_phone text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_avg numeric(3,1);
  v_count integer;
begin
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    return json_build_object('ok', false, 'error', 'invalid_rating');
  end if;

  select * into v_order from public.orders where id = p_order_id;
  if not found then
    return json_build_object('ok', false, 'error', 'order_not_found');
  end if;

  if v_order.status <> 'completed' then
    return json_build_object('ok', false, 'error', 'order_not_completed');
  end if;

  -- Verify the rater is the actual buyer: account orders by user id,
  -- guest orders by matching phone number (digits only).
  if v_order.buyer_id is not null then
    if auth.uid() is distinct from v_order.buyer_id then
      return json_build_object('ok', false, 'error', 'not_buyer');
    end if;
  else
    if p_customer_phone is null
       or regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g')
          <> regexp_replace(coalesce(v_order.customer_phone, ''), '\D', '', 'g')
       or length(regexp_replace(coalesce(v_order.customer_phone, ''), '\D', '', 'g')) < 6 then
      return json_build_object('ok', false, 'error', 'not_buyer');
    end if;
  end if;

  if exists (select 1 from public.store_ratings where order_id = p_order_id) then
    return json_build_object('ok', false, 'error', 'already_rated');
  end if;

  insert into public.store_ratings (order_id, store_id, rating, comment, customer_phone)
  values (p_order_id, v_order.store_id, p_rating, left(coalesce(p_comment, ''), 500), v_order.customer_phone);

  select coalesce(round(avg(rating), 1), 0), count(*)
    into v_avg, v_count
    from public.store_ratings
   where store_id = v_order.store_id;

  update public.stores
     set rating = v_avg, review_count = v_count
   where id = v_order.store_id;

  return json_build_object('ok', true, 'rating', v_avg, 'review_count', v_count);
end;
$$;

grant execute on function public.submit_store_rating(uuid, integer, text, text) to anon, authenticated;
