-- 20261128150000_username_uniqueness.sql
-- Enforce case-insensitive store username uniqueness and expose a safe
-- availability check that works under RLS (merchants cannot read other
-- people's applications, so a security-definer function answers the
-- yes/no question without exposing rows).
-- 1) Store usernames are unique case-insensitively.
-- 2) A username can have at most one pending application.
-- 3) username_available(text) checks both tables for the registration form.

create unique index if not exists stores_username_ci_unique
  on public.stores (lower(username));

create unique index if not exists store_applications_pending_username_ci_unique
  on public.store_applications (lower(username))
  where status = 'pending';

create or replace function public.username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.stores
    where lower(username) = lower(trim(p_username))
  ) and not exists (
    select 1 from public.store_applications
    where status = 'pending' and lower(username) = lower(trim(p_username))
  );
$$;

grant execute on function public.username_available(text) to anon, authenticated;
