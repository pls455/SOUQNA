-- Phase 4: merchant analytics.
--  * Unique visitors per store per day: the browser sends a random anonymous id;
--    only its salted SHA-256 hash is stored (pgcrypto), never the id itself.
--    A visitor counts once per day no matter how many pages they open.
--  * store_analytics_daily.unique_visitors counter maintained by record_store_visit.
--  * get_store_sales_analytics(store, from, to): sales from COMPLETED orders only,
--    daily breakdown, totals, average order value, visitor counts, conversion
--    (completed orders / unique visitors) and best/worst sellers by revenue.
--    Days are bucketed in Asia/Hebron, matching the visit counters.
-- Metric definitions (also shown in the UI):
--    زائر فريد   = متصفح واحد (معرّف عشوائي مجهول) في اليوم، يُحسب مرة واحدة.
--    معدل التحويل = الطلبات المكتملة ÷ الزوار الفريدين في الفترة.
--    المبيعات    = مجموع total للطلبات بحالة "مكتمل" فقط.
--    متوسط الطلب = المبيعات ÷ عدد الطلبات المكتملة.
-- Rollback: drop function public.get_store_sales_analytics(uuid, date, date);
--   drop table public.store_visitors_daily;
--   alter table public.store_analytics_daily drop column unique_visitors;
--   restore record_store_visit from 20261203200000_privacy_and_analytics.sql.

create extension if not exists pgcrypto;

alter table public.store_analytics_daily add column if not exists unique_visitors integer not null default 0;

create table if not exists public.store_visitors_daily (
  store_id uuid not null references public.stores(id) on delete cascade,
  metric_date date not null,
  visitor_hash text not null,
  first_seen timestamptz not null default now(),
  primary key (store_id, metric_date, visitor_hash)
);
alter table public.store_visitors_daily enable row level security;
drop policy if exists "Store members read visitors" on public.store_visitors_daily;
create policy "Store members read visitors" on public.store_visitors_daily
  for select using (public.is_store_member(store_id) or public.is_platform_admin());
grant select on public.store_visitors_daily to authenticated;

