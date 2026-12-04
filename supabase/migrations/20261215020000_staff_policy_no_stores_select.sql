-- The staff owner policy read public.stores directly, but logged-in users have no SELECT on every stores
-- column, so any staff_members query failed with 403 (owners could not list staff, staff logins were never detected).
-- Use the existing SECURITY DEFINER helper instead. Same rule: only the store owner (and platform admins, via their own policy).
-- Rollback: recreate the old policy with an EXISTS subquery on public.stores.
begin;
drop policy if exists "Store owners manage staff" on public.staff_members;
create policy "Store owners manage staff" on public.staff_members
  for all using (public.is_store_owner(store_id)) with check (public.is_store_owner(store_id));
commit;
