-- Web Push: subscriptions table + dispatch of a push for every notification
-- via pg_net -> Pages Function /api/push/send (secret-authenticated).
create extension if not exists pg_net;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "Users manage own push subscriptions"
  on public.push_subscriptions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Dispatch push after each notification. Never breaks the business txn.
create or replace function public.create_notification(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text default '',
  p_data jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_secret text;
begin
  if p_user_id is null then
    return;
  end if;
  insert into public.notifications (user_id, type, title, body, data)
  values (p_user_id, p_type, p_title, coalesce(p_body, ''), coalesce(p_data, '{}'::jsonb));

  begin
    select secret into v_url from public.integration_secrets where id = 'app_url';
    select secret into v_secret from public.integration_secrets where id = 'push_send';
    if v_url is not null and v_secret is not null then
      perform net.http_post(
        url := v_url || '/api/push/send',
        headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
        body := jsonb_build_object('user_id', p_user_id, 'title', p_title, 'body', coalesce(p_body, ''), 'data', coalesce(p_data, '{}'::jsonb))
      );
    end if;
  exception when others then
    -- push delivery is best-effort
    null;
  end;
exception when foreign_key_violation then
  return;
end;
$$;

-- Server-side helpers for the push send function, gated by the push_send secret.
create or replace function public.get_push_subscriptions(p_secret text, p_user_id uuid)
returns setof public.push_subscriptions
language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
begin
  select secret into v_secret from public.integration_secrets where id = 'push_send';
  if v_secret is null or p_secret is distinct from v_secret then
    raise exception 'forbidden';
  end if;
  return query select * from public.push_subscriptions where user_id = p_user_id;
end;
$$;

create or replace function public.delete_push_subscription(p_secret text, p_endpoint text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
begin
  select secret into v_secret from public.integration_secrets where id = 'push_send';
  if v_secret is null or p_secret is distinct from v_secret then
    raise exception 'forbidden';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
end;
$$;

revoke all on function public.get_push_subscriptions(text, uuid) from public;
revoke all on function public.delete_push_subscription(text, text) from public;
grant execute on function public.get_push_subscriptions(text, uuid) to anon, authenticated;
grant execute on function public.delete_push_subscription(text, text) to anon, authenticated;
