-- Self-hosted client error monitoring: the SPA posts runtime errors to
-- /api/log-error, which inserts here. Write-only for clients; platform
-- admins can read from the admin console.

create table if not exists public.error_logs (
  id uuid primary key default gen_random_uuid(),
  message text not null,
  stack text,
  url text,
  user_agent text,
  source text not null default 'client',
  created_at timestamptz not null default now()
);

alter table public.error_logs enable row level security;

drop policy if exists "Anyone can log errors" on public.error_logs;
create policy "Anyone can log errors" on public.error_logs
  for insert with check (true);

drop policy if exists "Admins read error logs" on public.error_logs;
create policy "Admins read error logs" on public.error_logs
  for select using (is_platform_admin());
