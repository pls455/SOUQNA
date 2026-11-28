-- 20261128200000_featured_hours_quota.sql
-- Monthly featured-hours quota enforcement for Business/Ultra stores.

alter table public.stores add column if not exists featured_since timestamptz null;
alter table public.stores add column if not exists featured_hours_used numeric not null default 0;
alter table public.stores add column if not exists featured_usage_month text not null default '';

create or replace function public.set_store_featured(p_store_id uuid, p_featured boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.stores%rowtype;
  quota numeric;
  used numeric;
  elapsed numeric;
  current_month text := to_char(now() at time zone 'utc', 'YYYY-MM');
  is_admin boolean := public.is_platform_admin();
begin
  if not is_admin and not public.is_store_member(p_store_id) then
    return jsonb_build_object('ok', false, 'reason', 'لا تملك صلاحية إدارة هذا المتجر.');
  end if;

  select * into s from public.stores where id = p_store_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'المتجر غير موجود.');
  end if;

  -- Monthly reset.
  used := case when s.featured_usage_month = current_month then s.featured_hours_used else 0 end;

  -- Hours accrued while featured count too.
  elapsed := case when s.featured and s.featured_since is not null
    then extract(epoch from (now() - s.featured_since)) / 3600.0 else 0 end;

  if p_featured then
    if s.featured then
      return jsonb_build_object('ok', true, 'featured', true);
    end if;
    select coalesce(p.featured_hours_monthly, 0) into quota
    from public.subscription_plans p where p.id = s.plan;
    quota := coalesce(quota, 0);
    if not is_admin then
      if quota <= 0 then
        return jsonb_build_object('ok', false, 'reason', 'إبراز المتجر متاح في باقتي Business وUltra فقط.');
      end if;
      if used >= quota then
        return jsonb_build_object('ok', false, 'reason', 'استهلكت حصة ساعات الإبراز لهذا الشهر (' || quota::text || ' ساعة). تتجدد بداية الشهر القادم.');
      end if;
    end if;
    update public.stores
    set featured = true, featured_since = now(), featured_hours_used = used,
        featured_usage_month = current_month
    where id = p_store_id;
    return jsonb_build_object(
      'ok', true, 'featured', true,
      'quota_hours', quota,
      'used_hours', used,
      'remaining_hours', greatest(quota - used, 0)
    );
  end if;

  update public.stores
  set featured = false, featured_since = null,
      featured_hours_used = used + elapsed, featured_usage_month = current_month
  where id = p_store_id;
  return jsonb_build_object(
    'ok', true, 'featured', false,
    'quota_hours', (select coalesce(p.featured_hours_monthly, 0) from public.subscription_plans p where p.id = s.plan),
    'used_hours', round((used + elapsed)::numeric, 2)
  );
end;
$$;

grant execute on function public.set_store_featured(uuid, boolean) to authenticated;

drop policy if exists "Admins update subscription plans" on public.subscription_plans;
create policy "Admins update subscription plans" on public.subscription_plans
  for update using (public.is_platform_admin()) with check (public.is_platform_admin());
