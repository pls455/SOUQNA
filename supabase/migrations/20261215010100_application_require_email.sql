-- Part 2 (no bypass for signed-in users: new accounts are auto-confirmed, so that proves nothing): store_applications inserts from anon/authenticated need a verified email code.
-- Rollback: drop trigger trg_store_applications_require_email on public.store_applications; drop function public.store_applications_require_email();
create or replace function public.store_applications_require_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := coalesce(auth.role(), '');
  v_id uuid;
begin
  -- Direct database / service-role writes and platform admins are trusted.
  if v_role not in ('anon', 'authenticated') or coalesce(public.is_platform_admin(), false) then
    return new;
  end if;
  select id into v_id from public.email_otps
  where email = lower(trim(new.email)) and verified_at > now() - interval '30 minutes' and consumed_at is null
  order by verified_at desc limit 1 for update;
  if v_id is null then
    raise exception 'email_not_verified' using errcode = 'P0001';
  end if;
  update public.email_otps set consumed_at = now() where id = v_id;
  return new;
end;
$$;
drop trigger if exists trg_store_applications_require_email on public.store_applications;
create trigger trg_store_applications_require_email before insert on public.store_applications
  for each row execute function public.store_applications_require_email();
