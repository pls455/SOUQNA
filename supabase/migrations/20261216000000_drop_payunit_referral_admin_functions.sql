-- Remove dead PayUnit / referral-admin database objects (approved by Karam).
-- Verified before running: no callers in code, no other function, policy,
-- trigger or cron job references them, and the three tables hold 0 rows.
-- Rollback definitions: souqna-db-cleanup-backup.sql (kept outside the repo).
do $$
begin
  if (select count(*) from public.payment_events) > 0
     or (select count(*) from public.payment_webhook_events) > 0
     or (select count(*) from public.webhook_events) > 0 then
    raise exception 'tables are not empty, aborting';
  end if;
end $$;

drop function if exists public.payunit_activate_invoice_paid(text, text, uuid, text);
drop function if exists public.admin_list_referrals();
drop function if exists public.admin_revoke_referral_reward(uuid);

drop table if exists public.payment_events;
drop table if exists public.payment_webhook_events;
drop table if exists public.webhook_events;
