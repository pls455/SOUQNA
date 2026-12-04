-- Customers (guests included) can cancel their own order while it is still 'new'.
-- Proof of ownership: order number + the phone used on the order (or the signed-in buyer).
-- Stock/coupon restore happens through the existing trg_orders_restock trigger.
-- Rollback: drop function public.cancel_order_by_buyer(text, text, text);
create or replace function public.cancel_order_by_buyer(p_order_number text, p_phone text default null, p_timestamp text default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.orders%rowtype;
  v_in text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 9);
  v_ord text;
  v_ok boolean;
begin
  select * into o from public.orders where order_number = p_order_number for update;
  if not found then
    return json_build_object('ok', false, 'error', 'not_found');
  end if;
  v_ord := right(regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g'), 9);
  v_ok := (length(v_in) >= 7 and v_in = v_ord)
          or (auth.uid() is not null and o.buyer_id = auth.uid());
  if not v_ok then
    return json_build_object('ok', false, 'error', 'not_found');
  end if;
  if o.status <> 'new' then
    return json_build_object('ok', false, 'error', 'not_new');
  end if;
  update public.orders
  set status = 'cancelled',
      timeline = coalesce(timeline, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
        'status', 'cancelled', 'label', 'ملغي', 'actor', 'المشتري',
        'note', 'تم إلغاء الطلب من المشتري قبل التجهيز',
        'timestamp', left(coalesce(p_timestamp, to_char(now(), 'YYYY-MM-DD HH24:MI')), 40)))
  where id = o.id;
  return json_build_object('ok', true);
end;
$$;
revoke all on function public.cancel_order_by_buyer(text, text, text) from public;
grant execute on function public.cancel_order_by_buyer(text, text, text) to anon, authenticated;
