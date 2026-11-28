-- Karam Pay (Payunit) integration: webhook dedupe, internal activation
-- secret, and an atomic activation RPC the Pages webhook calls with the
-- anon key. The webhook itself verifies the Payunit HMAC signature; the
-- secret here guards the anon-callable RPC as a second factor.

create table if not exists public.webhook_events (
  event_id text primary key,
  provider text not null default 'payunit',
  event_type text,
  received_at timestamptz not null default now(),
  payload jsonb
);

alter table public.webhook_events enable row level security;
-- No policies: only SECURITY DEFINER functions touch this table.

create table if not exists public.integration_secrets (
  id text primary key,
  secret text not null,
  updated_at timestamptz not null default now()
);

alter table public.integration_secrets enable row level security;
-- No policies: only SECURITY DEFINER functions read this table.

create or replace function public.payunit_activate_invoice_paid(
  p_secret text,
  p_event_id text,
  p_payment_id uuid,
  p_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  expected text;
  pay public.payments%rowtype;
  plan text;
  inserted boolean;
begin
  select secret into expected from public.integration_secrets where id = 'payunit_activation';
  if expected is null or p_secret is null or p_secret <> expected then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized');
  end if;

  insert into public.webhook_events (event_id, provider, event_type, payload)
  values (p_event_id, 'payunit', 'invoice.paid', jsonb_build_object('payment_id', p_payment_id, 'reference', p_reference))
  on conflict (event_id) do nothing;
  get diagnostics inserted = row_count;
  if not inserted then
    return jsonb_build_object('ok', true, 'deduped', true);
  end if;

  select * into pay from public.payments where id = p_payment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'payment_not_found');
  end if;
  if pay.status = 'paid' then
    return jsonb_build_object('ok', true, 'already_paid', true);
  end if;

  update public.payments
  set status = 'paid', paid_at = now(), activated_at = now()
  where id = p_payment_id;

  plan := pay.plan_id;
  if plan is not null and plan in ('pro', 'business', 'ultra') then
    update public.stores
    set plan = plan,
        plan_start_date = current_date,
        plan_end_date = (current_date + interval '1 month')::date
    where id = pay.store_id;
  end if;

  if pay.invite_code_id is not null then
    perform public.redeem_invite_code(pay.invite_code_id, pay.store_id, coalesce(plan, 'pro'));
  end if;

  return jsonb_build_object('ok', true, 'activated', true, 'plan', plan);
end;
$function$;

-- Anon/authenticated roles may execute it; the secret check inside rejects
-- anyone without the activation secret.
grant execute on function public.payunit_activate_invoice_paid(text, text, uuid, text) to anon, authenticated;
