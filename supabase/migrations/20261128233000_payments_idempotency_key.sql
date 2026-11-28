-- Idempotency key for client-initiated payments: lets a retried checkout
-- (double tap, network retry) return the existing payment instead of
-- creating a duplicate invoice at the gateway.
alter table public.payments add column if not exists idempotency_key text;

create unique index if not exists payments_idempotency_key_key
  on public.payments (idempotency_key)
  where idempotency_key is not null;
