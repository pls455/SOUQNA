-- 20261128170000_manual_plan_payments.sql
-- WhatsApp (manual) plan payments: payments rows carry the plan id so the
-- admin can activate the right plan after confirming payment over WhatsApp.
-- Platform admins already have payments policies via is_platform_admin().

alter table public.payments add column if not exists plan_id text;

-- Platform contact defaults (single settings row used by the app bootstrap).
insert into public.platform_settings (id, platform_name, support_whatsapp)
values (1, 'سوقنا', '972569806030')
on conflict (id) do nothing;
