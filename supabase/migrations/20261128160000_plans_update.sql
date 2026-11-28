-- 20261128160000_plans_update.sql
-- Plan lineup update:
--   Free:           0 ILS, 15 products, 1 image per product
--   Pro:           15 ILS, 25 products, 2 images per product
--   Business:      25 ILS, 75 products, up to 4 images per product
--   Ultra Business: 100 ILS, unlimited products, 5 images per product
-- Replaces the earlier seeded 19/39 prices.
-- Featuring quota: storefront promotion is a Business/Ultra perk with a
-- monthly hours quota, admin-editable via this table.

alter table public.subscription_plans
  add column if not exists featured_hours_monthly integer not null default 0;

alter table public.subscription_plans drop constraint if exists subscription_plans_id_check;
alter table public.subscription_plans
  add constraint subscription_plans_id_check
  check (id = any (array['free'::text, 'pro'::text, 'business'::text, 'ultra'::text]));

update public.subscription_plans
set name = 'المجانية (Free)',
    subtitle = 'للبداية والتجربة',
    monthly_price = 0,
    max_products = 15,
    features = array['حتى 15 منتجاً نشطاً', 'صورة واحدة لكل منتج', 'صفحة متجر مستقلة ورابط Username', 'إدارة المنتجات والطلبات وإحصائيات أساسية'],
    featured_hours_monthly = 0
where id = 'free';

update public.subscription_plans
set name = 'الاحترافية (Pro)',
    subtitle = 'للمتاجر النشطة التي تنمو باستمرار',
    monthly_price = 15,
    max_products = 25,
    features = array['حتى 25 منتجاً', 'صورتان لكل منتج', 'إحصائيات متقدمة وتقارير', 'تخصيص واجهة المتجر وجدولة العروض وشارة Pro'],
    featured_hours_monthly = 0
where id = 'pro';

update public.subscription_plans
set name = 'الأعمال (Business)',
    subtitle = 'للمتاجر الكبيرة وفرق العمل',
    monthly_price = 25,
    max_products = 75,
    features = array['حتى 75 منتجاً', 'حتى 4 صور لكل منتج', 'إدارة الموظفين والصلاحيات وسجل النشاط', 'إبراز المتجر في الواجهة حتى 24 ساعة شهرياً'],
    featured_hours_monthly = 24
where id = 'business';

insert into public.subscription_plans (id, name, subtitle, monthly_price, max_products, features, featured_hours_monthly)
values (
  'ultra',
  'الأعمال الفائقة (Ultra Business)',
  'للمتاجر الكبرى بلا حدود',
  100,
  1000000,
  array['منتجات غير محدودة', 'حتى 5 صور لكل منتج', 'جميع مزايا Business', 'إبراز المتجر في الواجهة حتى 96 ساعة شهرياً'],
  96
)
on conflict (id) do update
set name = excluded.name,
    subtitle = excluded.subtitle,
    monthly_price = excluded.monthly_price,
    max_products = excluded.max_products,
    features = excluded.features,
    featured_hours_monthly = excluded.featured_hours_monthly;
