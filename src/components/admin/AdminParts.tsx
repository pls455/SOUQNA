import React, { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, PieChart, BarChart3, ClipboardCheck, FileCheck2, FolderTree, LayoutDashboard, Lock, MessageSquareWarning, Package, Settings, Store as StoreIcon, Ticket, Users, Megaphone } from 'lucide-react';
import { useMarketplace } from '../../store/MarketplaceContext';
import { fetchAdCampaignsForManagementFromSupabase, adminAddAdCreditInSupabase, adminConfirmAdPaymentInSupabase, fetchAdCreditFromSupabase, fetchAdSlotsInfoFromSupabase, updateAdCampaignInSupabase, type AdCampaignRow, type AdCreditRow, type AdKind, type AdPeriod, type AdSlotsInfo } from '../../services/supabaseRepository';
import { AD_KIND_LABELS, AD_PERIOD_LABELS, adDaysOf, adPriceOf } from '../../utils/adPricing';
import { AdminScreenId, Store } from '../../types/marketplace';
import { Button, TextInput } from '../ui/DesignSystemKit';

export interface AdminInviteCode {
  id: string;
  code: string;
  kind: 'founding_store' | 'admin' | 'referral';
  discount_pro_percent: number;
  discount_business_percent: number;
  discount_ultra_percent: number;
  discount_months: number;
  max_uses: number;
  uses_count: number;
  active: boolean;
}


export const ADMIN_NAV_ITEMS: { id: AdminScreenId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'لوحة المؤشرات', icon: LayoutDashboard },
  { id: 'store-applications', label: 'طلبات المتاجر', icon: ClipboardCheck },
  { id: 'application-details', label: 'تفاصيل الطلب والمستندات', icon: FileCheck2 },
  { id: 'stores', label: 'المتاجر المعتمدة والموقوفة', icon: StoreIcon },
  { id: 'users', label: 'المستخدمون', icon: Users },
  { id: 'products', label: 'المنتجات', icon: Package },
  { id: 'reports', label: 'مراجعة البلاغات', icon: AlertTriangle },
  { id: 'ads', label: 'الحملات الإعلانية', icon: Megaphone },
  { id: 'orders-complaints', label: 'الطلبات والشكاوى', icon: MessageSquareWarning },
  { id: 'categories', label: 'التصنيفات', icon: FolderTree },
  { id: 'plans', label: 'الباقات والاشتراكات', icon: BarChart3 },
  { id: 'platform-reports', label: 'تقارير المنصة', icon: PieChart },
  { id: 'payments-coupons', label: 'المدفوعات والكوبونات', icon: Ticket },
  { id: 'settings', label: 'إعدادات المنصة والتكامل', icon: Settings },
  { id: 'audit-log', label: 'سجل العمليات Audit Log', icon: Activity },
  { id: 'login', label: 'شاشة دخول الإدارة', icon: Lock },
];


export const AD_CAMPAIGN_STATUS_LABELS: Record<string, string> = {
  pending: 'بانتظار الموافقة',
  queued: 'في الطابور',
  active: 'نشطة',
  paused: 'متوقفة مؤقتاً',
  rejected: 'مرفوضة',
  ended: 'منتهية',
  cancelled: 'ملغاة',
};


