-- In-app notifications: table + RLS + triggers that generate notifications
-- for the events the platform already records (orders, order status,
-- store applications, payments). Clients can only read/mark-read their own;
-- inserts happen only through the SECURITY DEFINER trigger functions below.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

create policy "Users read own notifications"
  on public.notifications for select
  using (auth.uid() = user_id);

create policy "Users mark own notifications read"
  on public.notifications for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Helper: insert a notification, ignoring recipients that have no profile.
create or replace function public.create_notification(
  p_user_id uuid,
  p_type text,
  p_title text,
  p_body text default '',
  p_data jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null then
    return;
  end if;
  insert into public.notifications (user_id, type, title, body, data)
  values (p_user_id, p_type, p_title, coalesce(p_body, ''), coalesce(p_data, '{}'::jsonb));
exception when foreign_key_violation then
  -- recipient profile missing; skip silently
  return;
end;
$$;

-- 1) New order -> notify the store owner.
create or replace function public.notify_order_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  select owner_id into v_owner from public.stores where id = NEW.store_id;
  perform public.create_notification(
    v_owner,
    'order_new',
    'طلب جديد في متجرك',
    'وصلك طلب جديد رقم ' || NEW.order_number || ' من ' || NEW.customer_name || ' بقيمة ' || NEW.total || ' شيكل.',
    jsonb_build_object('order_id', NEW.id, 'order_number', NEW.order_number, 'store_id', NEW.store_id)
  );
  return NEW;
end;
$$;

drop trigger if exists trg_notify_order_created on public.orders;
create trigger trg_notify_order_created
  after insert on public.orders
  for each row execute function public.notify_order_created();

-- 2) Order status change -> notify the buyer (registered buyers only).
create or replace function public.notify_order_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_label text;
begin
  if NEW.status is not distinct from OLD.status then
    return NEW;
  end if;
  if NEW.buyer_id is null then
    return NEW;
  end if;
  v_label := case NEW.status
    when 'accepted' then 'تم قبول طلبك'
    when 'preparing' then 'طلبك قيد التحضير'
    when 'out_for_delivery' then 'طلبك في الطريق إليك'
    when 'completed' then 'تم تسليم طلبك'
    when 'rejected' then 'تم رفض طلبك'
    when 'cancelled' then 'تم إلغاء طلبك'
    else 'تحديث على طلبك'
  end;
  perform public.create_notification(
    NEW.buyer_id,
    'order_status',
    v_label,
    'طلبك رقم ' || NEW.order_number || ' من متجر ' || NEW.store_name || ': ' || v_label || '.',
    jsonb_build_object('order_id', NEW.id, 'order_number', NEW.order_number, 'status', NEW.status)
  );
  return NEW;
end;
$$;

drop trigger if exists trg_notify_order_status on public.orders;
create trigger trg_notify_order_status
  after update of status on public.orders
  for each row execute function public.notify_order_status();

-- 3) Store application decision -> notify the applicant.
create or replace function public.notify_application_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if NEW.status is not distinct from OLD.status then
    return NEW;
  end if;
  if NEW.applicant_id is null then
    return NEW;
  end if;
  if NEW.status = 'approved' then
    perform public.create_notification(
      NEW.applicant_id, 'application_approved', 'تمت الموافقة على متجرك',
      'مبروك! تمت الموافقة على طلب متجر "' || NEW.store_name || '". يمكنك الآن البدء بإضافة منتجاتك.',
      jsonb_build_object('application_id', NEW.id)
    );
  elsif NEW.status = 'rejected' then
    perform public.create_notification(
      NEW.applicant_id, 'application_rejected', 'تم رفض طلب المتجر',
      'نعتذر، تم رفض طلب متجر "' || NEW.store_name || '". يمكنك التواصل مع الإدارة للاستفسار.',
      jsonb_build_object('application_id', NEW.id)
    );
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_notify_application_status on public.store_applications;
create trigger trg_notify_application_status
  after update of status on public.store_applications
  for each row execute function public.notify_application_status();

-- 4) Payment confirmed -> notify the store owner.
create or replace function public.notify_payment_paid()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  if NEW.status is distinct from 'paid' or OLD.status is not distinct from 'paid' then
    return NEW;
  end if;
  select owner_id into v_owner from public.stores where id = NEW.store_id;
  perform public.create_notification(
    v_owner,
    'payment_paid',
    'تم استلام دفعتك',
    'تم تأكيد دفعة بقيمة ' || NEW.amount || ' ' || NEW.currency || ' — ' || NEW.description || '.',
    jsonb_build_object('payment_id', NEW.id, 'store_id', NEW.store_id, 'plan_id', NEW.plan_id)
  );
  return NEW;
end;
$$;

drop trigger if exists trg_notify_payment_paid on public.payments;
create trigger trg_notify_payment_paid
  after update of status on public.payments
  for each row execute function public.notify_payment_paid();
