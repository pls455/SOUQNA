-- 20261202130000_insert_safety.sql
-- Audit fix (HIGH-3): anonymous callers could insert orders,
-- store_applications, content_reports, order_complaints and error_logs
-- directly through PostgREST with no validation and no rate limit.
--
-- What changes:
-- 1) store_applications: applicant_id must be null or the caller's own uid,
--    plus a per-email rate limit (5/hour). Guest browsing still works;
--    signed-in applicants are unaffected (the client always passes its own
--    uid or null).
-- 2) orders: a BEFORE INSERT trigger recomputes item prices, subtotal,
--    delivery fee and total from the live products/stores tables (client
--    prices are rewritten, not trusted), rejects unknown/cross-store items,
--    and rate-limits to 10 orders per phone per hour. Guest checkout keeps
--    working unchanged - the client payload shape is untouched.
-- 3) content_reports / order_complaints: per-key rate limits (10/hour).
-- 4) error_logs: anonymous direct inserts revoked; the /api/log-error
--    function now writes with the service role, and signed-in clients keep
--    direct insert.
--
-- Rollback: run the DROP/CREATE statements listed at the bottom of this
-- file (commented). No existing rows are modified or deleted.

-- 1) store_applications ----------------------------------------------------
drop policy if exists "Anyone can submit application" on public.store_applications;
create policy "Anyone can submit application" on public.store_applications
  for insert with check (applicant_id is null or applicant_id = auth.uid());

create or replace function public.store_applications_guard_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.check_rate_limit('storeapp:' || lower(coalesce(new.email, 'unknown')), 5, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_store_applications_guard on public.store_applications;
create trigger trg_store_applications_guard
  before insert on public.store_applications
  for each row execute function public.store_applications_guard_insert();

-- 2) orders ----------------------------------------------------------------
create or replace function public.orders_validate_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_price numeric;
  v_product_store uuid;
  v_qty integer;
  v_sub numeric := 0;
  v_fee numeric := null;
  v_store_fees jsonb;
  v_store_name text;
begin
  -- Spam guard: 10 orders per phone per hour (covers guest checkout).
  if not public.check_rate_limit('order:' || regexp_replace(coalesce(new.customer_phone, ''), '\D', '', 'g'), 10, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  if jsonb_typeof(new.items) is distinct from 'array' or jsonb_array_length(new.items) = 0 then
    raise exception 'items_invalid' using errcode = 'P0001';
  end if;

  select s.delivery_fees, s.name into v_store_fees, v_store_name
  from public.stores s where s.id = new.store_id and s.status = 'approved';
  if not found then
    raise exception 'store_unavailable' using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(new.items) loop
    v_qty := greatest(1, coalesce(nullif(v_item->>'quantity', '')::integer, 1));
    select p.price, p.store_id into v_price, v_product_store
    from public.products p
    where p.id = nullif(v_item->>'productId', '')::uuid and p.archived = false;
    if v_price is null then
      raise exception 'unknown_product' using errcode = 'P0001';
    end if;
    if v_product_store is distinct from new.store_id then
      raise exception 'product_store_mismatch' using errcode = 'P0001';
    end if;
    -- Rewrite the item's price from the database; keep client display fields.
    v_items := v_items || jsonb_set(v_item, '{price}', to_jsonb(v_price), true);
    v_sub := v_sub + v_price * v_qty;
  end loop;

  -- Delivery fee from the store's own fee table for the region, when set.
  if v_store_fees ? new.region then
    v_fee := (v_store_fees ->> new.region)::numeric;
  end if;

  new.items := v_items;
  new.subtotal := v_sub;
  new.delivery_fee := v_fee;
  new.total := v_sub + coalesce(v_fee, 0);
  new.store_name := v_store_name;
  return new;
end;
$$;

drop trigger if exists trg_orders_validate_insert on public.orders;
create trigger trg_orders_validate_insert
  before insert on public.orders
  for each row execute function public.orders_validate_insert();

-- 3) reports / complaints rate limits --------------------------------------
create or replace function public.content_reports_guard_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.check_rate_limit('report:' || lower(coalesce(new.reporter_label, 'unknown')), 10, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_content_reports_guard on public.content_reports;
create trigger trg_content_reports_guard
  before insert on public.content_reports
  for each row execute function public.content_reports_guard_insert();

create or replace function public.order_complaints_guard_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.check_rate_limit('complaint:' || coalesce(new.order_number, 'unknown'), 5, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_order_complaints_guard on public.order_complaints;
create trigger trg_order_complaints_guard
  before insert on public.order_complaints
  for each row execute function public.order_complaints_guard_insert();

-- 4) error_logs ------------------------------------------------------------
-- Direct anonymous inserts are revoked: the /api/log-error Pages Function
-- writes with the service role (rate-limited per IP there). Signed-in
-- clients keep direct insert.
drop policy if exists "Anyone can log errors" on public.error_logs;
create policy "Authenticated log errors" on public.error_logs
  for insert with check (auth.uid() is not null);

-- Rollback reference (do not run):
--   drop policy if exists "Authenticated log errors" on public.error_logs;
--   create policy "Anyone can log errors" on public.error_logs for insert with check (true);
--   drop trigger if exists trg_orders_validate_insert on public.orders;
--   drop trigger if exists trg_store_applications_guard on public.store_applications;
--   drop trigger if exists trg_content_reports_guard on public.content_reports;
--   drop trigger if exists trg_order_complaints_guard on public.order_complaints;
--   drop policy if exists "Anyone can submit application" on public.store_applications;
--   create policy "Anyone can submit application" on public.store_applications for insert with check (true);
