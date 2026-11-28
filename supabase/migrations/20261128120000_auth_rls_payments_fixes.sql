-- SOUQNA fix migration 2026-11-28: auth profile trigger, missing tables, RLS gaps, payments policies, plan seeds.
-- Idempotent: safe to run more than once.

-- 1. Create a profile automatically on signup (client signUp only passes metadata).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  requested_role text;
  safe_role text;
begin
  requested_role := coalesce(new.raw_user_meta_data->>'role', 'buyer');
  -- Never trust client metadata for privileged roles.
  safe_role := case when requested_role in ('buyer', 'merchant') then requested_role else 'buyer' end;
  insert into public.profiles (id, full_name, email, phone, role, region, status)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(coalesce(new.email, ''), '@', 1)),
    coalesce(new.email, ''),
    nullif(new.raw_user_meta_data->>'phone', ''),
    safe_role,
    coalesce(nullif(new.raw_user_meta_data->>'region', ''), 'مدينة غزة'),
    'active'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for existing auth users that have none.
insert into public.profiles (id, full_name, email, phone, role, region, status)
select
  u.id,
  coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), split_part(coalesce(u.email, ''), '@', 1)),
  coalesce(u.email, ''),
  nullif(u.raw_user_meta_data->>'phone', ''),
  case
    when coalesce(u.raw_user_meta_data->>'role', 'buyer') in ('platform_owner', 'platform_admin', 'admin', 'merchant', 'buyer')
      then u.raw_user_meta_data->>'role'
    else 'buyer'
  end,
  coalesce(nullif(u.raw_user_meta_data->>'region', ''), 'مدينة غزة'),
  'active'
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

-- 2. Let users update their own profile, but never escalate their own role/status.
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
  for update using (id = auth.uid() or public.is_platform_admin())
  with check (id = auth.uid() or public.is_platform_admin());

create or replace function public.prevent_profile_privilege_change()
returns trigger
language plpgsql
as $$
begin
  if (new.role is distinct from old.role or new.status is distinct from old.status)
     and not public.is_platform_admin() then
    raise exception 'Only platform admins can change role or status';
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_profile_privilege_change on public.profiles;
create trigger prevent_profile_privilege_change
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_change();

-- 3. Missing table: store onboarding applications.
create table if not exists public.store_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid references public.profiles(id) on delete set null,
  store_name text not null,
  username text not null,
  owner_name text not null,
  email text not null,
  phone text not null,
  whatsapp text not null,
  region text not null,
  description text not null default '',
  proof_document_url text not null default '',
  proof_document_name text not null default '',
  proof_summary text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'needs_info')),
  rejection_reason text,
  info_request_note text,
  submitted_at timestamptz not null default now()
);

alter table public.store_applications enable row level security;

drop policy if exists "Anyone can submit application" on public.store_applications;
create policy "Anyone can submit application" on public.store_applications
  for insert with check (true);

drop policy if exists "Applicants and admins read applications" on public.store_applications;
create policy "Applicants and admins read applications" on public.store_applications
  for select using (public.is_platform_admin() or applicant_id = auth.uid());

drop policy if exists "Admins update applications" on public.store_applications;
create policy "Admins update applications" on public.store_applications
  for update using (public.is_platform_admin()) with check (public.is_platform_admin());

-- 4. Other missing tables used by the app.
create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  author text not null,
  rating integer not null check (rating between 1 and 5),
  comment text not null,
  created_at timestamptz not null default now()
);
alter table public.product_reviews enable row level security;
drop policy if exists "Public read reviews" on public.product_reviews;
create policy "Public read reviews" on public.product_reviews for select using (true);
drop policy if exists "Authenticated write reviews" on public.product_reviews;
create policy "Authenticated write reviews" on public.product_reviews
  for insert with check (auth.uid() is not null);