export function AdminAdsPanel({ stores }: { stores: Store[] }) {
  const { showToast, platformSettings, updatePlatformSettings } = useMarketplace();
  const [campaigns, setCampaigns] = useState<AdCampaignRow[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState({ pd: '', pw: '', sw: '', bw: '', dpd: '', dpw: '', dsw: '', dbw: '' });
  const [priceBusy, setPriceBusy] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [ledger, setLedger] = useState<AdCreditRow[] | null>(null);
  const [slotsByKind, setSlotsByKind] = useState<Partial<Record<AdKind, AdSlotsInfo>>>({});
  const [creditStoreId, setCreditStoreId] = useState('');
  const [creditAmount, setCreditAmount] = useState('');
  const [creditNote, setCreditNote] = useState('');
  const [creditBusy, setCreditBusy] = useState(false);

  const reload = useCallback(() => {
    void fetchAdCampaignsForManagementFromSupabase().then(setCampaigns);
    void fetchAdCreditFromSupabase().then(setLedger);
    void Promise.all((['product', 'store', 'banner'] as AdKind[]).map((k) => fetchAdSlotsInfoFromSupabase(k))).then((infos) => {
      const next: Partial<Record<AdKind, AdSlotsInfo>> = {};
      (['product', 'store', 'banner'] as AdKind[]).forEach((k, i) => {
        if (infos[i]) next[k] = infos[i]!;
      });
      setSlotsByKind(next);
    });
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const storeName = (id: string) => stores.find((st) => st.id === id)?.name ?? 'متجر غير معروف';
  const setStatus = (id: string, status: AdCampaignRow['status']) => {
    void updateAdCampaignInSupabase(id, { status }).then((ok) => {
      showToast(ok ? 'تم تحديث الإعلان' : 'تعذر التحديث', ok ? 'success' : 'danger');
      if (ok) reload();
    });
  };
  const confirmPayment = (id: string) => {
    setBusyId(id);
    void adminConfirmAdPaymentInSupabase(id, notes[id]?.trim() || 'دفع عبر واتساب')
      .then((res) => {
        showToast(
          !res.ok ? 'تعذر التأكيد' : res.queued ? 'سُجّل الدفع والإعلان في الطابور، يبدأ عند فراغ مكان' : 'سُجّل الدفع وبدأ الإعلان',
          res.ok ? 'success' : 'danger'
        );
        if (res.ok) reload();
      })
      .finally(() => setBusyId(''));
  };
  const cur = (k: AdKind, p: AdPeriod) => adPriceOf(platformSettings, k, p);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold text-[#252A28]">الإعلانات</h1>

      <section className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2.5">
        <h2 className="text-sm font-extrabold text-[#153D35]">رصيد إعلانات التاجر</h2>
        <p className="text-[11px] text-[#78827D]">بعد استلام الدفع عبر واتساب أضف المبلغ بالشيكل لرصيد المتجر. اكتب رقماً سالباً لتخفيض الرصيد. كل عملية تُسجَّل.</p>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <select
            value={creditStoreId}
            onChange={(e) => setCreditStoreId(e.target.value)}
            className="rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] p-2 text-xs cursor-pointer"
          >
            <option value="">اختر المتجر</option>
            {stores.filter((st) => st.status === 'approved').map((st) => (
              <option key={st.id} value={st.id}>
                {st.name} ({(ledger ?? []).filter((r) => r.storeId === st.id).reduce((a, r) => a + r.amount, 0)} ₪)
              </option>
            ))}
          </select>
          <TextInput label="" type="number" value={creditAmount} onChange={(e) => setCreditAmount(e.target.value)} placeholder="المبلغ ₪" />
          <TextInput label="" value={creditNote} onChange={(e) => setCreditNote(e.target.value)} placeholder="ملاحظة (مثال: حوالة واتساب)" />
          <Button
            variant="secondary"
            size="sm"
            disabled={creditBusy || !creditStoreId || !Number(creditAmount)}
            onClick={() => {
              setCreditBusy(true);
              void adminAddAdCreditInSupabase(creditStoreId, Number(creditAmount), creditNote.trim())
                .then((res) => {
                  const msg = res.ok
                    ? 'سُجّل الرصيد'
                    : res.error === 'would_be_negative'
                      ? 'الرصيد لا يكفي لهذا التخفيض'
                      : 'تعذر التسجيل';
                  showToast(msg, res.ok ? 'success' : 'danger');
                  if (res.ok) {
                    setCreditAmount('');
                    setCreditNote('');
                    reload();
                  }
                })
                .finally(() => setCreditBusy(false));
            }}
          >
            تسجيل
          </Button>
        </div>
        {(ledger ?? []).slice(0, 10).map((r) => (
          <div key={r.id} className="flex items-center justify-between text-[11px] text-[#78827D] border-t border-[#E4E7E2] pt-1.5">
            <span>{storeName(r.storeId)} · {r.note}</span>
            <span className="font-bold tabular-nums">{r.amount > 0 ? `+${r.amount}` : r.amount} ₪ · {r.createdAt.slice(0, 10)}</span>
          </div>
        ))}
      </section>

      <section className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2.5">
        <h2 className="text-sm font-extrabold text-[#153D35]">أسعار ومدد الإعلانات</h2>
        <p className="text-[11px] text-[#78827D]">السعر بالشيكل والمدة بالأيام. القيمة الحالية بين قوسين. التغيير يسري على الطلبات الجديدة.</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <TextInput label={`منتج / يوم (${cur('product', 'day')})`} type="number" value={prices.pd} onChange={(e) => setPrices({ ...prices, pd: e.target.value })} />
          <TextInput label={`منتج / أسبوع (${cur('product', 'week')})`} type="number" value={prices.pw} onChange={(e) => setPrices({ ...prices, pw: e.target.value })} />
          <TextInput label={`متجر / أسبوع (${cur('store', 'week')})`} type="number" value={prices.sw} onChange={(e) => setPrices({ ...prices, sw: e.target.value })} />
          <TextInput label={`بانر / أسبوع (${cur('banner', 'week')})`} type="number" value={prices.bw} onChange={(e) => setPrices({ ...prices, bw: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <TextInput label={`مدة منتج/يوم (${adDaysOf(platformSettings, 'product', 'day')})`} type="number" value={prices.dpd} onChange={(e) => setPrices({ ...prices, dpd: e.target.value })} />
          <TextInput label={`مدة منتج/أسبوع (${adDaysOf(platformSettings, 'product', 'week')})`} type="number" value={prices.dpw} onChange={(e) => setPrices({ ...prices, dpw: e.target.value })} />
          <TextInput label={`مدة متجر (${adDaysOf(platformSettings, 'store', 'week')})`} type="number" value={prices.dsw} onChange={(e) => setPrices({ ...prices, dsw: e.target.value })} />
          <TextInput label={`مدة بانر (${adDaysOf(platformSettings, 'banner', 'week')})`} type="number" value={prices.dbw} onChange={(e) => setPrices({ ...prices, dbw: e.target.value })} />
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={priceBusy || !Object.values(prices).some(Boolean)}
          onClick={() => {
            const patch: Record<string, number> = {};
            if (Number(prices.pd) > 0) patch.adPriceProductDay = Number(prices.pd);
            if (Number(prices.pw) > 0) patch.adPriceProductWeek = Number(prices.pw);
            if (Number(prices.sw) > 0) patch.adPriceStoreWeek = Number(prices.sw);
            if (Number(prices.bw) > 0) patch.adPriceBannerWeek = Number(prices.bw);
            if (Number(prices.dpd) >= 1) patch.adDaysProductDay = Number(prices.dpd);
            if (Number(prices.dpw) >= 1) patch.adDaysProductWeek = Number(prices.dpw);
            if (Number(prices.dsw) >= 1) patch.adDaysStoreWeek = Number(prices.dsw);
            if (Number(prices.dbw) >= 1) patch.adDaysBannerWeek = Number(prices.dbw);
            setPriceBusy(true);
            void updatePlatformSettings(patch)
              .then(() => {
                showToast('حُفظت الأسعار والمدد. تنطبق على الطلبات الجديدة', 'success');
                setPrices({ pd: '', pw: '', sw: '', bw: '', dpd: '', dpw: '', dsw: '', dbw: '' });
              })
              .finally(() => setPriceBusy(false));
          }}
        >
          حفظ الأسعار
        </Button>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-extrabold text-[#252A28]">طلبات الإعلانات</h2>
        <p className="text-[11px] text-[#78827D] tabular-nums" data-testid="admin-slots-line">
          الأماكن المشغولة: {(['product', 'store', 'banner'] as AdKind[])
            .map((k) => `${AD_KIND_LABELS[k]} ${slotsByKind[k] ? `${slotsByKind[k]!.occupied}/${slotsByKind[k]!.cap}` : '…'}${slotsByKind[k] && slotsByKind[k]!.queued > 0 ? ` (+${slotsByKind[k]!.queued} منتظر)` : ''}`)
            .join(' · ')}
        </p>
        {!campaigns || campaigns.length === 0 ? (
          <p className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">لا توجد إعلانات بعد.</p>
        ) : (
          campaigns.map((c) => (
            <div key={c.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm font-bold text-[#252A28]">{AD_KIND_LABELS[c.kind]} · {AD_PERIOD_LABELS[c.period]} · {c.price} ₪</span>
                <span className="text-[10px] px-2 py-0.5 rounded-lg bg-[#F6F4EE] border border-[#E4E7E2] text-[#78827D]">
                  {AD_CAMPAIGN_STATUS_LABELS[c.status === 'pending' && c.paymentStatus === 'paid' ? 'queued' : c.status] ?? c.status} · {c.paymentStatus === 'paid' ? 'مدفوع' : 'غير مدفوع'}
                </span>
              </div>
              <p className="text-xs text-[#78827D]">
                المتجر: {storeName(c.storeId)}{c.status === 'active' && c.endsAt ? ` · ينتهي ${c.endsAt.slice(0, 10)}` : ''}
              </p>
              {c.status === 'pending' && c.paymentStatus === 'unpaid' && (
                <div className="flex items-end gap-2 flex-wrap">
                  <TextInput label="" value={notes[c.id] ?? ''} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} placeholder="ملاحظة الدفع (اختياري)" />
                  <Button variant="secondary" size="sm" disabled={busyId === c.id} onClick={() => confirmPayment(c.id)}>تأكيد الدفع</Button>
                  <Button variant="outline" size="sm" onClick={() => setStatus(c.id, 'rejected')}>رفض</Button>
                </div>
              )}
              {(c.status === 'active' || c.status === 'paused') && (
                <Button variant="outline" size="sm" onClick={() => setStatus(c.id, 'ended')}>إنهاء الإعلان</Button>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
