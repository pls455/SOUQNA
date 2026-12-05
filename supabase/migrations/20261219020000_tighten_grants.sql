-- Least privilege for the API roles. RLS stays the main guard; this removes what the API never needs.
-- 1) TRUNCATE/TRIGGER/REFERENCES are never needed through PostgREST.
do $$
declare t record;
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', t.relname);
  end loop;
  -- 2) Guests only write to these tables (checkout, reports, applications, ad impressions).
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
           and c.relname not in ('orders','content_reports','order_complaints','problem_reports','store_applications','ad_events') loop
    execute format('revoke insert, update, delete on public.%I from anon', t.relname);
  end loop;
  -- 3) Trigger functions are never called through the API.
  for t in select p.oid::regprocedure as f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype loop
    execute format('revoke execute on function %s from public, anon, authenticated', t.f);
  end loop;
end $$;

-- 4) Signed-in only (they check auth.uid() or an admin role inside).
revoke execute on function public.ad_duration_days(text, text) from public, anon;
grant execute on function public.ad_duration_days(text, text) to authenticated, service_role;
revoke execute on function public.admin_can(text) from public, anon;
grant execute on function public.admin_can(text) to authenticated, service_role;
revoke execute on function public.attribute_referral(text) from public, anon;
grant execute on function public.attribute_referral(text) to authenticated, service_role;
revoke execute on function public.ensure_my_referral_code() from public, anon;
grant execute on function public.ensure_my_referral_code() to authenticated, service_role;
revoke execute on function public.get_store_invite_code(uuid) from public, anon;
grant execute on function public.get_store_invite_code(uuid) to authenticated, service_role;
revoke execute on function public.set_platform_admin_status(uuid, text) from public, anon;
grant execute on function public.set_platform_admin_status(uuid, text) to authenticated, service_role;
revoke execute on function public.set_store_featured(uuid, boolean) from public, anon;
grant execute on function public.set_store_featured(uuid, boolean) to authenticated, service_role;
