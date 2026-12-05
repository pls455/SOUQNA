-- Accounts are confirmed by the server only: buyers through the email link, merchants through
-- /api/merchant-signup after the one-time code check. The signup trigger no longer trusts the client's role.
create or replace function public.auto_confirm_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  return new;
end $$;
