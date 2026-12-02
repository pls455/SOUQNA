-- 20261202140000_guest_order_tracking.sql
-- Audit fix (MEDIUM-5): guests (buyer_id is null) could not read their own
-- orders through RLS, so order tracking only worked from local state on the
-- same device. This adds a security-definer RPC that returns a limited,
-- PII-minimized status view when the caller proves knowledge of BOTH the
-- order number and the phone on the order. Rate-limited per phone to slow
-- brute force against the sequential order numbers.
--
-- Rollback: drop function public.track_guest_order(text, text);
-- No existing data is touched.

create or replace function public.track_guest_order(p_order_number text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_order public.orders%rowtype;
begin
  if length(v_phone) < 8 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_phone');
  end if;
  if not public.check_rate_limit('track:' || v_phone, 20, 3600) then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;

  select * into v_order
  from public.orders
  where order_number = trim(p_order_number)
    and right(regexp_replace(customer_phone, '\D', '', 'g'), 9) = right(v_phone, 9)
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- Limited view: no address, no notes, no full phone.
  return jsonb_build_object(
    'ok', true,
    'order_number', v_order.order_number,
    'store_name', v_order.store_name,
    'status', v_order.status,
    'total', v_order.total,
    'created_at', v_order.created_at,
    'timeline', v_order.timeline
  );
end;
$$;

grant execute on function public.track_guest_order(text, text) to anon, authenticated;
