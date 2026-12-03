-- Phase 9 (allowed parts only): ads structure with manual admin-recorded
-- credit (no pricing, no automatic deductions), and buyer referral tracking
-- without any rewards issuance.

-- ---------------------------------------------------------------------------
-- 1) Ad campaigns: merchants request, admin approves, buyers see the badge.
-- ---------------------------------------------------------------------------
create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid references public.products(id) on delete cascade,
  title text not null,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'paused', 'rejected', 'ended')),
  starts_at timestamptz,
  ends_at timestamptz,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ad_campaigns enable row level security;

-- Buyers see only currently active campaigns (drives the "إعلان ممول" badge).
drop policy if exists "Public read active campaigns" on public.ad_campaigns;
create policy "Public read active campaigns" on public.ad_campaigns
  for select using (status = 'active');

drop policy if exists "Store members read own campaigns" on public.ad_campaigns;
create policy "Store members read own campaigns" on public.ad_campaigns
  for select using (public.is_store_member(store_id) or public.is_platform_admin());

drop policy if exists "Store members request campaigns" on public.ad_campaigns;
create policy "Store members request campaigns" on public.ad_campaigns
  for insert with check (public.is_store_member(store_id) and status = 'pending');

-- Merchants may pause/resume/retitle their own campaigns; only admins may
-- approve, reject or end them (enforced by the guard trigger below).
drop policy if exists "Store members update own campaigns" on public.ad_campaigns;
create policy "Store members update own campaigns" on public.ad_campaigns
  for update using (public.is_store_member(store_id)) with check (public.is_store_member(store_id));

drop policy if exists "Admins manage campaigns" on public.ad_campaigns;
create policy "Admins manage campaigns" on public.ad_campaigns
  for all using (public.is_platform_admin()) with check (public.is_platform_admin());

create or replace function public.ad_campaigns_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_platform_admin() then
    new.updated_at := now();
    return new;
  end if;
  -- Merchants can only toggle between active and paused on their own
  -- campaigns, or edit the title/dates of a pending request.
  if new.store_id is distinct from old.store_id
     or new.product_id is distinct from old.product_id then
    raise exception 'Campaign store and product cannot change';
  end if;
  if old.status = 'pending' then
    if new.status <> 'pending' then
      raise exception 'Only the admin can approve or reject a campaign request';
    end if;
  elsif (old.status = 'active' and new.status = 'paused')
     or (old.status = 'paused' and new.status = 'active') then
    null;
  else
    raise exception 'Status change not allowed for merchants';
  end if;
  new.admin_note := old.admin_note;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists ad_campaigns_guard_update on public.ad_campaigns;
create trigger ad_campaigns_guard_update
  before update on public.ad_campaigns
  for each row execute function public.ad_campaigns_guard_update();

-- ---------------------------------------------------------------------------
-- 2) Manual ad credit ledger: admins record top-ups agreed over WhatsApp.
--    No pricing and no automatic deductions anywhere.
-- ---------------------------------------------------------------------------
create table if not exists public.ad_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  amount numeric(10,2) not null check (amount <> 0),
  kind text not null default 'manual_credit' check (kind in ('manual_credit', 'adjustment')),
  note text not null default '',
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.ad_credit_transactions enable row level security;

drop policy if exists "Store members read own ad credit" on public.ad_credit_transactions;
create policy "Store members read own ad credit" on public.ad_credit_transactions
  for select using (public.is_store_member(store_id) or public.is_platform_admin());

drop policy if exists "Admins record ad credit" on public.ad_credit_transactions;
create policy "Admins record ad credit" on public.ad_credit_transactions
  for insert with check (public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- 3) Ad impressions and clicks.
-- ---------------------------------------------------------------------------
create table if not exists public.ad_events (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  kind text not null check (kind in ('impression', 'click')),
  created_at timestamptz not null default now()
);
create index if not exists idx_ad_events_campaign on public.ad_events (campaign_id, kind);
alter table public.ad_events enable row level security;

drop policy if exists "Anyone records ad events" on public.ad_events;
create policy "Anyone records ad events" on public.ad_events
  for insert with check (
    exists (select 1 from public.ad_campaigns c where c.id = campaign_id and c.status = 'active')
  );

drop policy if exists "Store members read own ad events" on public.ad_events;
create policy "Store members read own ad events" on public.ad_events
  for select using (
    exists (
      select 1 from public.ad_campaigns c
      where c.id = campaign_id and (public.is_store_member(c.store_id) or public.is_platform_admin())
    )
  );

-- ---------------------------------------------------------------------------
-- 4) Buyer referral tracking (attribution only, no rewards).
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists referral_code text;
create unique index if not exists idx_profiles_referral_code on public.profiles (referral_code)
  where referral_code is not null;

create table if not exists public.buyer_referrals (
  id uuid primary key default gen_random_uuid(),
  referral_code text not null,
  referrer_id uuid not null references public.profiles(id) on delete cascade,
  referee_id uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.buyer_referrals enable row level security;

drop policy if exists "Users read own referrals" on public.buyer_referrals;
create policy "Users read own referrals" on public.buyer_referrals
  for select using (auth.uid() = referrer_id or auth.uid() = referee_id);

-- Lazily create (or return) the signed-in user's referral code.
create or replace function public.ensure_my_referral_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
begin
  if auth.uid() is null then
    return null;
  end if;
  select referral_code into v_code from public.profiles where id = auth.uid();
  if v_code is not null then
    return v_code;
  end if;
  loop
    v_code := upper(substr(extensions.digest(auth.uid()::text || clock_timestamp()::text, 'sha256')::text, 3, 6));
    begin
      update public.profiles set referral_code = v_code where id = auth.uid() and referral_code is null;
      if found then
        return v_code;
      end if;
    exception when unique_violation then
      -- collision, try another code
    end;
    select referral_code into v_code from public.profiles where id = auth.uid();
    if v_code is not null then
      return v_code;
    end if;
  end loop;
end;
$$;

grant execute on function public.ensure_my_referral_code() to authenticated;

-- Attribute the signed-in user to a referral code. First attribution wins;
-- self-referrals and unknown codes are rejected.
create or replace function public.attribute_referral(p_code text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_referrer uuid;
begin
  if auth.uid() is null then
    return json_build_object('ok', false, 'error', 'not_signed_in');
  end if;
  select id into v_referrer from public.profiles where referral_code = upper(btrim(coalesce(p_code, '')));
  if v_referrer is null then
    return json_build_object('ok', false, 'error', 'unknown_code');
  end if;
  if v_referrer = auth.uid() then
    return json_build_object('ok', false, 'error', 'self_referral');
  end if;
  if exists (select 1 from public.buyer_referrals where referee_id = auth.uid()) then
    return json_build_object('ok', false, 'error', 'already_attributed');
  end if;
  insert into public.buyer_referrals (referral_code, referrer_id, referee_id)
  values (upper(btrim(p_code)), v_referrer, auth.uid());
  return json_build_object('ok', true);
exception when unique_violation then
  return json_build_object('ok', false, 'error', 'already_attributed');
end;
$$;

grant execute on function public.attribute_referral(text) to authenticated;
