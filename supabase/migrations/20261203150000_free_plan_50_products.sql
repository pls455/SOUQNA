-- Free plan allows 50 products (admin can still change it from the plans screen).
update public.subscription_plans
set max_products = 50,
    features = array['حتى 50 منتجاً نشطاً', 'صورة واحدة لكل منتج', 'صفحة متجر مستقلة ورابط Username', 'إدارة المنتجات والطلبات وإحصائيات أساسية']
where id = 'free';
