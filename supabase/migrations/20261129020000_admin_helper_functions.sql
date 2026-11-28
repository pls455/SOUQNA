-- Admin helper functions that existed only on the live database.
-- Captured from the live DB so a fresh rebuild matches production.

create extension if not exists pgcrypto;
create extension if not exists "uuid-ossp";

create or replace function public.current_profile_role()
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select p.role from public.profiles p
  where p.id = auth.uid() and p.status = 'active'
  limit 1
$$;

create or replace function public.is_platform_owner()
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(public.current_profile_role() = 'platform_owner', false)
$$;

create or replace function public.set_platform_admin_status(target_user_id uuid, next_status text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not public.is_platform_owner() then
    raise exception 'platform_owner_required';
  end if;
  if next_status not in ('active', 'blocked') then
    raise exception 'invalid_status';
  end if;
  update public.profiles
  set status = next_status
  where id = target_user_id and role in ('platform_admin', 'admin');
end;
$$;
