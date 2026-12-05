-- Require email confirmation for buyer signups. Merchant signups stay auto-confirmed because the merchant
-- application flow already proves the email with a one-time code (store_applications_require_email), and
-- the new account has no powers until the store is approved. Turnstile (when enabled in Supabase Auth)
-- protects both paths against bots.
create or replace function public.auto_confirm_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is null and coalesce(new.raw_user_meta_data ->> 'role', '') = 'merchant' then
    new.email_confirmed_at := now();
  end if;
  return new;
end $$;
