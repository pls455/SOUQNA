-- 20261202150000_problem_reports.sql
-- Feature: "Report a problem" for buyers (anonymous allowed) and merchants,
-- reviewed by platform admins. New table, additive only - no existing data
-- or policies touched.
--
-- Security model (same rules as the Dec 2026 audit fixes):
-- - anyone (including anon) can INSERT, but a BEFORE INSERT trigger caps
--   lengths, validates the email shape, rewrites client-supplied identity
--   fields (reporter_id, store_id) so they can never be forged, and
--   rate-limits to 5 reports per email per hour;
-- - only platform admins can SELECT/UPDATE (status workflow + admin note);
-- - admins get a notification on every new report (reuses create_notification
--   from 20261129004000_notify_admins.sql).
--
-- Rollback: drop table public.problem_reports; (drops its triggers/policies).

create table if not exists public.problem_reports (
  id uuid primary key default gen_random_uuid(),
  problem_type text not null check (problem_type in
    ('order', 'payment', 'product', 'store', 'delivery', 'account', 'technical', 'other')),
  email text not null,
  details text not null,
  reporter_name text,
  source text not null default 'buyer' check (source in ('buyer', 'merchant')),
  store_id uuid references public.stores(id) on delete set null,
  reporter_id uuid references public.profiles(id) on delete set null,
  status text not null default 'new' check (status in ('new', 'in_progress', 'answered', 'resolved')),
  admin_note text,
  reply_text text,
  replied_by uuid references public.profiles(id) on delete set null,
  replied_at timestamptz,
  admin_notified_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_problem_reports_status on public.problem_reports(status, created_at desc);

alter table public.problem_reports enable row level security;

drop policy if exists "Anyone can submit problem report" on public.problem_reports;
create policy "Anyone can submit problem report" on public.problem_reports
  for insert with check (true);

drop policy if exists "Admins manage problem reports" on public.problem_reports;
create policy "Admins manage problem reports" on public.problem_reports
  for all using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- Validation + identity rewrite + rate limit. Never trust client fields.
create or replace function public.problem_reports_guard_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.email := lower(btrim(new.email));
  new.details := btrim(new.details);
  new.reporter_name := nullif(btrim(coalesce(new.reporter_name, '')), '');

  if length(new.email) > 320 or new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'email_invalid' using errcode = 'P0001';
  end if;
  if length(new.details) < 5 or length(new.details) > 4000 then
    raise exception 'details_invalid' using errcode = 'P0001';
  end if;
  if length(coalesce(new.reporter_name, '')) > 120 then
    raise exception 'name_too_long' using errcode = 'P0001';
  end if;

  if not public.check_rate_limit('problemreport:' || new.email, 5, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  -- Identity comes from the session, never from the client payload.
  new.reporter_id := auth.uid();
  if new.store_id is not null and (
    auth.uid() is null or not public.is_store_member(new.store_id)
  ) then
    new.store_id := null;
  end if;
  if new.store_id is null then
    new.source := 'buyer';
  end if;

  -- Admin/workflow fields are admin-only; never trust them from an insert.
  new.status := 'new';
  new.admin_note := null;
  new.reply_text := null;
  new.replied_by := null;
  new.replied_at := null;
  new.admin_notified_at := null;
  return new;
end;
$$;

drop trigger if exists trg_problem_reports_guard on public.problem_reports;
create trigger trg_problem_reports_guard
  before insert on public.problem_reports
  for each row execute function public.problem_reports_guard_insert();

-- Notify all active platform admins on every new report.
create or replace function public.notify_admins_on_problem_report()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin record;
begin
  for v_admin in
    select id from public.profiles
    where role in ('platform_owner', 'platform_admin', 'admin') and status = 'active'
  loop
    perform public.create_notification(
      v_admin.id,
      'problem_report_new',
      'بلاغ جديد عن مشكلة',
      'بلاغ (' || NEW.problem_type || ') من ' || coalesce(NEW.reporter_name, NEW.email) || ': ' || left(NEW.details, 120),
      jsonb_build_object('report_id', NEW.id)
    );
  end loop;
  return NEW;
end;
$$;

-- Reply guard: replies are written by admins through the dashboard; cap the
-- length, rate-limit per admin, and stamp who/when from the session.
create or replace function public.problem_reports_guard_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reply_text is not null and (old.reply_text is null or new.reply_text <> old.reply_text) then
    new.reply_text := btrim(new.reply_text);
    if length(new.reply_text) < 2 or length(new.reply_text) > 4000 then
      raise exception 'reply_invalid' using errcode = 'P0001';
    end if;
    if not public.check_rate_limit('reportreply:' || coalesce(auth.uid()::text, 'system'), 20, 3600) then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
    new.replied_by := auth.uid();
    new.replied_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_problem_reports_guard_reply on public.problem_reports;
create trigger trg_problem_reports_guard_reply
  before update on public.problem_reports
  for each row execute function public.problem_reports_guard_reply();

drop trigger if exists trg_notify_admins_problem_report on public.problem_reports;
create trigger trg_notify_admins_problem_report
  after insert on public.problem_reports
  for each row execute function public.notify_admins_on_problem_report();
