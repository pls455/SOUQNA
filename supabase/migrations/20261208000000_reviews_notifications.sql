-- Phase 7: reviews & notifications
--  * product_reviews: merchant reply (merchant_reply, merchant_reply_at) and images
--  * store members may add/update only the reply fields; platform admins may delete reviews
--  * content_reports accepts target_type 'review'
--  * notification_preferences per user; create_notification honours them
--  * follower notifications: new product from a followed store, new offer
--  * wishlist notifications: price drop, deduplicated per user/product/type per 24h

-- ---------------------------------------------------------------------------
-- 1) Review replies + images
-- ---------------------------------------------------------------------------
alter table public.product_reviews add column if not exists merchant_reply text;
alter table public.product_reviews add column if not exists merchant_reply_at timestamptz;
alter table public.product_reviews add column if not exists images text[] not null default '{}';

-- Guard: non-admins may only change the reply columns on a review.
create or replace function public.product_reviews_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_platform_admin() then
    return new;
  end if;
  if new.product_id is distinct from old.product_id
     or new.user_id is distinct from old.user_id
     or new.author is distinct from old.author
     or new.rating is distinct from old.rating
     or new.comment is distinct from old.comment
     or new.images is distinct from old.images
     or new.created_at is distinct from old.created_at then
    raise exception 'Only the merchant reply can be updated on a review';
  end if;
  if new.merchant_reply is not null and btrim(new.merchant_reply) = '' then
    new.merchant_reply := null;
    new.merchant_reply_at := null;
  elsif new.merchant_reply is not null and old.merchant_reply is null then
    new.merchant_reply_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists product_reviews_guard_update on public.product_reviews;
create trigger product_reviews_guard_update
  before update on public.product_reviews
  for each row execute function public.product_reviews_guard_update();

-- Store members reply to reviews on their own products; admins delete.
drop policy if exists "Store members reply to reviews" on public.product_reviews;
create policy "Store members reply to reviews" on public.product_reviews
  for update
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and public.is_store_member(p.store_id)
    )
  )
  with check (
    exists (
      select 1 from public.products p
      where p.id = product_id and public.is_store_member(p.store_id)
    )
  );

drop policy if exists "Admins delete reviews" on public.product_reviews;
create policy "Admins delete reviews" on public.product_reviews
  for delete using (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- 2) Reporting a review
-- ---------------------------------------------------------------------------
alter table public.content_reports drop constraint if exists content_reports_target_type_check;
alter table public.content_reports
  add constraint content_reports_target_type_check
  check (target_type in ('product', 'store', 'review'));

-- ---------------------------------------------------------------------------
-- 3) Notification preferences
-- ---------------------------------------------------------------------------
create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  order_updates boolean not null default true,
  new_products boolean not null default true,
  offers boolean not null default true,
  price_drops boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;

drop policy if exists "Users read own notification prefs" on public.notification_preferences;
create policy "Users read own notification prefs" on public.notification_preferences
  for select using (auth.uid() = user_id);
drop policy if exists "Users insert own notification prefs" on public.notification_preferences;
create policy "Users insert own notification prefs" on public.notification_preferences
  for insert with check (auth.uid() = user_id);
