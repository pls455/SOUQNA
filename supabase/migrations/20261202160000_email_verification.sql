-- 20261202160000_email_verification.sql
-- Feature: 6-digit email verification codes (Resend-backed, codes sent by the
-- /api/email/send-code Pages Function) so merchants, buyers and staff cannot
-- register with a fake email.
--
-- Security model:
-- - codes live HASHED (sha-256) in email_verification_codes, expire after 10
--   minutes, allow 5 attempts, and are single-use;
-- - the table has NO client-facing policies: only server code (service role)
--   reads/writes it;
-- - enforcement is flag-gated via app_config.email_verification_required:
--   while 'false' nothing changes for existing flows; flip to 'true' only
--   once the mail provider env is configured, so signup can never be locked
--   out by a missing provider.
--
-- Rollback:
--   drop trigger if exists trg_profiles_verify_buyer on public.profiles;
--   drop function if exists public.profiles_guard_verify_buyer();
--   -- restore store_applications_guard_insert from 20261202130000_insert_safety.sql
--   drop function if exists public.email_verified_recently(text, text, integer);
--   drop table if exists public.email_verification_codes;
--   delete from public.app_config where key = 'email_verification_required';

create table if not exists public.app_config (
  key text primary key,
  value text not null
);
insert into public.app_config (key, value)
values ('email_verification_required', 'false')
on conflict (key) do nothing;
alter table public.app_config enable row level security;
-- No policies: server-only.

create table if not exists public.email_verification_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('buyer_signup', 'merchant_signup', 'staff_confirm')),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_email_verification_lookup
  on public.email_verification_codes (email, purpose, created_at desc);
alter table public.email_verification_codes enable row level security;
-- No policies: only the service role (Pages Functions) touches this table.

-- True when this email completed a code verification for this purpose within
-- the window (default 30 minutes).
create or replace function public.email_verified_recently(
  p_email text,
  p_purpose text,
  p_window_seconds integer default 1800
)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.email_verification_codes
    where email = lower(btrim(p_email))
      and purpose = p_purpose
      and consumed_at is not null
      and consumed_at > now() - make_interval(secs => p_window_seconds)
  );
$$;

create or replace function public.email_verification_required()
returns boolean
language sql
security definer
set search_path = public
as $$
  select coalesce(
    (select value from public.app_config where key = 'email_verification_required'),
    'false'
  ) = 'true';
$$;

-- Merchant store applications require a verified email once the flag is on.
create or replace function public.store_applications_guard_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.check_rate_limit('storeapp:' || lower(coalesce(new.email, 'unknown')), 5, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if public.email_verification_required()
     and not public.email_verified_recently(new.email, 'merchant_signup') then
    raise exception 'email_not_verified' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Buyer self-signup (profile auto-created from auth.users) requires a
-- verified email once the flag is on. Only applies to the buyer role so
-- admin/staff creation paths are untouched.
create or replace function public.profiles_guard_verify_buyer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role = 'buyer'
     and public.email_verification_required()
     and not public.email_verified_recently(new.email, 'buyer_signup') then
    raise exception 'email_not_verified' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_verify_buyer on public.profiles;
create trigger trg_profiles_verify_buyer
  before insert on public.profiles
  for each row execute function public.profiles_guard_verify_buyer();
