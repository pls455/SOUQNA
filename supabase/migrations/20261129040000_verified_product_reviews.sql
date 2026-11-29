-- Verified product reviews: a review must come from a completed order that
-- contains the product (guest orders verified by phone, account orders by
-- user id), one review per order+product. Aggregates on products are
-- maintained by the submit_product_review RPC. Existing rows keep
-- order_id = NULL and stay readable.

alter table public.product_reviews
  add column if not exists order_id uuid references public.orders(id) on delete set null;

create unique index if not exists product_reviews_order_product_idx
  on public.product_reviews(order_id, product_id)
  where order_id is not null;

-- Direct inserts are no longer accepted; reviews go through the RPC.
drop policy if exists "Authenticated write reviews" on public.product_reviews;

create or replace function public.submit_product_review(
  p_order_id uuid,
  p_product_id uuid,
  p_rating integer,
  p_comment text,
  p_author text default '',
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

  -- The product must belong to the order's store and appear in its items.
  if not exists (select 1 from public.products where id = p_product_id and store_id = v_order.store_id) then
    return json_build_object('ok', false, 'error', 'product_not_in_order');
  end if;
  if not exists (
    select 1 from jsonb_array_elements(coalesce(v_order.items, '[]'::jsonb)) it
    where it->>'productId' = p_product_id::text
  ) then
    return json_build_object('ok', false, 'error', 'product_not_in_order');
  end if;

  if exists (
    select 1 from public.product_reviews
    where order_id = p_order_id and product_id = p_product_id
  ) then
    return json_build_object('ok', false, 'error', 'already_reviewed');
  end if;

  insert into public.product_reviews (product_id, order_id, user_id, author, rating, comment)
  values (
    p_product_id,
    p_order_id,
    v_order.buyer_id,
    left(coalesce(nullif(p_author, ''), v_order.customer_name, 'مشتري من سوقنا'), 80),
    p_rating,
    left(coalesce(p_comment, ''), 500)
  );

  select coalesce(round(avg(rating), 1), 0), count(*)
    into v_avg, v_count
    from public.product_reviews
   where product_id = p_product_id;

  update public.products
     set rating = v_avg, review_count = v_count
   where id = p_product_id;

  return json_build_object('ok', true, 'rating', v_avg, 'review_count', v_count);
end;
$$;

grant execute on function public.submit_product_review(uuid, uuid, integer, text, text, text) to anon, authenticated;
