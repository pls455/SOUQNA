-- Queue estimate: a waiting ad learns when the next slot is expected to free up
-- (the earliest end time among the ads occupying its kind). Approved by Karam.
-- Rollback: restore ad_queue_info from 20261217000000_ad_queue.sql.

create or replace function public.ad_queue_info(p_id uuid)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.ad_campaigns%rowtype;
  ahead integer;
  est timestamptz;
begin
  if auth.uid() is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into c from public.ad_campaigns where id = p_id;
  if not found then
    return json_build_object('ok', false, 'error', 'not_found');
  end if;
  if not (public.is_store_member(c.store_id) or coalesce(public.is_platform_admin(), false)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if c.status = 'pending' and c.payment_status = 'paid' then
    select count(*) into ahead from public.ad_campaigns a
    where a.kind = c.kind and a.status = 'pending' and a.payment_status = 'paid'
      and (a.paid_at, a.created_at, a.id) < (c.paid_at, c.created_at, c.id);
    select min(a.ends_at) into est from public.ad_campaigns a
    where a.kind = c.kind and a.status in ('active', 'paused') and a.ends_at is not null and a.ends_at > now();
    return json_build_object('ok', true, 'status', c.status, 'queued', true, 'ahead', ahead, 'position', ahead + 1, 'estimated_start', est);
  end if;
  return json_build_object('ok', true, 'status', c.status, 'queued', false, 'ahead', 0, 'position', 0, 'estimated_start', null);
end;
$$;
revoke all on function public.ad_queue_info(uuid) from public, anon;
grant execute on function public.ad_queue_info(uuid) to authenticated;
