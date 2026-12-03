import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Circle, Copy, Share2 } from 'lucide-react';
import { fetchStoreDailyAnalytics, type DailyAnalyticsRow } from '../../services/supabaseRepository';
import type { Order, Store } from '../../types/marketplace';

interface Props {
  store: Store;
  productCount: number;
  orders: Order[];
  showToast: (message: string, tone?: 'success' | 'info' | 'danger') => void;
  canSeeAnalytics: boolean;
}

/** Share-store card, start checklist and 7-day visits, shown on the merchant dashboard. */
export function MerchantStartCards({ store, productCount, orders, showToast, canSeeAnalytics }: Props) {
  const link = `${window.location.origin}/store/${store.username}`;
  const flagKey = `souqna_shared_${store.id}`;
  const [shared, setShared] = useState(() => {
    try {
      return localStorage.getItem(flagKey) === '1';
    } catch {
      return false;
    }
  });
  const [rows, setRows] = useState<DailyAnalyticsRow[]>([]);

  useEffect(() => {
    if (!canSeeAnalytics) return;
    let alive = true;
    fetchStoreDailyAnalytics(store.id, 7).then((r) => alive && setRows(r));
    return () => {
      alive = false;
    };
  }, [store.id, canSeeAnalytics]);

  const markShared = () => {
    setShared(true);
    try {
      localStorage.setItem(flagKey, '1');
    } catch {
      /* ignore */
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      showToast('تم نسخ رابط المتجر', 'success');
      markShared();
    } catch {
      showToast(link, 'info');
    }
  };

  const share = async () => {
    const text = `تسوّق من ${store.name} عبر سوقنا`;
    if (typeof navigator.share === 'function') {
      const ok = await navigator
        .share({ title: store.name, text, url: link })
        .then(() => true)
        .catch(() => false);
      if (ok) markShared();
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}: ${link}`)}`, '_blank', 'noopener,noreferrer');
    markShared();
  };

  const steps = [
    { label: 'أضف أول منتج', done: productCount > 0 },
    { label: 'أضف صورة غلاف للمتجر', done: Boolean(store.coverImage) },
    { label: 'حدد ساعات العمل من الإعدادات', done: Boolean(store.workingHours && store.workingHours.trim()) },
    { label: 'شارك رابط متجرك مع زبائنك', done: shared },
    { label: 'استلم أول طلب', done: orders.length > 0 },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  const week = useMemo(() => {
    const days: { key: string; visits: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const key = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      days.push({ key, visits: rows.find((r) => r.date === key)?.visits ?? 0 });
    }
    return days;
  }, [rows]);
  const totalVisits = rows.reduce((s, r) => s + r.visits, 0);
  const totalViews = rows.reduce((s, r) => s + r.productViews, 0);
  const weekAgo = Date.now() - 7 * 86400000;
  const weekOrders = orders.filter((o) => {
    const t = new Date(o.createdAt).getTime();
    return !Number.isNaN(t) && t >= weekAgo && o.status !== 'rejected' && o.status !== 'cancelled';
  }).length;
  const maxVisits = Math.max(1, ...week.map((d) => d.visits));

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
        <div className="text-sm font-extrabold text-[#252A28]">رابط متجرك</div>
        <div className="text-xs text-[#78827D]">أرسله لزبائنك على واتساب أو انشره على حساباتك، ويفتح لهم متجرك مباشرة.</div>
        <div dir="ltr" className="text-xs bg-[#F6F4EE] rounded-xl px-3 py-2 truncate text-[#153D35] font-bold">
          {link}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={copy}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E7E2] text-xs font-bold text-[#252A28] py-2.5"
          >
            <Copy className="w-4 h-4" />
            نسخ الرابط
          </button>
          <button
            type="button"
            onClick={share}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#153D35] text-xs font-bold text-white py-2.5"
          >
            <Share2 className="w-4 h-4" />
            مشاركة المتجر
          </button>
        </div>
      </div>

      {doneCount < steps.length && (
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-extrabold text-[#252A28]">ابدأ من هنا</div>
            <div className="text-xs font-bold text-[#153D35] tabular-nums">
              {doneCount} / {steps.length}
            </div>
          </div>
          <div className="h-2 rounded-full bg-[#F6F4EE] overflow-hidden">
            <div className="h-full bg-[#153D35] rounded-full" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ul className="space-y-2">
            {steps.map((s) => (
              <li key={s.label} className="flex items-center gap-2 text-sm">
                {s.done ? (
                  <CheckCircle2 className="w-4 h-4 text-[#153D35] shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-[#C9CEC8] shrink-0" />
                )}
                <span className={s.done ? 'text-[#78827D] line-through' : 'text-[#252A28] font-bold'}>{s.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {canSeeAnalytics && (
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <div className="text-sm font-extrabold text-[#252A28]">آخر 7 أيام</div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-[#F6F4EE] rounded-xl py-2">
              <div className="text-lg font-extrabold text-[#153D35] tabular-nums">{totalVisits}</div>
              <div className="text-[11px] text-[#78827D]">زيارات المتجر</div>
            </div>
            <div className="bg-[#F6F4EE] rounded-xl py-2">
              <div className="text-lg font-extrabold text-[#153D35] tabular-nums">{totalViews}</div>
              <div className="text-[11px] text-[#78827D]">مشاهدات المنتجات</div>
            </div>
            <div className="bg-[#F6F4EE] rounded-xl py-2">
              <div className="text-lg font-extrabold text-[#153D35] tabular-nums">{weekOrders}</div>
              <div className="text-[11px] text-[#78827D]">طلبات</div>
            </div>
          </div>
          <div className="flex items-end gap-1.5 h-14" aria-label="الزيارات حسب اليوم">
            {week.map((d) => (
              <div key={d.key} className="flex-1 bg-[#F6F4EE] rounded-md flex items-end h-full">
                <div
                  className="w-full bg-[#153D35] rounded-md"
                  style={{ height: `${d.visits ? Math.max(8, (d.visits / maxVisits) * 100) : 0}%` }}
                  title={`${d.key}: ${d.visits}`}
                />
              </div>
            ))}
          </div>
          {totalVisits === 0 && <div className="text-[11px] text-[#78827D]">لسا ما في زيارات مسجلة. شارك رابط متجرك لتبدأ.</div>}
        </div>
      )}
    </div>
  );
}
