-- Admin: grant a specific plan to a store from the store details view.
-- Free is permanent (never expires). Paid plans get an end date of
-- today + p_months (1..24). Pauses or restores products to match the new
-- plan limit. Admin only. Additive: one new function, no data changed.
--
-- Rollback: drop function if exists public.admin_grant_store_plan(uuid, text, int);

create or replace function public.admin_grant_store_plan(p_store_id uuid, p_plan text, p_months int default 1)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.stores%rowtype;
  today date := public.local_today();
  new_start date;
  new_end date;
begin
  if not coalesce(public.is_platform_admin(), false) then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.subscription_plans where id = p_plan) then
    raise exception 'invalid_plan';
  end if;
  select * into s from public.stores where id = p_store_id for update;
  if not found then
    raise exception 'store_not_found';
  end if;
  if p_plan = 'free' then
    -- Free never expires; keep a one-month placeholder window like new stores.
    new_start := today;
    new_end := public.add_plan_months(today, 1);
  else
    if p_months is null or p_months < 1 or p_months > 24 then
      raise exception 'invalid_months';
    end if;
    new_start := today;
    new_end := public.add_plan_months(today, p_months);
  end if;
  update public.stores
  set plan = p_plan, plan_start_date = new_start, plan_end_date = new_end,
      billing_period = 'monthly', next_plan = null
  where id = p_store_id;
  perform public.apply_plan_limits(p_store_id);
  return jsonb_build_object('plan', p_plan, 'plan_start_date', new_start, 'plan_end_date', new_end);
end;
$$;
revoke all on function public.admin_grant_store_plan(uuid, text, int) from public, anon;
grant execute on function public.admin_grant_store_plan(uuid, text, int) to authenticated;
