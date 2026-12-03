-- The merchant settings screen has fields (working hours, order notifications)
-- that had no column, so saving them could never persist.
-- Additive only. Rollback: alter table public.stores drop column working_hours, drop column order_notifications_enabled;
alter table public.stores add column if not exists working_hours text not null default '';
alter table public.stores add column if not exists order_notifications_enabled boolean not null default true;
