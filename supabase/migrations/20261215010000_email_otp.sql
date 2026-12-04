-- Email verification (6-digit code) before a store application can be submitted.
-- Codes are issued/checked by the Pages Function /api/email-otp (service role only).
-- (Part 1: table + functions. Part 2, 20261215010100, adds the enforcing trigger.)
-- Enforcement is in the database: store_applications inserts from anon/authenticated
-- clients need a verified, unused code for that email (or a signed-in user whose
-- confirmed email is the same one).
-- Rollback: --           drop function public.otp_issue(text,text,text), public.otp_verify(text,text); drop table public.email_otps;
create table if not exists public.email_otps (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  verified_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists email_otps_email_created_idx on public.email_otps (email, created_at desc);
alter table public.email_otps enable row level security;
revoke all on public.email_otps from anon, authenticated;

-- Issue a code: 60s cooldown per email, 5 per hour per email, 20 per hour per network.
create or replace function public.otp_issue(p_email text, p_ip_hash text, p_code_hash text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(p_email));
  v_last timestamptz;
begin
  select max(created_at) into v_last from public.email_otps where email = v_email;
  if v_last is not null and v_last > now() - interval '60 seconds' then
    return json_build_object('ok', false, 'error', 'cooldown',
      'retry_after', greatest(1, ceil(extract(epoch from (v_last + interval '60 seconds' - now())))::int));
  end if;
  if not public.check_rate_limit('otp:e:' || v_email, 5, 3600)
     or not public.check_rate_limit('otp:i:' || coalesce(p_ip_hash, 'unknown'), 20, 3600) then
    return json_build_object('ok', false, 'error', 'rate_limited');
  end if;
  update public.email_otps set expires_at = now() where email = v_email and verified_at is null and expires_at > now();
  insert into public.email_otps (email, code_hash, expires_at) values (v_email, p_code_hash, now() + interval '10 minutes');
  return json_build_object('ok', true);
end;
$$;

-- Check a code: 5 attempts per code, 10 minute expiry.
create or replace function public.otp_verify(p_email text, p_code_hash text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(p_email));
  r public.email_otps%rowtype;
begin
  select * into r from public.email_otps
  where email = v_email and verified_at is null and consumed_at is null
  order by created_at desc limit 1 for update;
  if not found or r.expires_at <= now() then
    return json_build_object('ok', false, 'error', 'expired');
  end if;
  if r.attempts >= 5 then
    return json_build_object('ok', false, 'error', 'locked');
  end if;
  update public.email_otps set attempts = attempts + 1 where id = r.id;
  if r.code_hash <> p_code_hash then
    return json_build_object('ok', false, 'error', 'invalid', 'attempts_left', 4 - r.attempts);
  end if;
  update public.email_otps set verified_at = now() where id = r.id;
  return json_build_object('ok', true);
end;
$$;
revoke all on function public.otp_issue(text, text, text) from public, anon, authenticated;
revoke all on function public.otp_verify(text, text) from public, anon, authenticated;
grant execute on function public.otp_issue(text, text, text) to service_role;
grant execute on function public.otp_verify(text, text) to service_role;

