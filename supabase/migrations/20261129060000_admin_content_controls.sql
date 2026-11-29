-- Admin content controls: homepage hero fields + full category management.
-- 1) Hero copy/image lives on platform_settings (id = 1), publicly readable
--    like the rest of the settings, updatable by platform admins only.
alter table public.platform_settings
  add column if not exists hero_badge text,
  add column if not exists hero_title text,
  add column if not exists hero_subtitle text,
  add column if not exists hero_primary_label text,
  add column if not exists hero_secondary_label text,
  add column if not exists hero_image_url text;

update public.platform_settings set
  hero_badge = coalesce(hero_badge, 'منصة التجارة المحلية في قطاع غزة'),
  hero_title = coalesce(hero_title, 'تسوّق مباشرة من متاجر غزة الموثقة بكل ثقة وسهولة'),
  hero_subtitle = coalesce(hero_subtitle, 'اكتشف المنتجات المحلية والمونة والحرف اليدوية، وأتمم طلبك مباشرة كضيف أو عبر واتساب دون تعقيد.'),
  hero_primary_label = coalesce(hero_primary_label, 'تصفح كافة المنتجات'),
  hero_secondary_label = coalesce(hero_secondary_label, 'البحث حسب المنطقة')
where id = 1;

-- 2) Category management: until now only "Public read active categories"
--    existed, so admin edits never persisted. Admins get full CRUD and can
--    also read hidden (active = false) categories.
create policy "Admins read all categories" on public.categories
  for select using (public.is_platform_admin());

create policy "Admins insert categories" on public.categories
  for insert with check (public.is_platform_admin());

create policy "Admins update categories" on public.categories
  for update using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy "Admins delete categories" on public.categories
  for delete using (public.is_platform_admin());
