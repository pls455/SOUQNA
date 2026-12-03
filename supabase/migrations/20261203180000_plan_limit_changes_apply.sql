-- When an admin changes a plan's max_products:
--  1) the first feature bullet is regenerated from the number (it went stale before),
--  2) every store on that plan gets its limit re-applied (extra products paused / restored).
-- Rollback: drop trigger trg_plan_features_text on public.subscription_plans;
--           drop trigger trg_plan_apply_limits on public.subscription_plans;
--           drop function public.plan_features_text(); drop function public.plan_apply_limits_to_stores();
create or replace function public.plan_features_text() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.max_products is distinct from old.max_products and coalesce(array_length(new.features, 1), 0) > 0 then
    new.features[1] := case when new.max_products >= 1000000 then 'منتجات غير محدودة'
                            else 'حتى ' || new.max_products || ' منتجاً' end;
  end if;
  return new;
end $$;

create or replace function public.plan_apply_limits_to_stores() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if new.max_products is distinct from old.max_products then
    for s in select id from public.stores where plan = new.id loop
      perform public.apply_plan_limits(s.id);
    end loop;
  end if;
  return null;
end $$;

drop trigger if exists trg_plan_features_text on public.subscription_plans;
create trigger trg_plan_features_text before update on public.subscription_plans
  for each row execute function public.plan_features_text();
drop trigger if exists trg_plan_apply_limits on public.subscription_plans;
create trigger trg_plan_apply_limits after update on public.subscription_plans
  for each row execute function public.plan_apply_limits_to_stores();
