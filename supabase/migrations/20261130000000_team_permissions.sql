-- Team feature: real, server-enforced staff permissions + activity log.
-- NOT applied automatically. Review, then apply once.
--
-- Model
--   * staff_members (already exists) is the source of truth for staff.
--   * Owner: everything on the store (unchanged).
--   * Staff (active row, store on Business/Ultra):
--       products  -> only with permissions.manageProducts
--       orders    -> read with manageOrders OR viewAnalytics (analytics is
--                    computed from orders); update only with manageOrders
--       analytics -> store_analytics_daily read with viewAnalytics
--       store settings, plans, payments, invite codes, referral, featured,
--       team management -> owner only (staff get nothing)

-- 1. Helpers --------------------------------------------------------------
create or replace function public.is_store_owner(target_store_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.stores s where s.id = target_store_id and s.owner_id = auth.uid())
$$;

create or replace function public.store_staff_can(target_store_id uuid, perm text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.staff_members sm
    join public.stores s on s.id = sm.store_id
    where sm.store_id = target_store_id
      and sm.user_id = auth.uid()
      and sm.active = true
      and s.plan in ('business', 'ultra')
      and coalesce((sm.permissions ->> perm)::boolean, false)
  )
$$;

-- is_store_member now means OWNER ONLY. Billing, plan changes, invite codes,
-- referral and featured functions all call it, so staff can never reach them.
-- Staff access is granted per table below through store_staff_can().
create or replace function public.is_store_member(target_store_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_store_owner(target_store_id)
$$;

-- 2. Staff rows ----------------------------------------------------------
create unique index if not exists staff_members_store_email_key
  on public.staff_members (store_id, lower(email));
create unique index if not exists staff_members_store_user_key
  on public.staff_members (store_id, user_id) where user_id is not null;

drop policy if exists "Staff read own row" on public.staff_members;
create policy "Staff read own row" on public.staff_members
  for select using (user_id = auth.uid());

-- Only Business/Ultra stores can have staff.
create or replace function public.staff_members_plan_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.stores s where s.id = new.store_id and s.plan in ('business', 'ultra')) then
    raise exception 'staff_requires_business_plan';
  end if;
  return new;
end $$;
drop trigger if exists staff_members_plan_guard on public.staff_members;
create trigger staff_members_plan_guard before insert on public.staff_members
  for each row execute function public.staff_members_plan_guard();

-- 3. Product / order / analytics / store policies ------------------------
drop policy if exists "Store members manage own products" on public.products;
create policy "Store members manage own products" on public.products
  for all
  using (public.is_store_owner(store_id) or public.store_staff_can(store_id, 'manageProducts'))
  with check (public.is_store_owner(store_id) or public.store_staff_can(store_id, 'manageProducts'));

drop policy if exists "Store members read orders" on public.orders;
create policy "Store members read orders" on public.orders
  for select
  using (
    buyer_id = auth.uid()
    or public.is_store_owner(store_id)
    or public.store_staff_can(store_id, 'manageOrders')
    or public.store_staff_can(store_id, 'viewAnalytics')
  );

drop policy if exists "Store members update orders" on public.orders;
create policy "Store members update orders" on public.orders
  for update
  using (public.is_store_owner(store_id) or public.store_staff_can(store_id, 'manageOrders'))
  with check (public.is_store_owner(store_id) or public.store_staff_can(store_id, 'manageOrders'));

drop policy if exists "Store members read analytics" on public.store_analytics_daily;
create policy "Store members read analytics" on public.store_analytics_daily
  for select
  using (public.is_store_owner(store_id) or public.store_staff_can(store_id, 'viewAnalytics') or public.is_platform_admin());

drop policy if exists "Store members manage own store" on public.stores;
create policy "Store members manage own store" on public.stores
  for all using (public.is_store_owner(id)) with check (public.is_store_owner(id));

-- 4. Activity log ---------------------------------------------------------
create table if not exists public.staff_activity (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  staff_id uuid references public.staff_members(id) on delete set null,
  actor_name text not null,
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists staff_activity_store_idx on public.staff_activity (store_id, created_at desc);
alter table public.staff_activity enable row level security;

drop policy if exists "Owners and admins read staff activity" on public.staff_activity;
create policy "Owners and admins read staff activity" on public.staff_activity
  for select using (public.is_store_owner(store_id) or public.is_platform_admin());
-- No insert/update/delete policy: rows are written only by the triggers below.

create or replace function public.log_staff_activity(p_store uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare v_staff public.staff_members;
begin
  select * into v_staff from public.staff_members
   where store_id = p_store and user_id = auth.uid() limit 1;
  if v_staff.id is null then return; end if;  -- owner/admin actions are not logged here
  insert into public.staff_activity (store_id, staff_id, actor_name, action)
  values (p_store, v_staff.id, v_staff.name, p_action);
  update public.staff_members set last_activity = to_char(now() at time zone 'Asia/Gaza', 'YYYY-MM-DD HH24:MI')
   where id = v_staff.id;
end $$;
revoke all on function public.log_staff_activity(uuid, text) from public, anon, authenticated;

create or replace function public.trg_log_product_staff()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_staff_activity(new.store_id, 'أضاف منتجاً: ' || new.name);
  elsif tg_op = 'UPDATE' then
    perform public.log_staff_activity(new.store_id, 'عدّل المنتج: ' || new.name);
  else
    perform public.log_staff_activity(old.store_id, 'حذف المنتج: ' || old.name);
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists trg_log_product_staff on public.products;
create trigger trg_log_product_staff after insert or update or delete on public.products
  for each row execute function public.trg_log_product_staff();

create or replace function public.trg_log_order_staff()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    perform public.log_staff_activity(new.store_id, 'غيّر حالة الطلب ' || new.order_number || ' إلى ' || new.status);
  elsif new.internal_note is distinct from old.internal_note then
    perform public.log_staff_activity(new.store_id, 'حدّث ملاحظة الطلب ' || new.order_number);
  end if;
  return new;
end $$;
drop trigger if exists trg_log_order_staff on public.orders;
create trigger trg_log_order_staff after update on public.orders
  for each row execute function public.trg_log_order_staff();

-- Owner-side team changes (add / permissions / enable-disable / remove).
create or replace function public.trg_log_staff_members()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.staff_activity (store_id, staff_id, actor_name, action)
    values (new.store_id, new.id, new.name, 'تمت دعوة الموظف بصفة ' || new.role);
  elsif tg_op = 'UPDATE' then
    if new.active is distinct from old.active then
      insert into public.staff_activity (store_id, staff_id, actor_name, action)
      values (new.store_id, new.id, new.name, case when new.active then 'أُعيد تفعيل وصول الموظف' else 'تم تعطيل وصول الموظف' end);
    elsif new.permissions is distinct from old.permissions then
      insert into public.staff_activity (store_id, staff_id, actor_name, action)
      values (new.store_id, new.id, new.name, 'تم تعديل صلاحيات الموظف');
    end if;
  else
    insert into public.staff_activity (store_id, staff_id, actor_name, action)
    values (old.store_id, null, old.name, 'تم حذف الموظف من الفريق');
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists trg_log_staff_members on public.staff_members;
create trigger trg_log_staff_members after insert or update or delete on public.staff_members
  for each row execute function public.trg_log_staff_members();
