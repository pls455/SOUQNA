-- Seed the platform category taxonomy so products can reference real
-- category UUIDs. The app's built-in fallback categories use the same IDs.
insert into public.categories (id, name, slug, icon_name, product_count, active, sort_order)
values
  ('a0000000-0000-4000-8000-000000000001', 'المنتجات الغذائية والمونة', 'food', 'Utensils', 0, true, 1),
  ('a0000000-0000-4000-8000-000000000002', 'الحرف والخزف اليدوي', 'crafts', 'Palette', 0, true, 2),
  ('a0000000-0000-4000-8000-000000000003', 'الحقائب والجلديات', 'leather', 'ShoppingBag', 0, true, 3),
  ('a0000000-0000-4000-8000-000000000004', 'الإلكترونيات والملحقات', 'tech', 'Headphones', 0, true, 4),
  ('a0000000-0000-4000-8000-000000000005', 'مستلزمات المنزل', 'home', 'Home', 0, true, 5),
  ('a0000000-0000-4000-8000-000000000006', 'العناية الطبيعية', 'care', 'Sparkles', 0, true, 6)
on conflict (id) do nothing;
