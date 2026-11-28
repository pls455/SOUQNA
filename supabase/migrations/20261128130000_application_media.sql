-- SOUQNA fix migration 2026-11-28 (2): store application media columns.
alter table public.store_applications
  add column if not exists logo_url text not null default '',
  add column if not exists cover_url text not null default '';
