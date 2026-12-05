import { useCallback, useEffect, useState } from 'react';
import { BarChart3, ClipboardList, CreditCard, Flag, LayoutDashboard, Megaphone, Package, Settings, Users, Ticket, Star } from 'lucide-react';
import { useMarketplace } from '../../store/MarketplaceContext';
import { fetchAdCampaignsForManagementFromSupabase, fetchAdCreditFromSupabase, fetchAdEventCountsFromSupabase, fetchAdQueueInfoFromSupabase, fetchAdSlotsInfoFromSupabase, fetchStoreAdBalanceFromSupabase, requestAdWithBalanceInSupabase, requestAdCampaignInSupabase, cancelQueuedAdInSupabase, updateAdCampaignInSupabase, type AdCampaignRow, type AdCreditRow, type AdKind, type AdPeriod, type AdQueueInfo, type AdSlotsInfo } from '../../services/supabaseRepository';
import { Product } from '../../types/marketplace';
import { Button } from '../ui/DesignSystemKit';
import { LearnMoreLink } from '../help/HelpPage';
import { AD_KIND_LABELS, AD_PERIOD_LABELS, AD_PERIODS, adDaysOf, adPriceOf } from '../../utils/adPricing';

export const MOBILE_MAIN_TABS = [
  { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
  { id: 'products', label: 'المنتجات', icon: Package },
  { id: 'orders', label: 'الطلبات', icon: ClipboardList },
  { id: 'analytics', label: 'الإحصائيات', icon: BarChart3 },
] as const;


// Reachable from the "المزيد" menu so every desktop section also exists on mobile.
export const MOBILE_MORE_TABS = [
  { id: 'reviews', label: 'المراجعات', icon: Star },
  { id: 'ads', label: 'الإعلانات', icon: Megaphone },
  { id: 'coupons', label: 'الكوبونات', icon: Ticket },
  { id: 'subscriptions', label: 'الباقات والاشتراك', icon: CreditCard },
  { id: 'staff', label: 'فريق العمل', icon: Users },
  { id: 'support', label: 'الإبلاغ عن مشكلة', icon: Flag },
  { id: 'settings', label: 'إعدادات المتجر', icon: Settings },
] as const;


export function ReviewReplyForm({ initial, onSave }: { initial: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-1.5">
      {initial && !text && (
        <div className="rounded-xl bg-[#E6EFEA] border border-[#153D35]/15 p-2">
          <span className="block text-[10px] font-bold text-[#153D35]">ردك الحالي</span>
          <p className="text-xs text-[#252A28]">{initial}</p>
        </div>
      )}
      <div className="flex items-start gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={initial ? 'عدّل ردك...' : 'اكتب رداً يظهر تحت المراجعة...'}
          rows={2}
          className="flex-1 rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] p-2 text-xs text-[#252A28] focus:outline-none focus:border-[#153D35]"
        />
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void Promise.resolve(onSave(text.trim())).finally(() => setBusy(false));
          }}
        >
          {text.trim() ? (initial ? 'تحديث' : 'رد') : 'حذف الرد'}
        </Button>
      </div>
    </div>
  );
}


export const AD_STATUS_LABELS: Record<string, string> = {
  pending: 'بانتظار الدفع والتأكيد',
  queued: 'في الطابور',
  active: 'نشط',
  paused: 'متوقف مؤقتاً',
  rejected: 'مرفوض',
  ended: 'منتهي',
  cancelled: 'أُلغي',
};


