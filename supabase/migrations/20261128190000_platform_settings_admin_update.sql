-- Allow platform admins to update the single settings row (maintenance mode,
-- support WhatsApp, etc.). Public read policy already exists.
drop policy if exists "Admins update platform settings" on public.platform_settings;
create policy "Admins update platform settings" on public.platform_settings
  for update using (public.is_platform_admin()) with check (public.is_platform_admin());
