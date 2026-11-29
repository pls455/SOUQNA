-- NOT applied automatically. Apply only after the owner confirms the daily expiry job.
-- Daily run at 22:05 UTC (00:05-01:05 Palestine time). Skipped quietly where
-- pg_cron cannot be enabled; call public.process_subscription_expiry() from
-- another scheduler in that case.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule('subscription-expiry') where exists (select 1 from cron.job where jobname = 'subscription-expiry');
  perform cron.schedule('subscription-expiry', '5 22 * * *', 'select public.process_subscription_expiry()');
exception when others then
  raise notice 'pg_cron not scheduled: %', sqlerrm;
end $$;
