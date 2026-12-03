-- Phase 1 security hardening (defense in depth; RLS already blocks these today).
-- 1) Nobody on the public API needs TRUNCATE / REFERENCES / TRIGGER on any table.
-- 2) Internal tables are not reachable from the public API at all (only SECURITY DEFINER functions
--    and the service role touch them).
-- 3) Coupon codes are no longer readable by every visitor (coupons are validated server-side in a later phase).
-- Rollback: grant truncate, references, trigger on all tables in schema public to anon, authenticated;
--   grant all on public.integration_secrets, public.rate_limits, public.webhook_events, public.payment_webhook_events, public.error_logs to anon, authenticated;
--   create policy "Public read active coupons" on public.coupons for select using (active = true and expires_at >= current_date);
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke all on public.integration_secrets, public.rate_limits, public.webhook_events,
  public.payment_webhook_events, public.payment_events, public.error_logs, public.audit_logs
  from anon;
revoke all on public.integration_secrets, public.rate_limits, public.webhook_events,
  public.payment_webhook_events from authenticated;
drop policy if exists "Public read active coupons" on public.coupons;
