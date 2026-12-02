-- 20261202120000_store_trust_columns_guard.sql
-- Audit fix (HIGH-1): merchants could PATCH their own stores row over the
-- public API and set verified=true, featured=true, status, rating,
-- review_count and views themselves. The previous guard only protected
-- subscription columns. This replaces the guard function with one that also
-- freezes every trust/admin-owned column for non-admin writers, and adds the
-- missing admin manage policy (until now admin store edits only worked when
-- the admin happened to own the store row).
--
-- Rollback: re-run the original guard function definition from
-- supabase/migrations/20261129200000_subscription_expiry.sql (lines
-- "create or replace function public.guard_store_subscription_columns()")
-- and: drop policy if exists "Admins manage stores" on public.stores;
-- No data is deleted or rewritten by this migration; it only constrains
-- future writes, so rollback needs no data restore.

create or replace function public.guard_store_subscription_columns()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and not coalesce(public.is_platform_admin(), false) then
    if tg_op = 'INSERT' then
      -- subscription columns (previous behaviour)
      new.plan := 'free';
      new.billing_period := 'monthly';
      new.next_plan := null;
      -- trust/admin-owned columns (audit fix)
      new.verified := false;
      new.featured := false;
      new.rating := 0;
      new.review_count := 0;
      new.views := 0;
      new.owner_id := auth.uid();
    else
      -- subscription columns (previous behaviour)
      new.plan := old.plan;
      new.plan_start_date := old.plan_start_date;
      new.plan_end_date := old.plan_end_date;
      new.billing_period := old.billing_period;
      new.next_plan := old.next_plan;
      -- trust/admin-owned columns (audit fix)
      new.verified := old.verified;
      new.featured := old.featured;
      new.status := old.status;
      new.rating := old.rating;
      new.review_count := old.review_count;
      new.views := old.views;
      new.owner_id := old.owner_id;
    end if;
  end if;
  return new;
end;
$$;

-- Platform admins can create/update/suspend/verify/feature any store.
-- Until now admin store writes passed RLS only when the admin personally
-- owned the store row, which silently broke approvals and edits for real
-- merchant applications.
drop policy if exists "Admins manage stores" on public.stores;
create policy "Admins manage stores" on public.stores
  for all using (public.is_platform_admin())
  with check (public.is_platform_admin());
