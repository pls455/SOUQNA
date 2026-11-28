-- The ultra plan tier was added to subscription_plans but stores_plan_check
-- still rejected it, so activating an Ultra payment failed to update the
-- store row (and silently left the store on free with no featured quota).
alter table public.stores drop constraint stores_plan_check;
alter table public.stores add constraint stores_plan_check
  check (plan = any (array['free'::text, 'pro'::text, 'business'::text, 'ultra'::text]));
