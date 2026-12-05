-- Merchants must not write the public counters. Counters are written only by SECURITY DEFINER code
-- (record_product_view, orders_sold_count_delta). Column-level grants replace the table-level ones for authenticated.
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ') into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'products' and column_name not in ('sold_count', 'views');
  revoke insert, update on public.products from authenticated;
  execute format('grant insert (%s), update (%s) on public.products to authenticated', cols, cols);
end $$;
