-- Cancelling a queued ad that was paid via WhatsApp now refunds its price to the ad balance.
CREATE OR REPLACE FUNCTION public.cancel_queued_ad(p_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.ad_campaigns%rowtype;
  refund numeric := 0;
begin
  if auth.uid() is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into c from public.ad_campaigns where id = p_id for update;
  if not found then
    return json_build_object('ok', false, 'error', 'not_found');
  end if;
  if not (public.is_store_member(c.store_id) or coalesce(public.is_platform_admin(), false)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if c.status <> 'pending' then
    return json_build_object('ok', false, 'error', 'not_queued');
  end if;
  if c.payment_status = 'paid' then
    select -t.amount into refund from public.ad_credit_transactions t
    where t.campaign_id = p_id and t.kind = 'ad_spend'
    limit 1;
    -- Paid outside the balance (WhatsApp, confirmed by admin): refund the campaign price as balance.
    if refund is null then
      refund := c.price;
    end if;
    if coalesce(refund, 0) > 0
       and not exists (select 1 from public.ad_credit_transactions t where t.campaign_id = p_id and t.kind = 'refund') then
      insert into public.ad_credit_transactions (store_id, amount, kind, note, campaign_id, recorded_by)
      values (c.store_id, refund, 'refund', left('استرجاع إعلان ملغى: ' || c.title, 200), p_id, auth.uid());
    else
      refund := 0;
    end if;
  end if;
  perform set_config('souqna.ad_internal', (select k from public.ad_internal_key limit 1), true);
  update public.ad_campaigns set status = 'cancelled' where id = p_id;
  perform set_config('souqna.ad_internal', '', true);
  return json_build_object('ok', true, 'refunded', coalesce(refund, 0));
end;
$function$;
