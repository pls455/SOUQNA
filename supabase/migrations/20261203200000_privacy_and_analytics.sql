-- 1) Stop the public API from returning the owner's email, name and account id.
--    Everyone (guests included) may still read the public store columns of approved stores.
--    The private columns (owner_id, owner_name, email) come only through get_store_private(),
--    which returns rows to the store's own owner and to platform admins.
-- Rollback: grant select on public.stores to anon, authenticated;
--           drop function public.get_store_private();
revoke select on public.stores from anon, authenticated;
grant select (
  id, name, username, phone, whatsapp, region, description, cover_image_url, logo_text,
  verified, featured, status, rating, review_count, plan, plan_start_date, plan_end_date,
  delivery_fees, policies, views, created_at, featured_since, featured_hours_used,
  featured_usage_month, billing_period, next_plan, referred_by_store_id, working_hours,
  order_notifications_enabled
) on public.stores to anon, authenticated;
-- NOTE: a new column on stores is private until it is added to the grant above.

create or replace function public.get_store_private()
returns table (store_id uuid, owner_id uuid, owner_name text, email text)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.owner_id, s.owner_name, s.email
  from public.stores s
  where auth.uid() is not null
    and (s.owner_id = auth.uid() or public.is_platform_admin());
$$;
revoke all on function public.get_store_private() from public, anon;
grant execute on function public.get_store_private() to authenticated;

-- 6) Simple analytics: real, persisted visits and product views (they were only counted in memory).
-- Rollback: drop function public.record_store_visit(uuid); drop function public.record_product_view(uuid);
create or replace function public.record_store_visit(p_store_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.stores where id = p_store_id and status = 'approved') then
    return;
  end if;
  update public.stores set views = views + 1 where id = p_store_id;
  insert into public.store_analytics_daily (store_id, metric_date, visits)
  values (p_store_id, (now() at time zone 'Asia/Hebron')::date, 1)
  on conflict (store_id, metric_date) do update set visits = public.store_analytics_daily.visits + 1;
end;
$$;

create or replace function public.record_product_view(p_product_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_store uuid;
begin
  select p.store_id into v_store
  from public.products p join public.stores s on s.id = p.store_id
  where p.id = p_product_id and s.status = 'approved';
  if v_store is null then return; end if;
  update public.products set views = views + 1 where id = p_product_id;
  insert into public.store_analytics_daily (store_id, metric_date, product_views)
  values (v_store, (now() at time zone 'Asia/Hebron')::date, 1)
  on conflict (store_id, metric_date) do update set product_views = public.store_analytics_daily.product_views + 1;
end;
$$;
revoke all on function public.record_store_visit(uuid) from public;
revoke all on function public.record_product_view(uuid) from public;
grant execute on function public.record_store_visit(uuid) to anon, authenticated;
grant execute on function public.record_product_view(uuid) to anon, authenticated;