create table if not exists public.store_analytics_daily (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  metric_date date not null,
  visits integer not null default 0,
  product_views integer not null default 0,
  orders_count integer not null default 0,
  sales_amount numeric(10,2) not null default 0,
  unique (store_id, metric_date)
);
alter table public.store_analytics_daily enable row level security;
drop policy if exists "Store members read analytics" on public.store_analytics_daily;
create policy "Store members read analytics" on public.store_analytics_daily
  for select using (public.is_store_member(store_id) or public.is_platform_admin());

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_percent integer not null check (discount_percent between 1 and 90),
  scope text not null,
  usage_count integer not null default 0,
  max_usage integer not null default 100,
  active boolean not null default true,
  expires_at date not null
);
alter table public.coupons enable row level security;
drop policy if exists "Public read active coupons" on public.coupons;
create policy "Public read active coupons" on public.coupons
  for select using (active = true and expires_at >= current_date);
drop policy if exists "Admins manage coupons" on public.coupons;
create policy "Admins manage coupons" on public.coupons
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('product', 'store')),
  target_id uuid not null,
  target_name text not null,
  reason text not null,
  reporter_label text not null,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);
alter table public.content_reports enable row level security;
drop policy if exists "Anyone can report content" on public.content_reports;
create policy "Anyone can report content" on public.content_reports for insert with check (true);
drop policy if exists "Admins manage reports" on public.content_reports;
create policy "Admins manage reports" on public.content_reports
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());

create table if not exists public.order_complaints (
  id uuid primary key default gen_random_uuid(),
  order_number text not null,
  store_name text not null,
  customer_name text not null,
  subject text not null,
  status text not null default 'open' check (status in ('open', 'investigating', 'resolved')),
  created_at timestamptz not null default now()
);
alter table public.order_complaints enable row level security;
drop policy if exists "Anyone can file complaint" on public.order_complaints;
create policy "Anyone can file complaint" on public.order_complaints for insert with check (true);
drop policy if exists "Admins manage complaints" on public.order_complaints;
create policy "Admins manage complaints" on public.order_complaints
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor text not null,
  action text not null,
  target text not null,
  details text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'danger')),
  created_at timestamptz not null default now()
);
alter table public.audit_logs enable row level security;
drop policy if exists "Admins read audit logs" on public.audit_logs;
create policy "Admins read audit logs" on public.audit_logs
  for select using (public.is_platform_admin());

-- 5. Payments: server functions act with the merchant's own session, so the
-- merchant (store member) and platform admins can create/read/update rows.
drop policy if exists "Store members create payments" on public.payments;
create policy "Store members create payments" on public.payments
  for insert with check (public.is_store_member(store_id) or public.is_platform_admin());

drop policy if exists "Store members read payments" on public.payments;
create policy "Store members read payments" on public.payments
  for select using (public.is_store_member(store_id) or public.is_platform_admin());

drop policy if exists "Store members update payments" on public.payments;
create policy "Store members update payments" on public.payments
  for update using (public.is_store_member(store_id) or public.is_platform_admin())
  with check (public.is_store_member(store_id) or public.is_platform_admin());

drop policy if exists "Admins read payment events" on public.payment_events;
create policy "Admins read payment events" on public.payment_events
  for select using (public.is_platform_admin());

drop policy if exists "Admins read webhook events" on public.payment_webhook_events;
create policy "Admins read webhook events" on public.payment_webhook_events
  for select using (public.is_platform_admin());

-- 6. Seed the subscription plans from the product spec (Free 0 / Pro 19 / Business 39 ILS).
insert into public.subscription_plans (id, name, subtitle, monthly_price, max_products, features) values
  ('free', 'مجانية', 'للبداية والتجربة', 0, 50,
   array['50 منتجاً نشطاً', 'إدارة المنتجات والطلبات', 'رابط متجر', 'إحصائيات أساسية']),
  ('pro', 'Pro', 'للمتاجر النامية', 19, 300,
   array['300 منتج', 'إحصائيات متقدمة', 'تقارير', 'تخصيص واجهة المتجر', 'جدولة العروض', 'إزالة إعلانات المنصة من صفحة المتجر', 'شارة Pro']),
  ('business', 'Business', 'للفرق والمشاريع الأكبر', 39, 1000000,
   array['منتجات غير محدودة', 'جميع مزايا Pro', 'حتى 5 موظفين', 'صلاحيات', 'تقارير متقدمة', 'أدوات تسويق'])
on conflict (id) do nothing;