drop policy if exists "Users update own notification prefs" on public.notification_preferences;
create policy "Users update own notification prefs" on public.notification_preferences
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Preference check helper: missing row means defaults (all on).
create or replace function public.notification_pref_allows(p_user_id uuid, p_type text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  prefs public.notification_preferences%rowtype;
begin
  select * into prefs from public.notification_preferences where user_id = p_user_id;
  if not found then
    return true;
  end if;
  if p_type in ('order_created', 'order_status', 'payment') then
    return prefs.order_updates;
  elsif p_type = 'new_product' then
    return prefs.new_products;
  elsif p_type = 'new_offer' then
    return prefs.offers;
  elsif p_type = 'price_drop' then
    return prefs.price_drops;
  end if;
  return true;
end;
$$;

-- Honour preferences + dedupe identical notifications within 24h.
create or replace function public.create_notification(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text default '',
  p_data jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null then
    return;
  end if;
  if not public.notification_pref_allows(p_user_id, p_type) then
    return;
  end if;
  if exists (
    select 1 from public.notifications
    where user_id = p_user_id
      and type = p_type
      and data = coalesce(p_data, '{}'::jsonb)
      and created_at > now() - interval '24 hours'
  ) then
    return;
  end if;
  insert into public.notifications (user_id, type, title, body, data)
  values (p_user_id, p_type, p_title, coalesce(p_body, ''), coalesce(p_data, '{}'::jsonb));
exception when foreign_key_violation then
  -- recipient profile missing; skip silently
  return;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4) Followed-store notifications: new product and new offer
-- ---------------------------------------------------------------------------
create or replace function public.notify_followers_new_product()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  store_rec record;
begin
  select name into store_rec from public.stores where id = new.store_id;
  insert into public.notifications (user_id, type, title, body, data)
  select sf.buyer_id,
         'new_product',
         'منتج جديد من ' || coalesce(store_rec.name, 'متجر تتابعه'),
         new.name,
         jsonb_build_object('product_id', new.id, 'store_id', new.store_id)
  from public.store_follows sf
  where sf.store_id = new.store_id
    and public.notification_pref_allows(sf.buyer_id, 'new_product');
  return new;
end;
$$;

drop trigger if exists products_notify_followers_insert on public.products;
create trigger products_notify_followers_insert
  after insert on public.products
  for each row
  when (new.archived = false and new.available = true)
  execute function public.notify_followers_new_product();

create or replace function public.notify_product_price_drop()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  old_eff numeric;
  new_eff numeric;
  store_rec record;
begin
  if new.price is not distinct from old.price
     and new.sale_price is not distinct from old.sale_price
     and new.sale_starts_at is not distinct from old.sale_starts_at
     and new.sale_ends_at is not distinct from old.sale_ends_at then
    return new;
  end if;
  old_eff := public.product_effective_price(old.price, old.sale_price, old.sale_starts_at, old.sale_ends_at);
  new_eff := public.product_effective_price(new.price, new.sale_price, new.sale_starts_at, new.sale_ends_at);
  if new_eff >= old_eff then
    return new;
  end if;
  select name into store_rec from public.stores where id = new.store_id;

  -- Offer started: the product now sells below its base price and did not before.
  if new_eff < new.price and old_eff >= old.price then
    insert into public.notifications (user_id, type, title, body, data)
    select distinct sf.buyer_id,
           'new_offer',
           'عرض جديد من ' || coalesce(store_rec.name, 'متجر تتابعه'),
           new.name || ' بسعر ' || new_eff::text || ' بدلاً من ' || new.price::text,
           jsonb_build_object('product_id', new.id, 'store_id', new.store_id)
    from public.store_follows sf
    where sf.store_id = new.store_id
      and public.notification_pref_allows(sf.buyer_id, 'new_offer')
      and not exists (
        select 1 from public.notifications n
        where n.user_id = sf.buyer_id and n.type = 'new_offer'
          and n.data ->> 'product_id' = new.id::text
          and n.created_at > now() - interval '24 hours'
      );
  end if;

  -- Price drop on wishlisted products (deduped inside 24h).
  insert into public.notifications (user_id, type, title, body, data)
  select distinct w.buyer_id,
         'price_drop',
         'انخفض سعر منتج في مفضلتك',
         new.name || ' بسعر ' || new_eff::text || ' بدلاً من ' || old_eff::text,
         jsonb_build_object('product_id', new.id, 'store_id', new.store_id)
  from public.wishlist_items w
  where w.product_id = new.id
    and public.notification_pref_allows(w.buyer_id, 'price_drops')
    and not exists (
      select 1 from public.notifications n
      where n.user_id = w.buyer_id and n.type = 'price_drop'
        and n.data ->> 'product_id' = new.id::text
        and n.created_at > now() - interval '24 hours'
    );
  return new;
end;
$$;

drop trigger if exists products_notify_price_drop on public.products;
create trigger products_notify_price_drop
  after update of price, sale_price, sale_starts_at, sale_ends_at on public.products
  for each row execute function public.notify_product_price_drop();

-- ---------------------------------------------------------------------------
-- 5) Review images through the verified-review RPC
-- ---------------------------------------------------------------------------
drop function if exists public.submit_product_review(uuid, uuid, integer, text, text, text);
create or replace function public.submit_product_review(
  p_order_id uuid,
  p_product_id uuid,
  p_rating integer,
  p_comment text,
  p_author text default '',
  p_customer_phone text default null,
  p_images text[] default '{}'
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

  insert into public.product_reviews (product_id, order_id, user_id, author, rating, comment, images)
  values (
    p_product_id,
    p_order_id,
    v_order.buyer_id,
    left(coalesce(nullif(p_author, ''), v_order.customer_name, 'مشتري من سوقنا'), 80),
    p_rating,
    left(coalesce(p_comment, ''), 500),
    coalesce(
      (select array_agg(left(u.img, 500)) from (select unnest(p_images) as img limit 3) u),
      '{}'::text[]
    )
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

grant execute on function public.submit_product_review(uuid, uuid, integer, text, text, text, text[]) to anon, authenticated;
