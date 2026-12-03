-- Phase 5: platform reports for the admin + granular admin-team permissions.
--  * admin_permissions: per-admin toggles, managed by the platform owner only.
--    Keys: view_reports, manage_stores, manage_users, manage_payments, manage_settings.
--    platform_owner always has everything. An admin with no row / no key keeps
--    full access (backward compatible); the owner restricts by setting false.
--  * get_platform_analytics(from, to, store?, category?): real platform numbers
--    from COMPLETED orders only: totals, daily series, store and category
--    performance, coupon usage, referral rewards, low-stock inventory.
--    Requires admin_can('view_reports').
-- Rollback: drop function public.get_platform_analytics(date, date, uuid, text),
--   public.admin_list_team(), public.admin_set_permission(uuid, text, boolean),
--   public.admin_can(text); drop table public.admin_permissions.

create table if not exists public.admin_permissions (
  user_id uuid primary key,
  permissions jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.admin_permissions enable row level security;
drop policy if exists "Owner manages admin permissions" on public.admin_permissions;
create policy "Owner manages admin permissions" on public.admin_permissions
  for all using (public.current_profile_role() = 'platform_owner')
  with check (public.current_profile_role() = 'platform_owner');
drop policy if exists "Admin reads own permissions" on public.admin_permissions;
create policy "Admin reads own permissions" on public.admin_permissions
  for select using (user_id = auth.uid());
grant select on public.admin_permissions to authenticated;

-- Permission check: owner always allowed; other admins default to allowed
-- until the owner explicitly disables a key.
create or replace function public.admin_can(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_profile_role() = 'platform_owner' then true
    when not public.is_platform_admin() then false
    else coalesce(
      (select (ap.permissions ->> p_permission)::boolean
       from public.admin_permissions ap
       where ap.user_id = auth.uid()),
      true
    )
  end
$$;

create or replace function public.admin_list_team()
returns table (user_id uuid, full_name text, email text, role text, permissions jsonb)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'forbidden';
  end if;
  return query
    select p.id, p.full_name, p.email, p.role,
           coalesce(ap.permissions, '{}'::jsonb)
    from public.profiles p
    left join public.admin_permissions ap on ap.user_id = p.id
    where p.role in ('platform_owner', 'platform_admin', 'admin')
    order by case p.role when 'platform_owner' then 0 when 'platform_admin' then 1 else 2 end, p.created_at;
end;
$$;
revoke all on function public.admin_list_team() from public, anon;
grant execute on function public.admin_list_team() to authenticated;

create or replace function public.admin_set_permission(p_user_id uuid, p_key text, p_value boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_profile_role() <> 'platform_owner' then
    raise exception 'forbidden';
  end if;
  if p_key not in ('view_reports', 'manage_stores', 'manage_users', 'manage_payments', 'manage_settings') then
    raise exception 'unknown_permission';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id and role in ('platform_admin', 'admin')) then
    raise exception 'not_an_admin';
  end if;
  insert into public.admin_permissions (user_id, permissions, updated_at)
  values (p_user_id, jsonb_build_object(p_key, p_value), now())
  on conflict (user_id) do update
  set permissions = public.admin_permissions.permissions || jsonb_build_object(p_key, p_value),
      updated_at = now();
end;
$$;
revoke all on function public.admin_set_permission(uuid, text, boolean) from public, anon;
grant execute on function public.admin_set_permission(uuid, text, boolean) to authenticated;

-- Platform-wide analytics. Sales = completed orders only. When a category
-- filter is given, revenue/units come from that category's items and orders
-- are the distinct orders containing them.
create or replace function public.get_platform_analytics(
  p_from date,
  p_to date,
  p_store_id uuid default null,
  p_category_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_totals record;
  v_daily jsonb;
  v_by_store jsonb;
  v_by_category jsonb;
  v_coupons record;
  v_referrals record;
  v_low_stock jsonb;
begin
  if not public.admin_can('view_reports') then
    return null;
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 370 then
    return null;
  end if;

  -- Completed orders in range (optional store filter), joined to items for category math.
  drop table if exists _pa_items;
  create temporary table _pa_items on commit drop as
  select o.id as order_id, o.store_id, o.store_name,
         (o.created_at at time zone 'Asia/Hebron')::date as d,
         o.total, i.elem ->> 'productId' as product_id, i.elem ->> 'name' as item_name,
         (i.elem ->> 'quantity')::int as qty, (i.elem ->> 'price')::numeric as price,
         p.category_id::text as category_id
  from public.orders o
  cross join lateral jsonb_array_elements(o.items) as i(elem)
  left join public.products p on p.id = nullif(i.elem ->> 'productId', '')::uuid
  where o.status = 'completed'
    and (o.created_at at time zone 'Asia/Hebron')::date between p_from and p_to
    and (p_store_id is null or o.store_id = p_store_id);

  with scoped as (select * from _pa_items where p_category_id is null or category_id = p_category_id)
  select count(distinct order_id) as orders,
         coalesce(sum(qty * price), 0) as item_revenue,
         case when count(distinct order_id) > 0
              then round(coalesce(sum(qty * price), 0) / count(distinct order_id), 2) else 0 end as avg_order
  into v_totals
  from scoped;

  with scoped as (select * from _pa_items where p_category_id is null or category_id = p_category_id),
  per_day as (
    select d, count(distinct order_id) as orders, coalesce(sum(qty * price), 0) as revenue
    from scoped group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'date', g.day, 'orders', coalesce(p.orders, 0), 'revenue', coalesce(p.revenue, 0)
         ) order by g.day), '[]'::jsonb)
  into v_daily
  from (select generate_series(p_from, p_to, interval '1 day')::date as day) g
  left join per_day p on p.d = g.day;

  with scoped as (select * from _pa_items where p_category_id is null or category_id = p_category_id)
  select coalesce(jsonb_agg(jsonb_build_object(
           'storeId', t.store_id, 'storeName', t.store_name,
           'orders', t.orders, 'revenue', t.revenue, 'units', t.units
         ) order by t.revenue desc), '[]'::jsonb)
  into v_by_store
  from (
    select store_id, max(store_name) as store_name,
           count(distinct order_id) as orders,
           coalesce(sum(qty * price), 0) as revenue,
           coalesce(sum(qty), 0) as units
    from scoped group by store_id order by revenue desc limit 15
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object(
           'categoryId', t.category_id, 'categoryName', coalesce(c.name, t.category_id, 'غير مصنف'),
           'units', t.units, 'revenue', t.revenue
         ) order by t.revenue desc), '[]'::jsonb)
  into v_by_category
  from (
    select category_id, coalesce(sum(qty), 0) as units, coalesce(sum(qty * price), 0) as revenue
    from _pa_items group by category_id
  ) t
  left join public.categories c on c.id::text = t.category_id;

  select count(*) as redemptions, coalesce(sum(r.discount_amount), 0) as discounts
  into v_coupons
  from public.coupon_redemptions r
  where r.created_at::date between p_from and p_to
    and (p_store_id is null or r.store_id = p_store_id);

  select count(*) filter (where true) as total,
         count(*) filter (where status = 'available') as available,
         count(*) filter (where status = 'used') as used,
         count(*) filter (where status = 'blocked') as blocked
  into v_referrals
  from public.referral_rewards rr
  where rr.created_at::date between p_from and p_to
    and (p_store_id is null or rr.inviter_store_id = p_store_id or rr.invited_store_id = p_store_id);

  select coalesce(jsonb_agg(jsonb_build_object(
           'productId', q.id, 'name', q.name, 'storeName', q.store_name, 'stock', q.stock, 'threshold', q.threshold
         )), '[]'::jsonb)
  into v_low_stock
  from (
    select p.id, p.name, s.name as store_name, p.stock,
           coalesce(p.low_stock_threshold, 3) as threshold
    from public.products p
    join public.stores s on s.id = p.store_id
    where not p.archived
      and p.stock <= coalesce(p.low_stock_threshold, 3)
      and (p_store_id is null or p.store_id = p_store_id)
    order by p.stock asc
    limit 20
  ) q;

  return jsonb_build_object(
    'orders', v_totals.orders,
    'revenue', v_totals.item_revenue,
    'avgOrder', v_totals.avg_order,
    'daily', v_daily,
    'byStore', v_by_store,
    'byCategory', v_by_category,
    'coupons', jsonb_build_object('redemptions', v_coupons.redemptions, 'discounts', v_coupons.discounts),
    'referrals', jsonb_build_object(
      'total', v_referrals.total, 'available', v_referrals.available,
      'used', v_referrals.used, 'blocked', v_referrals.blocked),
    'lowStock', v_low_stock
  );
end;
$$;
revoke all on function public.get_platform_analytics(date, date, uuid, text) from public, anon;
grant execute on function public.get_platform_analytics(date, date, uuid, text) to authenticated;
