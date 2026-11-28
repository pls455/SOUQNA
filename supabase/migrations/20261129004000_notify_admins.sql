-- Admin notifications: new store application or new order complaint -> all
-- active platform admins/owners.
create or replace function public.notify_admins_on_application()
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
      'application_new',
      'طلب متجر جديد بانتظار المراجعة',
      'قدّم ' || NEW.owner_name || ' طلب إنشاء متجر "' || NEW.store_name || '" (@' || NEW.username || ').',
      jsonb_build_object('application_id', NEW.id)
    );
  end loop;
  return NEW;
end;
$$;

drop trigger if exists trg_notify_admins_application on public.store_applications;
create trigger trg_notify_admins_application
  after insert on public.store_applications
  for each row execute function public.notify_admins_on_application();

create or replace function public.notify_admins_on_complaint()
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
      'complaint_new',
      'شكوى جديدة على طلب',
      'شكوى من ' || NEW.customer_name || ' على الطلب ' || NEW.order_number || ' (' || NEW.store_name || '): ' || left(coalesce(NEW.subject, ''), 120),
      jsonb_build_object('complaint_id', NEW.id, 'order_number', NEW.order_number)
    );
  end loop;
  return NEW;
end;
$$;

drop trigger if exists trg_notify_admins_complaint on public.order_complaints;
create trigger trg_notify_admins_complaint
  after insert on public.order_complaints
  for each row execute function public.notify_admins_on_complaint();
