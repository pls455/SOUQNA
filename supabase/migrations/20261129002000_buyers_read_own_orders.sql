-- Buyers can read their own orders (status tracking + notifications context).
create policy "Buyers read own orders"
  on public.orders for select
  using (auth.uid() = buyer_id);
