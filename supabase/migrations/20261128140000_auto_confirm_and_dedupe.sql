-- 20261128140000_auto_confirm_and_dedupe.sql
-- No email confirmation step at this stage (built-in SMTP rate limit also
-- blocks confirmation emails on the free tier).
-- 1) Auto-confirm every new auth user so login works even while the
--    Supabase "Confirm email" setting is still on and the built-in SMTP
--    rate limit blocks confirmation emails.
-- 2) Backfill: confirm the users created while confirmation was on.
-- 3) Guard against duplicate pending store applications for the same email.

create or replace function public.auto_confirm_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email_confirmed_at is null then
    new.email_confirmed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_auto_confirm on auth.users;
create trigger on_auth_user_auto_confirm
  before insert on auth.users
  for each row execute function public.auto_confirm_new_user();

update auth.users set email_confirmed_at = now() where email_confirmed_at is null;

create unique index if not exists store_applications_one_pending_per_email
  on public.store_applications (lower(email))
  where status = 'pending';
