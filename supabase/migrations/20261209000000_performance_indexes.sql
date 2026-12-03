-- Phase 8: performance indexes for the hot read paths.
create index if not exists idx_orders_store_created on public.orders (store_id, created_at desc);
create index if not exists idx_orders_buyer on public.orders (buyer_id) where buyer_id is not null;
create index if not exists idx_orders_status on public.orders (status);
create index if not exists idx_products_store_active on public.products (store_id) where archived = false;
create index if not exists idx_products_category_active on public.products (category_id) where archived = false;
create index if not exists idx_products_sold_count on public.products (sold_count desc) where archived = false;
create index if not exists idx_product_reviews_product on public.product_reviews (product_id);
create index if not exists idx_store_follows_store on public.store_follows (store_id);
create index if not exists idx_wishlist_items_product on public.wishlist_items (product_id);
create index if not exists idx_product_variants_product on public.product_variants (product_id);
