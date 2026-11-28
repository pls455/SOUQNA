-- 20261128180000_invite_codes.sql
-- Invite codes:
--  A) Founding codes: the first 10 registered stores each get exactly one
--     single-use code to give another merchant: 15% off Business, 10% off
--     Pro, discount applies for the first 2 months.
--  B) Admin codes: the admin publishes codes with custom uses, discount
--     percentages, duration and expiry.

create table if not exists public.invite_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  kind text not null check (kind in ('founding_store', 'admin')),
  store_id uuid null references public.stores(id) on delete cascade,
  discount_pro_percent integer not null default 10,
  discount_business_percent integer not null default 15,
  discount_ultra_percent integer not null default 0,
  discount_months integer not null default 2,
  max_uses integer not null default 1,
  uses_count integer not null default 0,
  expires_at timestamptz null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.invite_code_redemptions (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.invite_codes(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  plan_id text not null,
  discount_percent integer not null,
  discount_months integer not null,
  redeemed_at timestamptz not null default now()
);

alter table public.invite_codes enable row level security;
alter table public.invite_code_redemptions enable row level security;

drop policy if exists "Admins manage invite codes" on public.invite_codes;
create policy "Admins manage invite codes" on public.invite_codes
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists "Stores read own invite codes" on public.invite_codes;
create policy "Stores read own invite codes" on public.invite_codes
  for select using (store_id is not null and public.is_store_member(store_id));

drop policy if exists "Admins read redemptions" on public.invite_code_redemptions;
create policy "Admins read redemptions" on public.invite_code_redemptions
  for select using (public.is_platform_admin());

drop policy if exists "Stores read own redemptions" on public.invite_code_redemptions;
create policy "Stores read own redemptions" on public.invite_code_redemptions
  for select using (public.is_store_member(store_id));

-- The first 10 registered stores (by created_at) each get exactly one code.
-- Returns the code, or null when the store is not a founding store.
create or replace function public.get_store_invite_code(p_store_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  is_founding boolean;
  existing_code text;
  new_code text;
begin
  if not public.is_store_member(p_store_id) and not public.is_platform_admin() then
    return null;
  end if;

  select c.code into existing_code
  from public.invite_codes c
  where c.kind = 'founding_store' and c.store_id = p_store_id
  limit 1;
  if existing_code is not null then
    return existing_code;
  end if;

  select (select count(*) from public.stores s2 where s2.created_at <= s.created_at) <= 10
    into is_founding
  from public.stores s
  where s.id = p_store_id;
  if not coalesce(is_founding, false) then
    return null;
  end if;

  new_code := 'SOUQNA-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.invite_codes (code, kind, store_id, max_uses)
  values (new_code, 'founding_store', p_store_id, 1)
  on conflict (code) do nothing;
  return new_code;
end;
$$;

-- Validation for the registration/payment flow. Answers without exposing rows.
create or replace function public.validate_invite_code(p_code text, p_store_id uuid, p_plan_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.invite_codes%rowtype;
  discount int;
begin
  select * into c from public.invite_codes where upper(code) = upper(trim(p_code));
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'كود الدعوة غير موجود.');
  end if;
  if not c.active then
    return jsonb_build_object('valid', false, 'reason', 'كود الدعوة معطل.');
  end if;
  if c.expires_at is not null and c.expires_at < now() then
    return jsonb_build_object('valid', false, 'reason', 'انتهت صلاحية كود الدعوة.');
  end if;
  if c.uses_count >= c.max_uses then
    return jsonb_build_object('valid', false, 'reason', 'تم استهلاك كود الدعوة.');
  end if;
  if c.store_id is not null and c.store_id = p_store_id then
    return jsonb_build_object('valid', false, 'reason', 'لا يمكن استخدام كود متجرك لنفسك.');
  end if;
  discount := case p_plan_id
    when 'pro' then c.discount_pro_percent
    when 'business' then c.discount_business_percent
    when 'ultra' then c.discount_ultra_percent
    else 0
  end;
  if p_plan_id not in ('pro', 'business', 'ultra') then
    return jsonb_build_object('valid', false, 'reason', 'الكود لا ينطبق على هذه الخطة.');
  end if;
  if discount <= 0 then
    return jsonb_build_object('valid', false, 'reason', 'الكود لا يمنح خصماً على هذه الخطة.');
  end if;
  return jsonb_build_object(
    'valid', true,
    'code_id', c.id,
    'discount_percent', discount,
    'discount_months', c.discount_months
  );
end;
$$;

-- Redemption happens when the payment is activated (manual or automatic),
-- so an unpaid request never burns a single-use code.
create or replace function public.redeem_invite_code(p_code_id uuid, p_store_id uuid, p_plan_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.invite_codes%rowtype;
  discount int;
begin
  update public.invite_codes
  set uses_count = uses_count + 1
  where id = p_code_id and active and uses_count < max_uses
    and (expires_at is null or expires_at >= now())
  returning * into c;
  if not found then
    return false;
  end if;
  discount := case p_plan_id
    when 'pro' then c.discount_pro_percent
    when 'business' then c.discount_business_percent
    when 'ultra' then c.discount_ultra_percent
    else 0
  end;
  insert into public.invite_code_redemptions (code_id, store_id, plan_id, discount_percent, discount_months)
  values (p_code_id, p_store_id, p_plan_id, discount, c.discount_months);
  return true;
end;
$$;

grant execute on function public.get_store_invite_code(uuid) to authenticated;
grant execute on function public.validate_invite_code(text, uuid, text) to authenticated;
grant execute on function public.redeem_invite_code(uuid, uuid, text) to authenticated;

-- Payments carry the invite code so activation can redeem it.
alter table public.payments add column if not exists invite_code_id uuid null;
alter table public.payments add column if not exists discount_percent integer null;
alter table public.payments add column if not exists discount_months integer null;
