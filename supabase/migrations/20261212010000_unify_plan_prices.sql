-- Unified plan prices (well below Matjr.ps, Shopify, Zid, Salla) and matching feature text.
-- Limits (max_products, featured hours) are kept as live in the database; only the
-- price and the text that contradicted the numbers change.
-- Rollback: update public.subscription_plans set monthly_price = 25 where id='pro'; ... (60 business, 200 ultra).
update public.subscription_plans set monthly_price = 15,
  features = array['حتى 300 منتجاً','صورتان لكل منتج','إحصائيات متقدمة وتقارير','تخصيص واجهة المتجر وجدولة العروض وشارة Pro','إبراز المتجر في الواجهة حتى 24 ساعة شهرياً']
  where id = 'pro';
update public.subscription_plans set monthly_price = 29,
  features = array['حتى 990 منتجاً','حتى 4 صور لكل منتج','إدارة الموظفين والصلاحيات وسجل النشاط','إبراز المتجر في الواجهة حتى 75 ساعة شهرياً']
  where id = 'business';
update public.subscription_plans set monthly_price = 59,
  features = array['منتجات غير محدودة','حتى 5 صور لكل منتج','جميع مزايا Business','إبراز المتجر في الواجهة حتى 120 ساعة شهرياً']
  where id = 'ultra';
