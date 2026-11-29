-- Admin screens read real users and write real audit entries.
-- Both go through security definer functions that check is_platform_admin(),
-- so no new table policy is added (no RLS recursion risk on profiles).

create or replace function public.admin_list_users()
returns table (
  id uuid,
  full_name text,
  email text,
  phone text,
  role text,
  region text,
  status text,
  created_at timestamptz,
  orders_count bigint
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce(public.is_platform_admin(), false) then
    raise exception 'forbidden';
  end if;
  return query
    select p.id, p.full_name, p.email, p.phone, p.role, p.region, p.status, p.created_at,
           (select count(*) from public.orders o where o.buyer_id = p.id) as orders_count
    from public.profiles p
    order by p.created_at desc
    limit 500;
end;
$$;
revoke all on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

create or replace function public.admin_write_audit(
  p_action text,
  p_target text,
  p_details text,
  p_severity text default 'info'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text;
begin
  if not coalesce(public.is_platform_admin(), false) then
    raise exception 'forbidden';
  end if;
  select coalesce(nullif(full_name, ''), email) into v_actor from public.profiles where id = auth.uid();
  insert into public.audit_logs (actor, action, target, details, severity)
  values (
    coalesce(v_actor, 'مدير المنصة'),
    left(p_action, 200),
    left(p_target, 300),
    left(coalesce(p_details, ''), 1000),
    case when p_severity in ('info', 'warning', 'danger') then p_severity else 'info' end
  );
end;
$$;
revoke all on function public.admin_write_audit(text, text, text, text) from public, anon;
grant execute on function public.admin_write_audit(text, text, text, text) to authenticated;