-- Visit recorder with anonymous unique-visitor tracking. The raw id is mixed
-- with the store id and hashed in the database; the plain id never persists.
create or replace function public.record_store_visit(p_store_id uuid, p_visitor_id text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Hebron')::date;
  v_hash text;
begin
  if not exists (select 1 from public.stores where id = p_store_id and status = 'approved') then
    return;
  end if;
  update public.stores set views = views + 1 where id = p_store_id;
  insert into public.store_analytics_daily (store_id, metric_date, visits)
  values (p_store_id, v_today, 1)
  on conflict (store_id, metric_date) do update set visits = public.store_analytics_daily.visits + 1;

  if p_visitor_id is not null and length(p_visitor_id) between 8 and 128 then
    v_hash := encode(extensions.digest(p_store_id::text || ':' || p_visitor_id, 'sha256'), 'hex');
    insert into public.store_visitors_daily (store_id, metric_date, visitor_hash)
    values (p_store_id, v_today, v_hash)
    on conflict do nothing;
    if found then
      update public.store_analytics_daily
      set unique_visitors = public.store_analytics_daily.unique_visitors + 1
      where store_id = p_store_id and metric_date = v_today;
    end if;
  end if;
end;
$$;
revoke all on function public.record_store_visit(uuid, text) from public;
grant execute on function public.record_store_visit(uuid, text) to anon, authenticated;

-- Sales analytics for one store over an inclusive date range.
create or replace function public.get_store_sales_analytics(p_store_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_daily jsonb;
  v_totals record;
  v_visitors record;
  v_top jsonb;
  v_bottom jsonb;
begin
  if p_store_id is null or p_from is null or p_to is null or p_to < p_from then
    return null;
  end if;
  if p_to - p_from > 370 then
    return null;
  end if;
  if not (
    public.is_store_owner(p_store_id)
    or public.store_staff_can(p_store_id, 'viewAnalytics')
    or public.is_platform_admin()
  ) then
    return null;
  end if;

  with completed as (
    select o.*
    from public.orders o
    where o.store_id = p_store_id
      and o.status = 'completed'
      and (o.created_at at time zone 'Asia/Hebron')::date between p_from and p_to
  ),
  per_day as (
    select (created_at at time zone 'Asia/Hebron')::date as d,
           count(*) as orders,
           coalesce(sum(total), 0) as revenue
    from completed
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'date', d.day,
           'orders', coalesce(p.orders, 0),
           'revenue', coalesce(p.revenue, 0)
         ) order by d.day), '[]'::jsonb)
  into v_daily
  from (select generate_series(p_from, p_to, interval '1 day')::date as day) d
  left join per_day p on p.d = d.day;

  select count(*) as orders,
         coalesce(sum(o.total), 0) as revenue,
         case when count(*) > 0 then round(coalesce(sum(o.total), 0) / count(*), 2) else 0 end as avg_order
  into v_totals
  from public.orders o
  where o.store_id = p_store_id
    and o.status = 'completed'
    and (o.created_at at time zone 'Asia/Hebron')::date between p_from and p_to;

  select coalesce(sum(a.visits), 0) as visits,
         coalesce(sum(a.unique_visitors), 0) as unique_visitors,
         coalesce(sum(a.product_views), 0) as product_views
  into v_visitors
  from public.store_analytics_daily a
  where a.store_id = p_store_id and a.metric_date between p_from and p_to;

  with item_sales as (
    select i.elem ->> 'productId' as product_id,
           max(i.elem ->> 'name') as name,
           sum((i.elem ->> 'quantity')::int) as units,
           sum((i.elem ->> 'quantity')::numeric * (i.elem ->> 'price')::numeric) as revenue
    from public.orders o
    cross join lateral jsonb_array_elements(o.items) as i(elem)
    where o.store_id = p_store_id
      and o.status = 'completed'
      and (o.created_at at time zone 'Asia/Hebron')::date between p_from and p_to
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'productId', t.product_id, 'name', t.name, 'units', t.units, 'revenue', t.revenue
         )), '[]'::jsonb)
  into v_top
  from (select * from item_sales order by revenue desc limit 5) t;

  with item_sales as (
    select i.elem ->> 'productId' as product_id,
           sum((i.elem ->> 'quantity')::int) as units,
           sum((i.elem ->> 'quantity')::numeric * (i.elem ->> 'price')::numeric) as revenue
    from public.orders o
    cross join lateral jsonb_array_elements(o.items) as i(elem)
    where o.store_id = p_store_id
      and o.status = 'completed'
      and (o.created_at at time zone 'Asia/Hebron')::date between p_from and p_to
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'productId', b.id::text, 'name', b.name, 'units', b.units, 'revenue', b.revenue
         )), '[]'::jsonb)
  into v_bottom
  from (
    select p.id, p.name, coalesce(s.units, 0) as units, coalesce(s.revenue, 0) as revenue
    from public.products p
    left join item_sales s on s.product_id = p.id::text
    where p.store_id = p_store_id and not p.archived
    order by coalesce(s.units, 0) asc, p.created_at asc
    limit 5
  ) b;

  return jsonb_build_object(
    'daily', v_daily,
    'orders', v_totals.orders,
    'revenue', v_totals.revenue,
    'avgOrder', v_totals.avg_order,
    'visits', v_visitors.visits,
    'uniqueVisitors', v_visitors.unique_visitors,
    'productViews', v_visitors.product_views,
    'conversion', case when v_visitors.unique_visitors > 0
                       then round(v_totals.orders::numeric / v_visitors.unique_visitors, 4)
                       else 0 end,
    'topSellers', v_top,
    'bottomSellers', v_bottom
  );
end;
$$;
revoke all on function public.get_store_sales_analytics(uuid, date, date) from public, anon;
grant execute on function public.get_store_sales_analytics(uuid, date, date) to authenticated;
