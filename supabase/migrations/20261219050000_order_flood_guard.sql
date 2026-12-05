-- Order flood protection. Additive: new trigger + new function + one cron job. Existing functions are untouched.
-- 1) Per-IP and per-IP-per-store limits on new orders (IP from the Cloudflare header PostgREST passes through).
-- 2) Orders still "new" after 48 hours are cancelled automatically (stock and coupon are restored by the
--    existing orders_restock trigger).

create or replace function public.orders_flood_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_headers json;
  v_ip text;
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    v_headers := null;
  end;
  v_ip := nullif(trim(split_part(coalesce(v_headers ->> 'cf-connecting-ip', v_headers ->> 'x-forwarded-for', ''), ',', 1)), '');
  if v_ip is null then
    return new;  -- server-side / admin inserts have no client IP
  end if;
  -- 15 orders per IP per hour across all stores.
  if not public.check_rate_limit('order-ip:' || v_ip, 15, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- 6 orders per IP per store per hour.
  if not public.check_rate_limit('order-ip-store:' || v_ip || ':' || new.store_id::text, 6, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.orders_flood_guard() from public, anon, authenticated;
drop trigger if exists trg_orders_flood_guard on public.orders;
create trigger trg_orders_flood_guard before insert on public.orders
  for each row execute function public.orders_flood_guard();

create or replace function public.cancel_stale_new_orders(p_hours integer default 48)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  update public.orders o
     set status = 'cancelled',
         timeline = coalesce(o.timeline, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
           'status', 'cancelled',
           'label', 'ملغي',
           'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
           'note', 'أُلغي تلقائياً لعدم تأكيده خلال ' || p_hours || ' ساعة',
           'actor', 'النظام'))
   where o.status = 'new' and o.created_at < now() - make_interval(hours => p_hours);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.cancel_stale_new_orders(integer) from public, anon, authenticated;

select cron.schedule('cancel-stale-new-orders', '17 * * * *', $c$select public.cancel_stale_new_orders(48)$c$);
