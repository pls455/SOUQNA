-- Fixed-window rate limiter used by the Pages Functions (payments, media
-- upload). Rows are keyed by "<scope>:<identifier>" per window.
create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count integer not null default 1
);

alter table public.rate_limits enable row level security;
-- no client policies: only the SECURITY DEFINER function below touches it

-- Returns true and increments when under the limit; false when exceeded.
create or replace function public.check_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_row record;
begin
  insert into public.rate_limits (key, window_start, count)
  values (p_key, v_now, 1)
  on conflict (key) do nothing;

  select * into v_row from public.rate_limits where key = p_key for update;

  if v_now - v_row.window_start > make_interval(secs => p_window_seconds) then
    update public.rate_limits set window_start = v_now, count = 1 where key = p_key;
    return true;
  end if;

  if v_row.count >= p_limit then
    return false;
  end if;

  update public.rate_limits set count = count + 1 where key = p_key;
  return true;
end;
$$;
