import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { getSupabaseClient } from '../../lib/supabaseClient';

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

const TYPE_ICONS: Record<string, string> = {
  order_new: '🛒',
  order_status: '📦',
  application_new: '📝',
  subscription_expiring: '⏳',
  subscription_expired: '⚠️',
  application_approved: '🎉',
  application_rejected: '⚠️',
  complaint_new: '🚨',
  payment_paid: '💳',
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return `قبل ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `قبل ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  return `قبل ${days} يوم`;
}

/**
 * Notification bell: polls the notifications table (RLS: own rows only),
 * shows unread count, marks read on open/item click.
 */
export function NotificationBell({ userId }: { userId: string | null }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !userId) return;
    const { data } = await client
      .from('notifications')
      .select('id, type, title, body, read_at, created_at')
      .order('created_at', { ascending: false })
      .limit(20);
    if (!data) return;
    const rows = data as AppNotification[];
    setItems(rows);
    setUnread(rows.filter((n) => !n.read_at).length);
  }, [userId]);

  useEffect(() => {
    setItems([]);
    setUnread(0);
    if (!userId) return;
    load();
    const timer = window.setInterval(load, 30000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [userId, load]);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  if (!userId) return null;

  const markRead = async (ids: string[]) => {
    const client = getSupabaseClient();
    if (!client || !ids.length) return;
    const now = new Date().toISOString();
    await client.from('notifications').update({ read_at: now }).in('id', ids).is('read_at', null);
    setItems((prev) => prev.map((n) => (ids.includes(n.id) && !n.read_at ? { ...n, read_at: now } : n)));
    setUnread((prev) => Math.max(0, prev - ids.length));
  };

  const unreadIds = items.filter((n) => !n.read_at).map((n) => n.id);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="الإشعارات"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) load();
        }}
        className="relative rounded-full p-2 text-[#252A28] transition hover:bg-black/5"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 ? (
          <span className="absolute -top-0.5 -left-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B54747] px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          dir="rtl"
          className="fixed inset-x-3 top-16 z-[80] overflow-hidden rounded-2xl border border-black/10 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:w-80"
        >
          <div className="flex items-center justify-between border-b border-black/5 px-4 py-2.5">
            <span className="text-sm font-bold text-[#153D35]">الإشعارات</span>
            {unreadIds.length ? (
              <button
                type="button"
                onClick={() => markRead(unreadIds)}
                className="flex items-center gap-1 text-xs font-semibold text-[#4b5551] hover:text-[#153D35]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                تعليم الكل كمقروء
              </button>
            ) : null}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-[#4b5551]">لا توجد إشعارات بعد</p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => (!n.read_at ? markRead([n.id]) : undefined)}
                  className={`block w-full px-4 py-3 text-right transition hover:bg-black/[0.03] ${n.read_at ? 'opacity-60' : 'bg-[#153D35]/[0.04]'}`}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 text-base leading-none">{TYPE_ICONS[n.type] || '🔔'}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-[#252A28]">{n.title}</span>
                      {n.body ? <span className="mt-0.5 block text-xs leading-5 text-[#4b5551]">{n.body}</span> : null}
                      <span className="mt-1 block text-[10px] text-[#8a938f]">{timeAgo(n.created_at)}</span>
                    </span>
                    {!n.read_at ? <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#153D35]" /> : null}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