export function MerchantAdsPanel({ storeId, products }: { storeId: string; products: Product[] }) {
  const { showToast, platformSettings } = useMarketplace();
  const [campaigns, setCampaigns] = useState<AdCampaignRow[] | null>(null);
  const [counts, setCounts] = useState<Record<string, { impressions: number; clicks: number }>>({});
  const [kind, setKind] = useState<AdKind>('product');
  const [period, setPeriod] = useState<AdPeriod>('week');
  const [productId, setProductId] = useState('');
  const [busy, setBusy] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [ledger, setLedger] = useState<AdCreditRow[] | null>(null);
  const [slots, setSlots] = useState<AdSlotsInfo | null>(null);
  const [queueInfo, setQueueInfo] = useState<Record<string, AdQueueInfo>>({});
  const [showHistory, setShowHistory] = useState(false);

  const reload = useCallback(() => {
    void fetchAdCampaignsForManagementFromSupabase(storeId || undefined).then(setCampaigns);
    if (storeId) {
      void fetchStoreAdBalanceFromSupabase(storeId).then(setBalance);
      void fetchAdCreditFromSupabase(storeId).then(setLedger);
    }
  }, [storeId]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (!campaigns || campaigns.length === 0) return;
    void fetchAdEventCountsFromSupabase(campaigns.map((c) => c.id)).then((c) => {
      if (c) setCounts(c);
    });
    const waiting = campaigns.filter((c) => c.status === 'pending' && c.paymentStatus === 'paid');
    if (waiting.length > 0) {
      void Promise.all(waiting.map((c) => fetchAdQueueInfoFromSupabase(c.id))).then((infos) => {
        const next: Record<string, AdQueueInfo> = {};
        waiting.forEach((c, i) => {
          const info = infos[i];
          if (info?.queued) next[c.id] = info;
        });
        setQueueInfo(next);
      });
    } else {
      setQueueInfo({});
    }
  }, [campaigns]);

  useEffect(() => {
    void fetchAdSlotsInfoFromSupabase(kind).then(setSlots);
  }, [kind, campaigns]);

  const price = adPriceOf(platformSettings, kind, period);
  const activeProducts = products.filter((p) => !p.archived);
  const needsProduct = kind === 'product';

  const openWhatsapp = (msg: string) => {
    const phone = (platformSettings?.supportWhatsapp || '').replace(/\D/g, '');
    if (phone) window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
    else showToast('رقم واتساب الإدارة غير مضبوط', 'danger');
  };

  const isFinishedAd = (c: AdCampaignRow) =>
    c.status === 'ended' ||
    c.status === 'rejected' ||
    c.status === 'cancelled' ||
    (c.status === 'active' && Boolean(c.endsAt) && new Date(c.endsAt as string).getTime() < Date.now());
  const liveCampaigns = (campaigns ?? []).filter((c) => !isFinishedAd(c));
  const finishedCampaigns = (campaigns ?? []).filter(isFinishedAd);

  return (
    <div className="p-4 pb-24 space-y-4 max-w-3xl mx-auto w-full">
      <h1 className="text-base font-extrabold text-[#252A28]">الإعلانات</h1>
      <p className="text-xs text-[#252A28] leading-6">
        الإعلان يعرض منتجك أو متجرك في أماكن بارزة في الصفحة الرئيسية. تدفع عبر واتساب للإدارة ويبدأ الإعلان بعد التأكيد. لكل نوع ٦ أماكن؛ إذا امتلأت ينتظر إعلانك دوره في الطابور ويبدأ تلقائياً عند فراغ مكان.{' '}
        <LearnMoreLink topic="ads" />
      </p>

      <section className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2">
        <h2 className="text-xs font-extrabold text-[#153D35]">رصيد الإعلانات</h2>
        <p className="text-2xl font-extrabold text-[#252A28] tabular-nums">{balance ?? 0} ₪</p>
        <p className="text-[11px] text-[#252A28] leading-5">
          اشحن رصيدك مرة عبر واتساب، وكل إعلان تطلبه يُدفع منه ويبدأ فوراً ما دام هناك مكان، وإلا يأخذ دوره في الطابور. <LearnMoreLink topic="ads" />
        </p>
        <Button variant="outline" size="sm" onClick={() => openWhatsapp('مرحباً، أريد شحن رصيد الإعلانات لمتجري. المبلغ: ')}>
          اشحن الرصيد عبر واتساب
        </Button>
        {(ledger ?? []).slice(0, 6).map((r) => (
          <div key={r.id} className="flex items-center justify-between text-[11px] text-[#78827D] border-t border-[#E4E7E2] pt-1.5">
            <span>{r.note || (r.kind === 'ad_spend' ? 'دفع إعلان' : r.kind === 'refund' ? 'استرجاع' : r.kind === 'manual_credit' ? 'شحن رصيد' : 'تعديل')}</span>
            <span className="font-bold tabular-nums">{r.amount > 0 ? `+${r.amount}` : r.amount} ₪ · {r.createdAt.slice(0, 10)}</span>
          </div>
        ))}
      </section>

      <section className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2.5">
        <h2 className="text-xs font-extrabold text-[#153D35]">اطلب إعلاناً</h2>
        <label className="block space-y-1">
          <span className="block text-[11px] font-bold text-[#252A28]">نوع الإعلان</span>
          <select
            value={kind}
            onChange={(e) => {
              const k = e.target.value as AdKind;
              setKind(k);
              if (!AD_PERIODS[k].includes(period)) setPeriod(AD_PERIODS[k][0]);
            }}
            className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] p-2 text-xs cursor-pointer"
          >
            {(['product', 'store', 'banner'] as AdKind[]).map((k) => (
              <option key={k} value={k}>{AD_KIND_LABELS[k]}</option>
            ))}
          </select>
        </label>
        {AD_PERIODS[kind].length > 1 && (
          <label className="block space-y-1">
            <span className="block text-[11px] font-bold text-[#252A28]">المدة</span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as AdPeriod)}
              className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] p-2 text-xs cursor-pointer"
            >
              {AD_PERIODS[kind].map((p) => (
                <option key={p} value={p}>{AD_PERIOD_LABELS[p]}</option>
              ))}
            </select>
          </label>
        )}
        {needsProduct && (
          <label className="block space-y-1">
            <span className="block text-[11px] font-bold text-[#252A28]">المنتج المراد الإعلان عنه</span>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] p-2 text-xs cursor-pointer"
            >
              <option value="">اختر منتجاً</option>
              {activeProducts.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
        )}
        <p className="text-sm font-extrabold text-[#153D35] tabular-nums">
          السعر: {price} ₪ لمدة {adDaysOf(platformSettings, kind, period)} {adDaysOf(platformSettings, kind, period) === 1 ? 'يوم' : 'أيام'}
        </p>
        {slots && (
          <p className="text-[11px] text-[#78827D] tabular-nums" data-testid="slots-occupancy">
            الأماكن المتاحة لهذا النوع الآن: {Math.max(slots.cap - slots.occupied, 0)} من {slots.cap}
            {slots.queued > 0 ? ` · في الانتظار: ${slots.queued}` : ''}
          </p>
        )}
        {slots && slots.occupied >= slots.cap && (
          <p className="text-[11px] leading-5 rounded-xl bg-[#F6F4EE] border border-[#D5A64A]/50 text-[#9A6E1B] p-2" data-testid="slots-full-notice">
            أماكن هذا الإعلان ممتلئة الآن ({slots.occupied} من {slots.cap}). إعلانك يدخل الطابور ويبدأ تلقائياً فور فراغ مكان، وترى موقعك وعدد المنتظرين قبلك. تقدر تلغي وتسترجع المبلغ كاملاً ما دام في الطابور.
            {slots.queued > 0 ? ` في الانتظار الآن: ${slots.queued}.` : ''}
          </p>
        )}
        <Button
          variant="secondary"
          size="sm"
          disabled={busy || !storeId || (needsProduct && !productId)}
          onClick={() => {
            setBusy(true);
            const label = `${AD_KIND_LABELS[kind]} - ${AD_PERIOD_LABELS[period]}`;
            const finish = (msg: string, ok: boolean) => {
              showToast(msg, ok ? 'success' : 'danger');
              if (ok) {
                setProductId('');
                reload();
              }
            };
            const viaWhatsapp = () =>
              requestAdCampaignInSupabase(storeId, label, kind, period, productId || undefined).then((res) =>
                finish(res.ok ? 'رصيدك لا يكفي. أُرسل الطلب، أكمل الدفع عبر واتساب ليبدأ الإعلان' : res.error || 'تعذر إرسال الطلب، حاول لاحقاً', res.ok)
              );
            const task =
              balance !== null && balance >= price
                ? requestAdWithBalanceInSupabase(storeId, label, kind, period, productId || undefined).then((res) => {
                    if (res.ok) {
                      return finish(
                        res.queued
                          ? `دُفع من رصيدك وإعلانك في الطابور${(res.ahead ?? 0) > 0 ? `، قبلك ${res.ahead}` : ' وأنت التالي'}`
                          : 'تم دفع الإعلان من رصيدك وبدأ الآن',
                        true
                      );
                    }
                    if (res.insufficient) return viaWhatsapp();
                    return finish(res.error || 'تعذر إرسال الطلب، حاول لاحقاً', false);
                  })
                : viaWhatsapp();
            void task.finally(() => setBusy(false));
          }}
        >
          {balance !== null && balance >= price ? `اطلب وادفع من الرصيد (${price} ₪)` : 'إرسال الطلب'}
        </Button>
      </section>

      <section className="space-y-2">
        <h2 className="text-xs font-extrabold text-[#252A28]">إعلاناتك</h2>
        {!campaigns || campaigns.length === 0 ? (
          <p className="text-xs text-[#78827D]">لا توجد إعلانات بعد.</p>
        ) : (
          <>
          {liveCampaigns.map((c) => {
            const cc = counts[c.id];
            const productName = c.productId ? products.find((p) => p.id === c.productId)?.name : null;
            const expired = c.status === 'active' && c.endsAt && new Date(c.endsAt).getTime() < Date.now();
            const statusKey = expired ? 'ended' : c.status === 'pending' && c.paymentStatus === 'paid' ? 'queued' : c.status;
            const qi = queueInfo[c.id];
            return (
              <div key={c.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#252A28]">{AD_KIND_LABELS[c.kind]} · {AD_PERIOD_LABELS[c.period]}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-lg bg-[#F6F4EE] border border-[#E4E7E2] text-[#78827D]">
                    {AD_STATUS_LABELS[statusKey] ?? statusKey}
                  </span>
                </div>
                {productName && <p className="text-[11px] text-[#78827D]">المنتج: {productName}</p>}
                <p className="text-[11px] text-[#78827D] tabular-nums">
                  السعر: {c.price} ₪ · {c.paymentStatus === 'paid' ? 'مدفوع' : 'غير مدفوع'}
                </p>
                {c.status === 'active' && c.endsAt && (
                  <p className="text-[11px] text-[#153D35] font-bold">ينتهي في {c.endsAt.slice(0, 10)}</p>
                )}
                {c.status === 'pending' && c.paymentStatus === 'paid' && (
                  <p className="text-[11px] font-bold text-[#9A6E1B]" data-testid="queue-position">
                    {qi
                      ? qi.ahead > 0
                        ? `في الطابور: موقعك ${qi.position}، قبلك ${qi.ahead}`
                        : 'في الطابور: أنت التالي، يبدأ فور فراغ مكان'
                      : 'في الطابور، يبدأ تلقائياً فور فراغ مكان'}
                    {qi?.estimatedStart ? ` · يبدأ على الأرجح بعد ${qi.estimatedStart.slice(0, 10)} أو قبله` : ''}
                  </p>
                )}
                {cc && c.status !== 'pending' && c.status !== 'rejected' && c.status !== 'cancelled' && (
                  <div className="grid grid-cols-3 gap-2 text-center" data-testid="ad-stats">
                    <div className="rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] py-1.5">
                      <p className="text-sm font-extrabold text-[#252A28] tabular-nums">{cc.impressions}</p>
                      <p className="text-[10px] text-[#78827D]">مرة ظهر</p>
                    </div>
                    <div className="rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] py-1.5">
                      <p className="text-sm font-extrabold text-[#252A28] tabular-nums">{cc.clicks}</p>
                      <p className="text-[10px] text-[#78827D]">نقرة</p>
                    </div>
                    <div className="rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] py-1.5">
                      <p className="text-sm font-extrabold text-[#153D35] tabular-nums">
                        {cc.impressions > 0 ? `${Math.round((cc.clicks / cc.impressions) * 100)}%` : '0%'}
                      </p>
                      <p className="text-[10px] text-[#78827D]">نسبة النقر</p>
                    </div>
                  </div>
                )}
                {cc && c.status !== 'pending' && c.status !== 'rejected' && c.status !== 'cancelled' && (
                  <p className="text-[10px] text-[#78827D]">يُحسب الظهور والنقر مرة واحدة لكل زائر في الجلسة.</p>
                )}
                {c.adminNote && <p className="text-[11px] text-[#9A6E1B]">ملاحظة الإدارة: {c.adminNote}</p>}
                <div className="flex gap-2 flex-wrap">
                  {c.status === 'pending' && c.paymentStatus === 'unpaid' && (
                    <Button
                      variant="gold"
                      size="sm"
                      onClick={() => openWhatsapp(`مرحباً، أريد دفع إعلان (${AD_KIND_LABELS[c.kind]} - ${AD_PERIOD_LABELS[c.period]}) بمبلغ ${c.price} ₪. رقم الطلب: ${c.id.slice(0, 8)}`)}
                    >
                      ادفع عبر واتساب
                    </Button>
                  )}
                  {c.status === 'pending' && c.paymentStatus === 'paid' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void cancelQueuedAdInSupabase(c.id).then((res) => {
                          showToast(
                            res.ok
                              ? (res.refunded ?? 0) > 0
                                ? `أُلغي الإعلان ورجع ${res.refunded} ₪ لرصيدك`
                                : 'أُلغي الطلب'
                              : 'تعذر الإلغاء، حاول لاحقاً',
                            res.ok ? 'success' : 'danger'
                          );
                          if (res.ok) reload();
                        });
                      }}
                    >
                      إلغاء واسترجاع المبلغ
                    </Button>
                  )}
                  {(c.status === 'active' || c.status === 'paused') && !expired && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void updateAdCampaignInSupabase(c.id, { status: c.status === 'active' ? 'paused' : 'active' }).then((ok) => {
                          showToast(ok ? 'تم التحديث' : 'تعذر التحديث', ok ? 'success' : 'danger');
                          if (ok) reload();
                        });
                      }}
                    >
                      {c.status === 'active' ? 'إيقاف مؤقت' : 'استئناف'}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
          {finishedCampaigns.length > 0 && (
            <div className="pt-1 space-y-2">
              <Button variant="outline" size="sm" data-testid="ads-history-toggle" onClick={() => setShowHistory((v) => !v)}>
                {showHistory ? 'إخفاء السجل' : `السجل (${finishedCampaigns.length})`}
              </Button>
              {showHistory &&
                finishedCampaigns.map((c) => (
                  <div key={c.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-3 flex items-center justify-between gap-2" data-testid="ads-history-item">
                    <span className="text-xs font-bold text-[#78827D]">{AD_KIND_LABELS[c.kind]} · {AD_PERIOD_LABELS[c.period]} · {c.price} ₪</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-lg bg-[#F6F4EE] border border-[#E4E7E2] text-[#78827D]">{AD_STATUS_LABELS[c.status] ?? c.status}</span>
                  </div>
                ))}
            </div>
          )}
          </>
        )}
      </section>
    </div>
  );
}
