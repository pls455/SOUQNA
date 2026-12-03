-- Pending stores: a merchant who submits an application gets a store row
-- right away with status 'pending', so they can enter their dashboard and add
-- products (free plan limits) while waiting for admin approval.
--
-- Visibility is unchanged and already safe:
--   * stores: "Public read approved stores" = status 'approved' OR owner (so a
--     pending store is readable only by its owner and admins).
--   * products: public read requires the store to be 'approved'.
--   * orders: orders_validate_insert already rejects any store that is not
--     'approved' (store_unavailable).
--   * guard_store_subscription_columns already freezes status/verified/plan for
--     non-admins, so a merchant cannot approve their own store.
--
-- Rollback:
--   delete from public.stores where status = 'pending';  -- only if none are wanted
--   drop trigger if exists trg_store_applications_create_pending_store on public.store_applications;
--   drop function if exists public.create_pending_store_for_application();
--   alter table public.stores drop constraint stores_status_check;
--   alter table public.stores add constraint stores_status_check
--     check (status = any (array['approved','suspended','archived']));

alter table public.stores drop constraint if exists stores_status_check;
alter table public.stores add constraint stores_status_check
  check (status = any (array['pending'::text, 'approved'::text, 'suspended'::text, 'archived'::text]));

create or replace function public.create_pending_store_for_application()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s record;
begin
  -- Only applications tied to a signed-in applicant get a store (they own it).
  if new.applicant_id is null then
    return new;
  end if;
  select id, status, owner_id into s from public.stores where lower(username) = lower(new.username);
  if not found then
    insert into public.stores (
      owner_id, name, username, owner_name, email, phone, whatsapp, region,
      description, cover_image_url, logo_text, verified, featured, status,
      rating, review_count, plan, plan_start_date, plan_end_date, billing_period,
      delivery_fees, policies, views
    ) values (
      new.applicant_id, new.store_name, new.username, new.owner_name, new.email,
      new.phone, new.whatsapp, new.region, new.description,
      coalesce(new.cover_url, ''), coalesce(nullif(left(btrim(new.store_name), 1), ''), 'م'),
      false, false, 'pending', 0, 0, 'free', public.local_today(),
      public.add_plan_months(public.local_today(), 1), 'monthly',
      jsonb_build_object(new.region, 10),
      'الدفع بالتنسيق المباشر مع المتجر عند الاستلام.', 0
    );
  elsif s.owner_id = new.applicant_id and s.status = 'archived' then
    -- Re-applying after a rejection: reopen the same store as pending.
    update public.stores set status = 'pending' where id = s.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_store_applications_create_pending_store on public.store_applications;
create trigger trg_store_applications_create_pending_store
  after insert on public.store_applications
  for each row execute function public.create_pending_store_for_application();
