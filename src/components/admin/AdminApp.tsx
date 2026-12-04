import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  PieChart,
  Archive,
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Ban,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  CreditCard,
  Database,
  FileCheck2,
  FileText,
  FolderTree,
  ImagePlus,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquareWarning,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store as StoreIcon,
  Ticket,
  Trash2,
  Users,
  X,
  Megaphone,
} from 'lucide-react';
import { useMarketplace } from '../../store/MarketplaceContext';
import {
  fetchAdCampaignsForManagementFromSupabase,
  adminAddAdCreditInSupabase,
  adminConfirmAdPaymentInSupabase,
  fetchAdCreditFromSupabase,
  fetchAdminTeam,
  fetchPlatformAnalytics,
  setAdminPermission,
  updateAdCampaignInSupabase,
  type AdCampaignRow,
  type AdCreditRow,
  type AdKind,
  type AdPeriod,
  type AdminTeamMember,
  type PlatformAnalytics,
} from '../../services/supabaseRepository';
import { AD_KIND_LABELS, AD_PERIOD_LABELS, adDaysOf, adPriceOf } from '../../utils/adPricing';
import type { AdminScreenId, PlanTier, Store, StoreStatus } from '../../types/marketplace';
import {
  addPlanMonths,
  countProductsInCategory,
  PROBLEM_REPORT_STATUS_LABELS,
  PROBLEM_TYPE_OPTIONS,
  formatMaxProducts,
  localDateString,
  ORDER_STATUS_META,
  paginate,
  PLAN_LIMITS,
  totalPages,
  yearlyPrice,
  yearlySaving,
} from '../../utils/marketplace';
import {
  BrandLogo,
  Button,
  EmptyState,
  ImageWithFallback,
  ModalDialog,
  OfflineBanner,
  Pagination,
  SearchInputBar,
  SelectInput,
  StatCard,
  StatusBadge,
  TextInput,
  VerifiedBadge,
} from '../ui/DesignSystemKit';
import { StoreDetail } from './StoreDetail';
import { PageTransition, SmoothMenuOverlay } from '../ui/MotionPrimitives';
import { getSupabaseClient, getSupabaseProfile, inviteTeamMember, signInSupabaseEmail } from '../../lib/supabaseClient';
import { uploadMediaImage } from '../../services/cloudflareMedia';

interface AdminReferralRow {
  id: string;
  status: 'available' | 'used' | 'capped' | 'blocked' | 'revoked';
  reward_percent: number;
  note: string | null;
  inviter_name: string;
  invited_name: string;
  created_at: string;
  used_at: string | null;
}

const REFERRAL_STATUS_LABEL: Record<AdminReferralRow['status'], { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' }> = {
  available: { label: 'متاحة', tone: 'success' },
  used: { label: 'مستخدمة', tone: 'neutral' },
  capped: { label: 'تجاوز السقف', tone: 'warning' },
  blocked: { label: 'محجوبة', tone: 'danger' },
  revoked: { label: 'ملغاة', tone: 'neutral' },
};

interface AdminInviteCode {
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

const ADMIN_NAV_ITEMS: { id: AdminScreenId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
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

const AD_CAMPAIGN_STATUS_LABELS: Record<string, string> = {
  pending: 'بانتظار الموافقة',
  active: 'نشطة',
  paused: 'متوقفة مؤقتاً',
  rejected: 'مرفوضة',
  ended: 'منتهية',
};

function AdminAdsPanel({ stores }: { stores: Store[] }) {
  const { showToast, platformSettings, updatePlatformSettings } = useMarketplace();
  const [campaigns, setCampaigns] = useState<AdCampaignRow[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState({ pd: '', pw: '', sw: '', bw: '', dpd: '', dpw: '', dsw: '', dbw: '' });
  const [priceBusy, setPriceBusy] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [ledger, setLedger] = useState<AdCreditRow[] | null>(null);
  const [creditStoreId, setCreditStoreId] = useState('');
  const [creditAmount, setCreditAmount] = useState('');
  const [creditNote, setCreditNote] = useState('');
  const [creditBusy, setCreditBusy] = useState(false);

  const reload = useCallback(() => {
    void fetchAdCampaignsForManagementFromSupabase().then(setCampaigns);
    void fetchAdCreditFromSupabase().then(setLedger);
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
      .then((ok) => {
        showToast(ok ? 'سُجّل الدفع وبدأ الإعلان' : 'تعذر التأكيد', ok ? 'success' : 'danger');
        if (ok) reload();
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
        {!campaigns || campaigns.length === 0 ? (
          <p className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">لا توجد إعلانات بعد.</p>
        ) : (
          campaigns.map((c) => (
            <div key={c.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm font-bold text-[#252A28]">{AD_KIND_LABELS[c.kind]} · {AD_PERIOD_LABELS[c.period]} · {c.price} ₪</span>
                <span className="text-[10px] px-2 py-0.5 rounded-lg bg-[#F6F4EE] border border-[#E4E7E2] text-[#78827D]">
                  {AD_CAMPAIGN_STATUS_LABELS[c.status] ?? c.status} · {c.paymentStatus === 'paid' ? 'مدفوع' : 'غير مدفوع'}
                </span>
              </div>
              <p className="text-xs text-[#78827D]">
                المتجر: {storeName(c.storeId)}{c.status === 'active' && c.endsAt ? ` · ينتهي ${c.endsAt.slice(0, 10)}` : ''}
              </p>
              {c.status === 'pending' && c.paymentStatus === 'unpaid' && (
                <div className="flex items-end gap-2 flex-wrap">
                  <TextInput label="" value={notes[c.id] ?? ''} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} placeholder="ملاحظة الدفع (اختياري)" />
                  <Button variant="secondary" size="sm" disabled={busyId === c.id} onClick={() => confirmPayment(c.id)}>تأكيد الدفع وتفعيل</Button>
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

export function AdminApp() {
  const {
    adminScreen,
    setAdminScreen,
    adminAuthenticated,
    setAdminAuthenticated,
    isOffline,
    integrationsStatus,
    stores,
    products,
    orders,
    applications,
    selectedApplicationId,
    setSelectedApplicationId,
    categories,
    plans,
    payments,
    coupons,
    users,
    reports,
    problemReports,
    complaints,
    auditLogs,
    platformSettings,
    reviewStoreApplication,
    updateStoreStatus,
    toggleStoreVerification,
    updateProduct,
    addCategory,
    renameCategory,
    toggleCategoryActive,
    deleteCategory,
    moveCategory,
    updatePlan,
    toggleCouponActive,
    addCoupon,
    resolveReport,
    replyProblemReport,
    resolveProblemReport,
    updateComplaintStatus,
    toggleUserStatus,
    adminActivatePlanPayment,
    adminGrantStorePlan,
    updatePlatformSettings,
    resetDemoData,
    signOut,
    authProfile,
    showToast,
  } = useMarketplace();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Platform reports (Phase 5)
  const [reportDays, setReportDays] = useState<7 | 30 | 90>(30);
  const [reportStoreId, setReportStoreId] = useState('');
  const [reportCategoryId, setReportCategoryId] = useState('');
  const [platformReport, setPlatformReport] = useState<PlatformAnalytics | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [adminTeam, setAdminTeam] = useState<AdminTeamMember[] | null>(null);
  useEffect(() => {
    if (!adminAuthenticated) return;
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - (reportDays - 1));
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    let active = true;
    setReportLoading(true);
    void fetchPlatformAnalytics(
      fmt(from),
      fmt(to),
      reportStoreId || null,
      reportCategoryId || null
    ).then((r) => {
      if (!active) return;
      setPlatformReport(r);
      setReportLoading(false);
    });
    return () => {
      active = false;
    };
  }, [adminAuthenticated, reportDays, reportStoreId, reportCategoryId]);
  useEffect(() => {
    if (!adminAuthenticated || authProfile?.role !== 'platform_owner') return;
    let active = true;
    void fetchAdminTeam().then((t) => {
      if (active) setAdminTeam(t);
    });
    return () => {
      active = false;
    };
  }, [adminAuthenticated, authProfile?.role]);
  const [problemStatusFilter, setProblemStatusFilter] = useState<'all' | 'new' | 'in_progress' | 'answered' | 'resolved'>('all');
  const [problemNotes, setProblemNotes] = useState<Record<string, string>>({});
  const [problemReplies, setProblemReplies] = useState<Record<string, string>>({});

  // Login screen form
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);
  const [managerName, setManagerName] = useState('');
  const [managerEmail, setManagerEmail] = useState('');
  const [managerInviteLoading, setManagerInviteLoading] = useState(false);

  // Application decision modal
  const [decisionNote, setDecisionNote] = useState('');
  const [verifyOnApprove, setVerifyOnApprove] = useState(true);

  // Explicit confirmation modal before suspend / archive
  const [storeActionModal, setStoreActionModal] = useState<{
    store: Store;
    nextStatus: StoreStatus;
  } | null>(null);
  const [storeActionReason, setStoreActionReason] = useState('');

  // Filters & Pagination
  const [storeSearch, setStoreSearch] = useState('');
  const STORES_PAGE_SIZE = 10;
  const [storeFilter, setStoreFilter] = useState<'all' | 'verified' | 'unverified' | 'suspended'>('all');
  const [storePage, setStorePage] = useState(1);
  const [detailStoreId, setDetailStoreId] = useState<string | null>(null);

  // Categories & Coupons forms
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [deletingCatId, setDeletingCatId] = useState<string | null>(null);
  const [heroUploading, setHeroUploading] = useState(false);
  const [editingCatName, setEditingCatName] = useState('');
  const [newCouponCode, setNewCouponCode] = useState('');
  const [inviteCodes, setInviteCodes] = useState<AdminInviteCode[]>([]);
  const [newInviteCode, setNewInviteCode] = useState('');
  const [newInviteUses, setNewInviteUses] = useState('1');
  const [newInvitePro, setNewInvitePro] = useState('10');
  const [newInviteBusiness, setNewInviteBusiness] = useState('15');
  const [newInviteUltra, setNewInviteUltra] = useState('0');
  const [newInviteMonths, setNewInviteMonths] = useState('2');

  const [referralRows, setReferralRows] = useState<AdminReferralRow[]>([]);
  const [referralPercentDraft, setReferralPercentDraft] = useState(String(platformSettings.referralRewardPercent));
  const [referralCapDraft, setReferralCapDraft] = useState(String(platformSettings.referralMonthlyCap));
  useEffect(() => {
    setReferralPercentDraft(String(platformSettings.referralRewardPercent));
    setReferralCapDraft(String(platformSettings.referralMonthlyCap));
  }, [platformSettings.referralRewardPercent, platformSettings.referralMonthlyCap]);

  const refreshReferrals = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data } = await client.rpc('admin_list_referrals');
    setReferralRows(Array.isArray(data) ? (data as AdminReferralRow[]) : []);
  };
  const revokeReferralReward = async (id: string) => {
    const client = getSupabaseClient();
    if (!client) return;
    const { error } = await client.rpc('admin_revoke_referral_reward', { p_id: id });
    if (error) {
      showToast(`تعذر إلغاء المكافأة: ${error.message}`, 'danger');
      return;
    }
    showToast('أُلغيت المكافأة', 'success');
    refreshReferrals();
  };

  const refreshInviteCodes = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    const { data } = await client
      .from('invite_codes')
      .select('id,code,kind,discount_pro_percent,discount_business_percent,discount_ultra_percent,discount_months,max_uses,uses_count,active')
      .order('created_at', { ascending: false })
      .limit(100);
    setInviteCodes((data as AdminInviteCode[]) || []);
  };

  useEffect(() => {
    refreshInviteCodes();
    refreshReferrals();
  }, []);

  const createAdminInviteCode = async () => {
    const client = getSupabaseClient();
    const code = newInviteCode.trim().toUpperCase();
    if (!client || !code) return;
    const { error } = await client.from('invite_codes').insert({
      code,
      kind: 'admin',
      max_uses: Math.max(Number(newInviteUses) || 1, 1),
      discount_pro_percent: Math.max(Number(newInvitePro) || 0, 0),
      discount_business_percent: Math.max(Number(newInviteBusiness) || 0, 0),
      discount_ultra_percent: Math.max(Number(newInviteUltra) || 0, 0),
      discount_months: Math.max(Number(newInviteMonths) || 1, 1),
    });
    if (!error) {
      setNewInviteCode('');
      refreshInviteCodes();
    }
  };

  const toggleInviteCode = async (id: string, active: boolean) => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.from('invite_codes').update({ active: !active }).eq('id', id);
    refreshInviteCodes();
  };
  const [newCouponPercent, setNewCouponPercent] = useState('15');
  const [newCouponScope, setNewCouponScope] = useState('ترقية الباقات');

  // Plan editor modal
  const [editingPlan, setEditingPlan] = useState<{
    id: PlanTier;
    name: string;
    monthlyPrice: string;
    maxProducts: string;
    featuredHoursMonthly: string;
    subtitle: string;
  } | null>(null);

  // Platform settings draft & reset confirm
  const [settingsDraft, setSettingsDraft] = useState(platformSettings);
  const [confirmPaymentId, setConfirmPaymentId] = useState<string | null>(null);
  const [graceDraft, setGraceDraft] = useState(String(platformSettings.subscriptionGraceDays));
  const [discountDraft, setDiscountDraft] = useState(String(platformSettings.yearlyDiscountPercent));
  useEffect(() => {
    setGraceDraft(String(platformSettings.subscriptionGraceDays));
    setDiscountDraft(String(platformSettings.yearlyDiscountPercent));
  }, [platformSettings.subscriptionGraceDays, platformSettings.yearlyDiscountPercent]);

  // Keep the settings form in sync with the shared settings (bootstrap can
  // replace them after mount; a stale draft made toggles look stuck).
  useEffect(() => {
    setSettingsDraft(platformSettings);
  }, [platformSettings]);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  useEffect(() => {
    setSettingsDraft(platformSettings);
  }, [platformSettings]);

  const storeMap = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores]);

  // 1. ADMIN LOGIN
  if (adminScreen === 'login' || !adminAuthenticated) {
    return (
      <div className="min-h-[680px] flex items-center justify-center p-6 bg-[#F6F4EE]">
        <div className="w-full max-w-md bg-white border border-[#E4E7E2] rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <BrandLogo />
            <StatusBadge tone="info" label="بوابة الإدارة" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-[#252A28]">تسجيل دخول إدارة سوقنا</h1>
            <p className="text-xs text-[#78827D] mt-1">
              لإدارة طلبات المتاجر، التوثيق، البلاغات، الاشتراكات وسجل التدقيق.
            </p>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setLoginError(null);
              setLoginLoading(true);
              const result = await signInSupabaseEmail(adminEmail.trim(), adminPass);
              const profile = result.user ? await getSupabaseProfile(result.user.id) : null;
              setLoginLoading(false);
              if (!result.user || !profile || profile.status !== 'active' || !['platform_owner', 'platform_admin', 'admin'].includes(profile.role)) {
                setLoginError(result.error || 'هذا الحساب لا يملك صلاحية دخول لوحة الإدارة.');
                return;
              }
              setAdminAuthenticated(true);
              setAdminScreen('dashboard');
            }}
            className="space-y-3"
          >
            <TextInput
              label="البريد الإداري"
              type="email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
            />
            <TextInput
              label="كلمة المرور"
              type="password"
              value={adminPass}
              onChange={(e) => setAdminPass(e.target.value)}
            />
            {loginError && <div className="text-xs font-semibold text-[#B54747]">{loginError}</div>}
            <Button type="submit" variant="primary" className="w-full">
              {loginLoading ? 'جارٍ التحقق...' : 'دخول لوحة الإدارة'}
            </Button>
          </form>
        </div>
      </div>
    );
  }

  const renderPlatformReports = () => {
    const r = platformReport;
    const handleCsv = () => {
      if (!r) return;
      const rows: string[][] = [
        ['التاريخ', 'الطلبات المكتملة', 'المبيعات (₪)'],
        ...r.daily.map((d) => [d.date, String(d.orders), String(d.revenue)]),
        [],
        ['المتجر', 'الطلبات', 'الوحدات', 'المبيعات (₪)'],
        ...r.byStore.map((t) => [t.storeName, String(t.orders), String(t.units), String(t.revenue)]),
        [],
        ['التصنيف', 'الوحدات', 'المبيعات (₪)'],
        ...r.byCategory.map((c) => [c.categoryName, String(c.units), String(c.revenue)]),
      ];
      const csv = '\ufeff' + rows.map((row) => row.join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `souqna-platform-report-${reportDays}d.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('تم تنزيل تقرير المنصة (CSV)', 'success');
    };

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h1 className="text-xl font-extrabold text-[#252A28]">تقارير المنصة</h1>
          <Button variant="secondary" size="sm" onClick={handleCsv} disabled={!r}>
            تنزيل CSV
          </Button>
        </div>

        <div className="flex gap-2 flex-wrap items-end bg-white border border-[#E4E7E2] rounded-2xl p-4">
          <div className="flex gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-xs">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setReportDays(d)}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                  reportDays === d ? 'bg-white text-[#153D35] shadow-2xs' : 'text-[#78827D]'
                }`}
              >
                {d} يوم
              </button>
            ))}
          </div>
          <SelectInput label="المتجر" value={reportStoreId} onChange={(e) => setReportStoreId(e.target.value)}>
            <option value="">كل المتاجر</option>
            {stores.map((st) => (
              <option key={st.id} value={st.id}>{st.name}</option>
            ))}
          </SelectInput>
          <SelectInput label="التصنيف" value={reportCategoryId} onChange={(e) => setReportCategoryId(e.target.value)}>
            <option value="">كل التصنيفات</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </SelectInput>
        </div>

        {reportLoading && !r ? (
          <p className="text-xs text-[#78827D]">جارٍ تحميل التقرير...</p>
        ) : !r ? (
          <p className="text-xs text-[#78827D]">تعذر تحميل التقرير (تحقق من صلاحية «عرض التقارير»).</p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <StatCard title="المبيعات المكتملة" value={`${r.revenue} ₪`} subtext={`${reportDays} يوم`} />
              <StatCard title="الطلبات المكتملة" value={r.orders} subtext={`متوسط الطلب ${r.avgOrder} ₪`} />
              <StatCard title="استخدام الكوبونات" value={r.coupons.redemptions} subtext={`خصومات ${r.coupons.discounts} ₪`} />
              <StatCard title="مكافآت الإحالة" value={r.referrals.total} subtext={`مستخدمة ${r.referrals.used} • محظورة ${r.referrals.blocked}`} />
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
                <h2 className="text-sm font-extrabold text-[#153D35]">أداء المتاجر</h2>
                {r.byStore.length === 0 && <p className="text-[11px] text-[#78827D]">لا مبيعات مكتملة في الفترة.</p>}
                {r.byStore.map((t) => (
                  <div key={t.storeId} className="flex justify-between text-xs border-b border-[#E4E7E2]/60 pb-1.5">
                    <span className="font-semibold text-[#252A28] truncate">{t.storeName}</span>
                    <span className="tabular-nums shrink-0">{t.orders} طلب • {t.units} وحدة • {t.revenue} ₪</span>
                  </div>
                ))}
              </div>
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
                <h2 className="text-sm font-extrabold text-[#153D35]">المبيعات حسب التصنيف</h2>
                {r.byCategory.length === 0 && <p className="text-[11px] text-[#78827D]">لا بيانات.</p>}
                {r.byCategory.map((c, i) => (
                  <div key={c.categoryId ?? i} className="flex justify-between text-xs border-b border-[#E4E7E2]/60 pb-1.5">
                    <span className="font-semibold text-[#252A28] truncate">{c.categoryName}</span>
                    <span className="tabular-nums shrink-0">{c.units} وحدة • {c.revenue} ₪</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
              <h2 className="text-sm font-extrabold text-[#B54747]">مخزون منخفض يحتاج تدخلاً</h2>
              {r.lowStock.length === 0 && <p className="text-[11px] text-[#78827D]">لا منتجات منخفضة المخزون.</p>}
              {r.lowStock.map((q) => (
                <div key={q.productId} className="flex justify-between text-xs border-b border-[#E4E7E2]/60 pb-1.5">
                  <span className="text-[#252A28] truncate">{q.name} <span className="text-[#78827D]">({q.storeName})</span></span>
                  <span className="tabular-nums shrink-0 font-bold text-[#B54747]">متبقٍ {q.stock} (حد {q.threshold})</span>
                </div>
              ))}
            </div>

            <div className="bg-[#F6F4EE] rounded-xl p-3 text-[11px] text-[#78827D] leading-relaxed">
              المبيعات والطلبات من الطلبات «المكتملة» فقط. مع تصفية تصنيف، تُحسب المبيعات من وحدات ذلك
              التصنيف والطلبات هي الطلبات المميزة التي تحتويه. استخدام الكوبونات من سجل الاسترداد الفعلي.
            </div>
          </>
        )}
      </div>
    );
  };

  const renderMainScreen = () => {
    switch (adminScreen) {
      // 2. DASHBOARD
      case 'dashboard': {
        const pendingApps = applications.filter((a) => a.status === 'pending').length;
        const verifiedCount = stores.filter((s) => s.verified && s.status === 'approved').length;
        const revenue = payments
          .filter((p) => p.status === 'paid')
          .reduce((sum, p) => sum + p.amount, 0);

        return (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-xl font-extrabold text-[#252A28]">لوحة المؤشرات وإحصائيات المنصة</h1>
                <p className="text-xs text-[#78827D]">نظرة فورية على المتاجر والطلبات والبلاغات والاشتراكات</p>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setAdminScreen('store-applications')}>
                  مراجعة الطلبات ({pendingApps})
                </Button>
                <Button variant="outline" size="sm" onClick={() => setAdminScreen('audit-log')}>
                  سجل العمليات
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                title="إجمالي المتاجر"
                value={stores.length}
                subtext={`${verifiedCount} موثق · ${stores.filter((s) => s.status === 'suspended').length} موقوف`}
                icon={<StoreIcon className="w-4 h-4" />}
              />
              <StatCard
                title="طلبات إنشاء متجر"
                value={pendingApps}
                subtext="بانتظار المراجعة والاعتماد"
                icon={<ClipboardCheck className="w-4 h-4" />}
              />
              <StatCard
                title="الطلبات المسجلة"
                value={orders.length}
                subtext={`${products.length} منتجاً نشطاً ومؤرشفاً`}
                icon={<ShoppingBag className="w-4 h-4" />}
              />
              <StatCard
                title="إيرادات الاشتراكات والترويج"
                value={`${revenue} ₪`}
                subtext="المدفوعات المؤكدة"
                icon={<CreditCard className="w-4 h-4" />}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Pending Applications Summary */}
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#252A28]">أحدث طلبات المتاجر</h2>
                  <button
                    type="button"
                    onClick={() => setAdminScreen('store-applications')}
                    className="text-xs font-bold text-[#153D35] cursor-pointer"
                  >
                    عرض الكل
                  </button>
                </div>
                <div className="divide-y divide-[#E4E7E2]">
                  {applications.slice(0, 4).map((app) => (
                    <div key={app.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#252A28]">{app.storeName}</div>
                        <div className="text-[11px] text-[#78827D]">
                          {app.region} · @{app.username}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedApplicationId(app.id);
                          setAdminScreen('application-details');
                        }}
                      >
                        مراجعة
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Audit Log */}
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#252A28]">أحدث العمليات الإدارية</h2>
                  <button
                    type="button"
                    onClick={() => setAdminScreen('audit-log')}
                    className="text-xs font-bold text-[#153D35] cursor-pointer"
                  >
                    السجل الكامل
                  </button>
                </div>
                <div className="divide-y divide-[#E4E7E2]">
                  {auditLogs.slice(0, 4).map((log) => (
                    <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div>
                        <span className="font-bold text-[#252A28]">{log.action}: </span>
                        <span className="text-[#153D35] font-semibold">{log.target}</span>
                        <div className="text-[11px] text-[#78827D] mt-0.5">{log.details}</div>
                      </div>
                      <span className="text-[11px] text-[#78827D] tabular-nums shrink-0">
                        {log.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      }

      // 3. STORE APPLICATIONS LIST
      case 'store-applications': {
        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">مراجعة طلبات إنشاء المتاجر</h1>
            <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#F6F4EE] border-b border-[#E4E7E2] text-[#78827D]">
                  <tr>
                    <th className="py-3 px-4 font-bold">اسم المتجر</th>
                    <th className="py-3 px-4 font-bold">Username</th>
                    <th className="py-3 px-4 font-bold">المالك</th>
                    <th className="py-3 px-4 font-bold">المنطقة</th>
                    <th className="py-3 px-4 font-bold">الحالة</th>
                    <th className="py-3 px-4 font-bold">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7E2]">
                  {applications.map((app) => (
                    <tr key={app.id} className="hover:bg-[#F6F4EE]/50">
                      <td className="py-3 px-4 font-bold text-[#252A28]">{app.storeName}</td>
                      <td className="py-3 px-4 font-mono text-[#78827D]" dir="ltr">
                        @{app.username}
                      </td>
                      <td className="py-3 px-4">{app.ownerName}</td>
                      <td className="py-3 px-4">{app.region}</td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          tone={
                            app.status === 'approved'
                              ? 'success'
                              : app.status === 'rejected'
                              ? 'danger'
                              : app.status === 'needs_info'
                              ? 'warning'
                              : 'info'
                          }
                          label={
                            app.status === 'approved'
                              ? 'مقبول'
                              : app.status === 'rejected'
                              ? 'مرفوض'
                              : app.status === 'needs_info'
                              ? 'استكمال بيانات'
                              : 'قيد المراجعة'
                          }
                        />
                      </td>
                      <td className="py-3 px-4">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setSelectedApplicationId(app.id);
                            setAdminScreen('application-details');
                          }}
                        >
                          فحص المستندات
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }

      // 4. APPLICATION DETAILS WITH DOCUMENTS
      case 'application-details': {
        const app = applications.find((a) => a.id === selectedApplicationId) || applications[0];
        if (!app) return <EmptyState title="لا توجد طلبات" description="لم يتم اختيار طلب متجر." />;

        return (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h1 className="text-xl font-extrabold text-[#252A28]">تفاصيل طلب المتجر والمستندات</h1>
                <p className="text-xs text-[#78827D]">
                  مراجعة إثبات النشاط التجاري قبل اعتماد المتجر أو منحه شارة التوثيق
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setAdminScreen('store-applications')}>
                العودة لقائمة الطلبات
              </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E4E7E2]">
                  <div>
                    <h2 className="text-base font-extrabold text-[#252A28]">{app.storeName}</h2>
                    <div className="text-xs text-[#78827D]" dir="ltr">
                      @{app.username}
                    </div>
                  </div>
                  <StatusBadge
                    tone={
                      app.status === 'approved'
                        ? 'success'
                        : app.status === 'rejected'
                        ? 'danger'
                        : app.status === 'needs_info'
                        ? 'warning'
                        : 'info'
                    }
                    label={
                      app.status === 'approved'
                        ? 'مقبول'
                        : app.status === 'rejected'
                        ? 'مرفوض'
                        : app.status === 'needs_info'
                        ? 'مطلوب استكمال'
                        : 'قيد المراجعة'
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[#78827D]">اسم المالك: </span>
                    <strong className="text-[#252A28]">{app.ownerName}</strong>
                  </div>
                  <div>
                    <span className="text-[#78827D]">المنطقة: </span>
                    <strong className="text-[#252A28]">{app.region}</strong>
                  </div>
                  <div>
                    <span className="text-[#78827D]">البريد: </span>
                    <strong className="text-[#252A28]">{app.email}</strong>
                  </div>
                  <div>
                    <span className="text-[#78827D]">الهاتف / واتساب: </span>
                    <strong className="text-[#252A28] tabular-nums">{app.phone}</strong>
                  </div>
                </div>

                <div className="bg-[#F6F4EE] rounded-xl p-3.5 text-xs space-y-1">
                  <div className="font-bold text-[#252A28]">وصف النشاط:</div>
                  <p className="text-[#78827D]">{app.description}</p>
                </div>

                <div className="border border-[#E4E7E2] rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#153D35]">
                      <FileText className="w-4 h-4" />
                      <span>مستند إثبات المشروع: {app.proofDocumentName}</span>
                    </div>
                    <StatusBadge tone="info" label={app.proofDocumentUrl ? 'مرفق للمعاينة' : 'بدون مرفق'} />
                  </div>
                  {app.proofDocumentUrl && (
                    <a href={app.proofDocumentUrl} target="_blank" rel="noreferrer" className="block">
                      <img
                        src={app.proofDocumentUrl}
                        alt="مستند إثبات المشروع"
                        className="w-full max-h-64 object-contain rounded-lg border border-[#E4E7E2] bg-[#F6F4EE]"
                      />
                    </a>
                  )}
                  {(app.logoUrl || app.coverUrl) && (
                    <div className="flex items-center gap-3 pt-1">
                      {app.logoUrl && (
                        <img src={app.logoUrl} alt="شعار المتجر" className="w-14 h-14 rounded-lg object-cover border border-[#E4E7E2]" />
                      )}
                      {app.coverUrl && (
                        <img src={app.coverUrl} alt="غلاف المتجر" className="h-14 rounded-lg object-cover border border-[#E4E7E2]" />
                      )}
                    </div>
                  )}
                  <p className="text-xs text-[#78827D]">{app.proofSummary}</p>
                </div>
              </div>

              {/* Decision Panel */}
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-[#252A28]">قرار المراجعة</h2>

                <label className="flex items-center gap-2 p-3 rounded-xl bg-[#E6EFEA] text-xs font-bold text-[#153D35] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifyOnApprove}
                    onChange={(e) => setVerifyOnApprove(e.target.checked)}
                  />
                  <span>منح شارة "متجر موثق" عند الاعتماد</span>
                </label>

                <TextInput
                  label="ملاحظة / سبب الرفض أو الاستكمال"
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder="اكتب السبب عند الرفض أو طلب الاستكمال..."
                />

                <div className="space-y-2 pt-2">
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() =>
                      reviewStoreApplication(app.id, 'approved', {
                        verifyStore: verifyOnApprove,
                      })
                    }
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    اعتماد المتجر
                  </Button>
                  <Button
                    variant="gold"
                    className="w-full"
                    onClick={() =>
                      reviewStoreApplication(app.id, 'needs_info', {
                        reason: decisionNote || 'يرجى استكمال بيانات المتجر.',
                      })
                    }
                  >
                    طلب استكمال البيانات
                  </Button>
                  <Button
                    variant="danger"
                    className="w-full"
                    onClick={() =>
                      reviewStoreApplication(app.id, 'rejected', {
                        reason: decisionNote || 'البيانات المقدّمة غير كافية.',
                      })
                    }
                  >
                    رفض الطلب
                  </Button>
                </div>
              </div>
            </div>
          </div>
        );
      }

      // 5. STORES MANAGEMENT (VERIFIED vs UNVERIFIED + EXPLICIT CONFIRMATION)
      case 'stores': {
        const detailStore = detailStoreId ? stores.find((x) => x.id === detailStoreId) : undefined;
        if (detailStore) {
          return (
            <StoreDetail
              store={detailStore}
              plans={plans}
              products={products}
              orders={orders}
              reports={reports}
              problemReports={problemReports}
              complaints={complaints}
              payments={payments}
              auditLogs={auditLogs}
              onBack={() => setDetailStoreId(null)}
              onToggleVerified={() => toggleStoreVerification(detailStore.id)}
              onSuspend={() => {
                setStoreActionReason('');
                setStoreActionModal({ store: detailStore, nextStatus: 'suspended' });
              }}
              onArchive={() => {
                setStoreActionReason('');
                setStoreActionModal({ store: detailStore, nextStatus: 'archived' });
              }}
              onReactivate={() => updateStoreStatus(detailStore.id, 'approved', 'إعادة تفعيل المتجر من الإدارة')}
              onToggleProductHidden={(p) => updateProduct(p.id, { archived: !p.archived })}
              onOpenReports={() => setAdminScreen('reports')}
              onGrantPlan={(plan, months) => adminGrantStorePlan(detailStore.id, plan, months)}
            />
          );
        }
        const filteredStores = stores.filter((s) => {
          if (storeFilter === 'verified' && !s.verified) return false;
          if (storeFilter === 'unverified' && s.verified) return false;
          if (storeFilter === 'suspended' && s.status !== 'suspended') return false;
          if (
            storeSearch.trim() &&
            !s.name.toLowerCase().includes(storeSearch.trim().toLowerCase()) &&
            !s.username.toLowerCase().includes(storeSearch.trim().toLowerCase())
          ) {
            return false;
          }
          return true;
        });

        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h1 className="text-xl font-extrabold text-[#252A28]">إدارة المتاجر المعتمدة والموقوفة</h1>
                <p className="text-xs text-[#78827D]">
                  التمييز الواضح بين المتجر الموثق وغير الموثق، مع تأكيد صريح قبل الإيقاف أو الأرشفة.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="w-full sm:w-72">
                <SearchInputBar
                  value={storeSearch}
                  onChange={setStoreSearch}
                  placeholder="بحث باسم المتجر أو Username..."
                />
              </div>
              <div className="flex gap-1.5 flex-wrap">
                {[
                  { id: 'all', label: `الكل (${stores.length})` },
                  { id: 'verified', label: 'الموثقة فقط' },
                  { id: 'unverified', label: 'غير الموثقة' },
                  { id: 'suspended', label: 'الموقوفة' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setStoreFilter(f.id as typeof storeFilter);
                      setStorePage(1);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      storeFilter === f.id
                        ? 'bg-[#153D35] text-white border-[#153D35]'
                        : 'bg-white text-[#252A28] border-[#E4E7E2]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#F6F4EE] border-b border-[#E4E7E2] text-[#78827D]">
                  <tr>
                    <th className="py-3 px-4 font-bold">المتجر</th>
                    <th className="py-3 px-4 font-bold">التوثيق</th>
                    <th className="py-3 px-4 font-bold">حالة التشغيل</th>
                    <th className="py-3 px-4 font-bold">المنطقة والباقة</th>
                    <th className="py-3 px-4 font-bold">إجراءات إدارية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7E2]">
                  {paginate(filteredStores, storePage, STORES_PAGE_SIZE).map((st) => (
                    <tr key={st.id}>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setDetailStoreId(st.id)}
                          className="font-bold text-[#153D35] underline-offset-2 hover:underline cursor-pointer text-right"
                        >
                          {st.name}
                        </button>
                        <div className="text-[11px] text-[#78827D]" dir="ltr">
                          @{st.username}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <VerifiedBadge verified={st.verified} />
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          tone={
                            st.status === 'approved'
                              ? 'success'
                              : st.status === 'suspended'
                              ? 'danger'
                              : st.status === 'pending'
                              ? 'warning'
                              : 'neutral'
                          }
                          label={
                            st.status === 'approved'
                              ? 'معتمد ونشط'
                              : st.status === 'suspended'
                              ? 'موقوف مؤقتاً'
                              : st.status === 'pending'
                              ? 'قيد المراجعة'
                              : 'مؤرشف'
                          }
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div>{st.region}</div>
                        <div className="text-[11px] text-[#78827D]">{PLAN_LIMITS[st.plan].label}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="primary" onClick={() => setDetailStoreId(st.id)}>
                            التفاصيل
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => toggleStoreVerification(st.id)}
                          >
                            <BadgeCheck className="w-3.5 h-3.5" />
                            {st.verified ? 'إلغاء التوثيق' : 'منح التوثيق'}
                          </Button>
                          {st.status === 'approved' ? (
                            <>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => {
                                  setStoreActionReason('');
                                  setStoreActionModal({ store: st, nextStatus: 'suspended' });
                                }}
                              >
                                <Ban className="w-3.5 h-3.5" />
                                إيقاف
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setStoreActionReason('');
                                  setStoreActionModal({ store: st, nextStatus: 'archived' });
                                }}
                              >
                                <Archive className="w-3.5 h-3.5" />
                                أرشفة
                              </Button>
                            </>
                          ) : st.status === 'pending' ? (
                            <span className="text-[11px] text-[#7a5812]">يُعتمد من «طلبات المتاجر»</span>
                          ) : (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() =>
                                updateStoreStatus(st.id, 'approved', 'إعادة تفعيل المتجر من الإدارة')
                              }
                            >
                              إعادة تفعيل
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-4 pb-3">
                <Pagination
                  page={Math.min(storePage, totalPages(filteredStores.length, STORES_PAGE_SIZE))}
                  totalPages={totalPages(filteredStores.length, STORES_PAGE_SIZE)}
                  onChange={setStorePage}
                />
              </div>
            </div>
          </div>
        );
      }

      // 6. USERS MANAGEMENT
      case 'users':
        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة المستخدمين</h1>
            {authProfile?.role === 'platform_owner' && (
              <form
                className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (!managerName.trim() || !managerEmail.trim()) return;
                  setManagerInviteLoading(true);
                  const result = await inviteTeamMember({ action: 'platform_admin', fullName: managerName.trim(), email: managerEmail.trim() });
                  setManagerInviteLoading(false);
                  if (result.ok) {
                    setManagerName('');
                    setManagerEmail('');
                    showToast('تم إرسال دعوة المدير إلى البريد الإلكتروني.', 'success');
                  } else {
                    showToast(result.error || 'تعذر إرسال الدعوة.', 'danger');
                  }
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-[#153D35]">إضافة مدير منصة</h2>
                    <p className="text-[11px] text-[#78827D] mt-1">سيصل للمدير رابط إنشاء كلمة المرور عبر Supabase Auth.</p>
                  </div>
                  <ShieldCheck className="w-5 h-5 text-[#2F7D58]" />
                </div>
                <div className="grid md:grid-cols-2 gap-2">
                  <TextInput label="اسم المدير" value={managerName} onChange={(event) => setManagerName(event.target.value)} />
                  <TextInput label="بريد المدير" type="email" value={managerEmail} onChange={(event) => setManagerEmail(event.target.value)} />
                </div>
                <Button type="submit" variant="primary" disabled={managerInviteLoading}>
                  {managerInviteLoading ? 'جارٍ إرسال الدعوة...' : 'إرسال دعوة المدير'}
                </Button>
              </form>
            )}
            <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#F6F4EE] border-b border-[#E4E7E2] text-[#78827D]">
                  <tr>
                    <th className="py-3 px-4">الاسم</th>
                    <th className="py-3 px-4">البريد والهاتف</th>
                    <th className="py-3 px-4">الدور</th>
                    <th className="py-3 px-4">المنطقة</th>
                    <th className="py-3 px-4">الحالة</th>
                    <th className="py-3 px-4">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7E2]">
                  {users.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 px-4 text-center text-[#78827D]">
                        لا يوجد مستخدمون لعرضهم.
                      </td>
                    </tr>
                  )}
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 px-4 font-bold">{u.name}</td>
                      <td className="py-3 px-4">
                        <div>{u.email}</div>
                        <div className="text-[11px] text-[#78827D] tabular-nums">{u.phone}</div>
                      </td>
                      <td className="py-3 px-4">
                        {u.role === 'admin' ? 'إدارة' : u.role === 'merchant' ? 'تاجر' : 'مشتري'}
                      </td>
                      <td className="py-3 px-4">{u.region}</td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          tone={u.status === 'active' ? 'success' : 'danger'}
                          label={u.status === 'active' ? 'نشط' : 'محظور'}
                        />
                      </td>
                      <td className="py-3 px-4">
                        <Button
                          size="sm"
                          variant={u.status === 'active' ? 'outline' : 'primary'}
                          onClick={() => toggleUserStatus(u.id)}
                        >
                          {u.status === 'active' ? 'حظر مؤقت' : 'فك الحظر'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

      // 7. ADMIN PRODUCTS
      case 'products':
        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة المنتجات على المنصة</h1>
            <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#F6F4EE] border-b border-[#E4E7E2] text-[#78827D]">
                  <tr>
                    <th className="py-3 px-4">المنتج</th>
                    <th className="py-3 px-4">المتجر</th>
                    <th className="py-3 px-4">السعر</th>
                    <th className="py-3 px-4">الحالة</th>
                    <th className="py-3 px-4">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7E2]">
                  {products.map((p) => {
                    const st = storeMap.get(p.storeId);
                    return (
                      <tr key={p.id}>
                        <td className="py-3 px-4 flex items-center gap-2.5">
                          <ImageWithFallback
                            src={p.images[0]}
                            alt={p.name}
                            className="w-10 h-10 rounded-lg object-cover border border-[#E4E7E2]"
                          />
                          <span className="font-bold text-[#252A28]">{p.name}</span>
                        </td>
                        <td className="py-3 px-4">{st?.name}</td>
                        <td className="py-3 px-4 font-bold tabular-nums">{p.price} ₪</td>
                        <td className="py-3 px-4">
                          <StatusBadge
                            tone={p.archived ? 'neutral' : 'success'}
                            label={p.archived ? 'مؤرشف' : 'معروض'}
                          />
                        </td>
                        <td className="py-3 px-4">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => updateProduct(p.id, { archived: !p.archived })}
                          >
                            {p.archived ? 'إعادة نشر' : 'أرشفة إدارية'}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );

      // 7b. AD CAMPAIGNS
      case 'ads':
        return <AdminAdsPanel stores={stores} />;

      // 8. REPORTS
      case 'reports':
        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">مراجعة المنتجات والبلاغات</h1>
            <div className="space-y-3">
              {reports.length === 0 && (
                <p className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">
                  لا توجد بلاغات حالياً.
                </p>
              )}
              {reports.map((rep) => (
                <div
                  key={rep.id}
                  className="bg-white border border-[#E4E7E2] rounded-2xl p-4 flex items-center justify-between gap-4 flex-wrap"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#252A28]">{rep.targetName}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#F6F4EE] border border-[#E4E7E2] text-[#78827D]">
                        {rep.targetType === 'review' ? 'مراجعة' : rep.targetType === 'store' ? 'متجر' : 'منتج'}
                      </span>
                      <StatusBadge
                        tone={
                          rep.status === 'open'
                            ? 'danger'
                            : rep.status === 'resolved'
                            ? 'success'
                            : 'neutral'
                        }
                        label={
                          rep.status === 'open'
                            ? 'مفتوح'
                            : rep.status === 'resolved'
                            ? 'تمت المعالجة'
                            : 'محفوظ'
                        }
                      />
                    </div>
                    <p className="text-xs text-[#78827D]">
                      سبب البلاغ: {rep.reason} · المبلّغ: {rep.reporterLabel} ({rep.createdAt})
                    </p>
                  </div>
                  {rep.status === 'open' && (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => resolveReport(rep.id, 'resolved')}
                      >
                        اتخاذ إجراء وحل البلاغ
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => resolveReport(rep.id, 'dismissed')}
                      >
                        حفظ البلاغ
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Problem reports from buyers and merchants */}
            <div className="space-y-3 pt-4 border-t border-[#E4E7E2]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-[#153D35]">بلاغات المشاكل (المشترون والتجار)</h2>
                <div className="flex gap-1.5">
                  {(['all', 'new', 'in_progress', 'answered', 'resolved'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setProblemStatusFilter(f)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        problemStatusFilter === f
                          ? 'bg-[#153D35] text-white'
                          : 'bg-white border border-[#E4E7E2] text-[#252A28]'
                      }`}
                    >
                      {f === 'all' ? 'الكل' : PROBLEM_REPORT_STATUS_LABELS[f]}
                    </button>
                  ))}
                </div>
              </div>
              {problemReports.filter((r) => problemStatusFilter === 'all' || r.status === problemStatusFilter)
                .length === 0 && (
                <p className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">
                  لا توجد بلاغات مشاكل هنا.
                </p>
              )}
              {problemReports
                .filter((r) => problemStatusFilter === 'all' || r.status === problemStatusFilter)
                .map((rep) => {
                  const typeLabel =
                    PROBLEM_TYPE_OPTIONS.find((t) => t.id === rep.problemType)?.label || rep.problemType;
                  const storeName = rep.storeId
                    ? stores.find((s) => s.id === rep.storeId)?.name || ''
                    : '';
                  return (
                    <div key={rep.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[#252A28]">{typeLabel}</span>
                          <StatusBadge
                            tone={rep.source === 'merchant' ? 'info' : 'neutral'}
                            label={rep.source === 'merchant' ? `تاجر${storeName ? `: ${storeName}` : ''}` : 'مشتري'}
                          />
                          <StatusBadge
                            tone={
                              rep.status === 'new' ? 'danger' : rep.status === 'resolved' ? 'success' : 'warning'
                            }
                            label={PROBLEM_REPORT_STATUS_LABELS[rep.status]}
                          />
                        </div>
                        <span className="text-[11px] text-[#78827D]">{rep.createdAt}</span>
                      </div>
                      <p className="text-xs text-[#252A28] whitespace-pre-wrap">{rep.details}</p>
                      <p className="text-[11px] text-[#78827D]" dir="ltr">
                        {rep.email}
                        {rep.reporterName ? ` · ${rep.reporterName}` : ''}
                      </p>
                      <div className="flex gap-2 flex-wrap pt-1">
                        {rep.status !== 'in_progress' && rep.status !== 'resolved' && (
                          <Button size="sm" variant="outline" onClick={() => resolveProblemReport(rep.id, 'in_progress')}>
                            قيد المعالجة
                          </Button>
                        )}
                        {rep.status !== 'resolved' && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => resolveProblemReport(rep.id, 'resolved', problemNotes[rep.id])}
                          >
                            تم الحل
                          </Button>
                        )}
                      </div>
                      <div className="flex gap-2 items-start">
                        <textarea
                          rows={1}
                          value={problemNotes[rep.id] ?? rep.adminNote}
                          onChange={(e) =>
                            setProblemNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                          }
                          placeholder="ملاحظة إدارية (اختياري)..."
                          className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-[#E4E7E2] text-xs text-[#252A28] placeholder:text-[#78827D] focus:outline-none focus:ring-2 focus:ring-[#153D35]/20"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => resolveProblemReport(rep.id, rep.status, problemNotes[rep.id] ?? rep.adminNote)}
                        >
                          حفظ الملاحظة
                        </Button>
                      </div>
                      {rep.replyText && (
                        <div className="bg-[#F6F7F5] rounded-xl p-3 space-y-1">
                          <p className="text-[11px] font-bold text-[#153D35]">
                            الرد المسجل{rep.repliedAt ? ` (${rep.repliedAt})` : ''} — يُرسل من بريد SOUQNA:
                          </p>
                          <p className="text-xs text-[#252A28] whitespace-pre-wrap">{rep.replyText}</p>
                        </div>
                      )}
                      <div className="flex gap-2 items-start">
                        <textarea
                          rows={2}
                          value={problemReplies[rep.id] ?? ''}
                          onChange={(e) =>
                            setProblemReplies((prev) => ({ ...prev, [rep.id]: e.target.value }))
                          }
                          placeholder="نص الرد الذي أرسلته من بريد SOUQNA (للسجل)..."
                          maxLength={4000}
                          className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-[#E4E7E2] text-xs text-[#252A28] placeholder:text-[#78827D] focus:outline-none focus:ring-2 focus:ring-[#153D35]/20"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const text = (problemReplies[rep.id] ?? '').trim();
                            if (text.length >= 2) replyProblemReport(rep.id, text);
                          }}
                        >
                          تسجيل الرد
                        </Button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        );

      // 9. ORDERS & COMPLAINTS
      case 'platform-reports':
        return renderPlatformReports();
      case 'orders-complaints':
        return (
          <div className="space-y-6">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة الطلبات والشكاوى</h1>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-[#153D35]">الشكاوى المفتوحة والمحلولة</h2>
              {complaints.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-xl bg-[#F6F4EE] flex items-center justify-between gap-3 flex-wrap text-xs"
                >
                  <div>
                    <div className="font-bold text-[#252A28]">
                      {c.orderNumber} · {c.storeName} ({c.customerName})
                    </div>
                    <p className="text-[#78827D] mt-0.5">{c.subject}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      tone={c.status === 'resolved' ? 'success' : c.status === 'investigating' ? 'warning' : 'danger'}
                      label={c.status === 'resolved' ? 'تم الحل' : c.status === 'investigating' ? 'قيد المتابعة' : 'مفتوحة'}
                    />
                    {c.status !== 'resolved' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => updateComplaintStatus(c.id, 'resolved')}
                      >
                        إغلاق الشكوى
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#F6F4EE] border-b border-[#E4E7E2] text-[#78827D]">
                  <tr>
                    <th className="py-3 px-4">رقم الطلب</th>
                    <th className="py-3 px-4">المتجر</th>
                    <th className="py-3 px-4">المشتري</th>
                    <th className="py-3 px-4">القناة</th>
                    <th className="py-3 px-4">الإجمالي</th>
                    <th className="py-3 px-4">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7E2]">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 px-4 font-bold tabular-nums">{o.orderNumber}</td>
                      <td className="py-3 px-4">{o.storeName}</td>
                      <td className="py-3 px-4">{o.customerName}</td>
                      <td className="py-3 px-4">{o.channel === 'whatsapp' ? 'واتساب' : 'المنصة'}</td>
                      <td className="py-3 px-4 font-bold tabular-nums">{o.total} ₪</td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          tone={ORDER_STATUS_META[o.status].tone}
                          label={ORDER_STATUS_META[o.status].label}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

      // 10. CATEGORIES MANAGEMENT
      case 'categories':
        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة التصنيفات</h1>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addCategory(newCategoryName);
                setNewCategoryName('');
              }}
              className="bg-white border border-[#E4E7E2] rounded-2xl p-4 flex gap-3 items-end"
            >
              <TextInput
                label="إضافة تصنيف جديد"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="مثال: القرطاسية والكتب"
              />
              <Button type="submit" variant="primary">
                <Plus className="w-4 h-4" />
                إضافة
              </Button>
            </form>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl divide-y divide-[#E4E7E2]">
              {[...categories].sort((a, b) => a.sortOrder - b.sortOrder).map((cat, idx, ordered) => (
                <div key={cat.id} className="p-4 flex items-center justify-between gap-3 flex-wrap text-xs">
                  {editingCatId === cat.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (editingCatName.trim()) {
                          renameCategory(cat.id, editingCatName);
                        }
                        setEditingCatId(null);
                      }}
                      className="flex items-center gap-2 flex-1 min-w-[220px]"
                    >
                      <TextInput
                        value={editingCatName}
                        onChange={(e) => setEditingCatName(e.target.value)}
                        aria-label="اسم التصنيف"
                      />
                      <Button type="submit" size="sm" variant="primary">
                        حفظ
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingCatId(null)}
                      >
                        إلغاء
                      </Button>
                    </form>
                  ) : (
                    <div>
                      <div className="font-bold text-[#252A28]">{cat.name}</div>
                      <div className="text-[11px] text-[#78827D] tabular-nums">
                        الترتيب: {cat.sortOrder} · {countProductsInCategory(products, cat.id)} منتج
                      </div>
                    </div>
                  )}
                  <div className="flex items-center gap-2 flex-wrap">
                    <StatusBadge
                      tone={cat.active ? 'success' : 'neutral'}
                      label={cat.active ? 'مفعل' : 'مخفي'}
                    />
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === 0}
                        onClick={() => moveCategory(cat.id, 'up')}
                        aria-label="تقديم التصنيف"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === ordered.length - 1}
                        onClick={() => moveCategory(cat.id, 'down')}
                        aria-label="تأخير التصنيف"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setEditingCatName(cat.name);
                      }}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      تعديل
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => toggleCategoryActive(cat.id)}
                    >
                      {cat.active ? 'إخفاء' : 'تفعيل'}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => setDeletingCatId(cat.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      حذف
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <ModalDialog
              open={deletingCatId !== null}
              title="تأكيد حذف التصنيف"
              onClose={() => setDeletingCatId(null)}
              footer={
                <>
                  <Button variant="ghost" size="sm" onClick={() => setDeletingCatId(null)}>
                    تراجع
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      if (deletingCatId) deleteCategory(deletingCatId);
                      setDeletingCatId(null);
                    }}
                  >
                    نعم، حذف التصنيف
                  </Button>
                </>
              }
            >
              <p className="text-xs text-[#252A28] leading-relaxed">
                {(() => {
                  const cat = categories.find((c) => c.id === deletingCatId);
                  const affected = products.filter((pr) => pr.categoryId === deletingCatId).length;
                  if (!cat) return '';
                  return affected > 0
                    ? `سيُحذف تصنيف «${cat.name}» نهائياً، ويبقى ${affected} منتج مرتبط به ضمن المتاجر لكن بلا تصنيف.`
                    : `سيُحذف تصنيف «${cat.name}» نهائياً. لا منتجات مرتبطة به.`;
                })()}
              </p>
            </ModalDialog>
          </div>
        );

      // 11. PLANS & SUBSCRIPTIONS
      case 'plans':
        return (
          <div className="space-y-5">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة الباقات والاشتراكات</h1>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map((pl) => (
                <div key={pl.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold text-[#252A28]">{pl.name}</h2>
                      <span className="text-base font-extrabold text-[#153D35] tabular-nums">
                        {pl.monthlyPrice === 0 ? 'مجاني' : `${pl.monthlyPrice} ₪/شهر`}
                      </span>
                    </div>
                    {pl.monthlyPrice > 0 && (
                      <div className="text-[11px] font-bold text-[#2F7D58] tabular-nums">
                        سنوياً: {yearlyPrice(pl.monthlyPrice, platformSettings.yearlyDiscountPercent).toFixed(2)} ₪ (توفير {yearlySaving(pl.monthlyPrice, platformSettings.yearlyDiscountPercent).toFixed(2)} ₪)
                      </div>
                    )}
                    <p className="text-xs text-[#78827D]">{pl.subtitle}</p>
                    <div className="text-xs font-semibold text-[#252A28] pt-2 border-t border-[#E4E7E2]">
                      الحد الأقصى للمنتجات: {formatMaxProducts(pl.maxProducts)}
                    </div>
                    <div className="text-xs font-semibold text-[#252A28] tabular-nums">
                      ساعات الإبراز الشهرية: {pl.featuredHoursMonthly ?? 0}
                    </div>
                    <div className="text-xs text-[#78827D] tabular-nums">
                      المتاجر المشتركة حالياً: {stores.filter((s) => s.plan === pl.id).length}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() =>
                      setEditingPlan({
                        id: pl.id,
                        name: pl.name,
                        monthlyPrice: String(pl.monthlyPrice),
                        maxProducts: String(pl.maxProducts),
                        featuredHoursMonthly: String(pl.featuredHoursMonthly ?? 0),
                        subtitle: pl.subtitle,
                      })
                    }
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    تعديل الباقة
                  </Button>
                </div>
              ))}
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#252A28]">قواعد الاشتراك</h2>
              <div className="grid grid-cols-2 gap-3">
                <TextInput
                  label="مهلة السماح بعد الانتهاء (أيام)"
                  type="number"
                  min={0}
                  max={60}
                  value={graceDraft}
                  onChange={(e) => setGraceDraft(e.target.value)}
                />
                <TextInput
                  label="خصم الاشتراك السنوي (%)"
                  type="number"
                  min={0}
                  max={90}
                  value={discountDraft}
                  onChange={(e) => setDiscountDraft(e.target.value)}
                />
              </div>
              <p className="text-[11px] text-[#78827D] leading-relaxed">
                المهلة: أيام بعد انتهاء الاشتراك قبل العودة للباقة المجانية (المنتجات لا تُحذف). الخصم: يطبّق على السعر السنوي لكل الباقات.
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  updatePlatformSettings({
                    ...platformSettings,
                    subscriptionGraceDays: Math.min(60, Math.max(0, Math.round(Number(graceDraft) || 0))),
                    yearlyDiscountPercent: Math.min(90, Math.max(0, Math.round(Number(discountDraft) || 0))),
                  })
                }
              >
                حفظ قواعد الاشتراك
              </Button>
            </div>

            <ModalDialog
              open={Boolean(editingPlan)}
              title={`تعديل باقة ${editingPlan?.name || ''}`}
              onClose={() => setEditingPlan(null)}
            >
              {editingPlan && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updatePlan(editingPlan.id, {
                      monthlyPrice: Math.max(0, Number(editingPlan.monthlyPrice) || 0),
                      maxProducts: Math.max(1, Number(editingPlan.maxProducts) || 10),
                      featuredHoursMonthly: Math.max(0, Number(editingPlan.featuredHoursMonthly) || 0),
                      subtitle: editingPlan.subtitle.trim() || undefined,
                    });
                    setEditingPlan(null);
                  }}
                  className="space-y-3"
                >
                  <TextInput
                    label="السعر الشهري (₪)"
                    type="number"
                    value={editingPlan.monthlyPrice}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, monthlyPrice: e.target.value })
                    }
                    required
                  />
                  <TextInput
                    label="الحد الأقصى للمنتجات (999 = غير محدود)"
                    type="number"
                    value={editingPlan.maxProducts}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, maxProducts: e.target.value })
                    }
                    required
                  />
                  <TextInput
                    label="ساعات الإبراز الشهرية (0 = غير متاح)"
                    type="number"
                    value={editingPlan.featuredHoursMonthly}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, featuredHoursMonthly: e.target.value })
                    }
                    required
                  />
                  <TextInput
                    label="وصف الباقة المختصر"
                    value={editingPlan.subtitle}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, subtitle: e.target.value })
                    }
                  />
                  <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={() => setEditingPlan(null)}>
                      إلغاء
                    </Button>
                    <Button type="submit" variant="primary">
                      حفظ التعديلات
                    </Button>
                  </div>
                </form>
              )}
            </ModalDialog>
          </div>
        );

      // 12. PAYMENTS & COUPONS
      case 'payments-coupons':
        return (
          <div className="space-y-6">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة المدفوعات والكوبونات</h1>
            {(() => {
              const pay = payments.find((x) => x.id === confirmPaymentId);
              const st = pay ? stores.find((x) => x.id === pay.storeId) : undefined;
              const tier = pay?.planId;
              const kind = pay?.paymentKind || 'new';
              const months = pay?.billingPeriod === 'yearly' ? 12 : 1;
              const today = localDateString();
              const active = Boolean(st && st.plan !== 'free' && st.planEndDate >= today);
              const resultingEnd = !st
                ? ''
                : kind === 'upgrade'
                ? st.planEndDate
                : addPlanMonths(active ? st.planEndDate : today, months);
              return (
                <ModalDialog
                  open={Boolean(pay)}
                  title="تأكيد تفعيل الاشتراك"
                  onClose={() => setConfirmPaymentId(null)}
                >
                  {pay && (
                    <div className="space-y-3 text-xs">
                      <div className="rounded-xl bg-[#F6F4EE] p-3 space-y-1.5">
                        <div className="font-bold text-[#252A28]">{pay.storeName}</div>
                        <div className="text-[#78827D]">
                          {kind === 'upgrade' ? 'ترقية خلال المدة' : active ? 'تجديد مبكر' : 'اشتراك جديد/بعد الانتهاء'}
                          {' · '}
                          {tier ? PLAN_LIMITS[tier].label : ''} {pay.billingPeriod === 'yearly' ? '(سنوي)' : '(شهري)'}
                        </div>
                        {st && (
                          <div className="text-[#78827D] tabular-nums">
                            الحالية: {PLAN_LIMITS[st.plan].label} حتى {st.planEndDate}
                          </div>
                        )}
                      </div>
                      <div className="rounded-xl border border-[#D5A64A]/60 p-3 text-center">
                        <div className="text-[11px] text-[#78827D]">
                          {kind === 'upgrade' ? 'المبلغ المستحق (فرق السعر لباقي المدة)' : 'المبلغ المستحق'}
                        </div>
                        <div className="text-xl font-extrabold text-[#153D35] tabular-nums">{pay.amount} ₪</div>
                        {pay.discountPercent ? (
                          <div className="mt-1 text-[11px] text-[#78827D] tabular-nums">
                            السعر الأصلي {pay.baseAmount ?? ''} ₪ · خصم {pay.discountPercent}% (
                            {pay.discountSource === 'referral_reward'
                              ? 'مكافأة دعوة'
                              : pay.discountSource === 'invite_months'
                              ? 'شهر خصم من كود دعوة'
                              : 'كود دعوة'}
                            )
                          </div>
                        ) : null}
                      </div>
                      <div className="text-[#252A28] tabular-nums">
                        {kind === 'upgrade'
                          ? `تاريخ الانتهاء يبقى ${resultingEnd}`
                          : `ينتهي الاشتراك بعد التفعيل: ${resultingEnd}`}
                      </div>
                      <p className="text-[11px] text-[#78827D]">تأكد أنك استلمت المبلغ قبل التفعيل.</p>
                      <div className="flex gap-2">
                        <Button
                          variant="primary"
                          className="flex-1"
                          onClick={() => {
                            const id = pay.id;
                            setConfirmPaymentId(null);
                            void adminActivatePlanPayment(id).then(() => { refreshReferrals(); refreshInviteCodes(); });
                          }}
                        >
                          استلمت المبلغ، فعّل
                        </Button>
                        <Button variant="outline" onClick={() => setConfirmPaymentId(null)}>
                          إلغاء
                        </Button>
                      </div>
                    </div>
                  )}
                </ModalDialog>
              );
            })()}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
                <h2 className="text-sm font-bold text-[#252A28]">سجل المدفوعات</h2>
                <div className="divide-y divide-[#E4E7E2]">
                  {payments.map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-[#252A28]">{p.storeName}</div>
                        <div className="text-[11px] text-[#78827D]">{p.description}</div>
                        {p.type === 'subscription' && (
                          <div className="text-[11px] font-bold text-[#153D35]">
                            {p.paymentKind === 'upgrade' ? 'ترقية (فرق السعر)' : p.billingPeriod === 'yearly' ? 'سنوي' : 'شهري'}
                          </div>
                        )}
                      </div>
                      <div className="text-left space-y-1">
                        <div className="font-extrabold text-[#153D35] tabular-nums">{p.amount} ₪</div>
                        <StatusBadge
                          tone={p.status === 'paid' ? 'success' : p.status === 'failed' || p.status === 'cancelled' ? 'danger' : 'warning'}
                          label={p.status === 'paid' ? 'مدفوع' : p.status === 'processing' ? 'قيد المعالجة' : p.status === 'pending' ? 'معلق' : p.status === 'cancelled' ? 'ملغي' : 'فشل'}
                        />
                        {p.type === 'subscription' && p.status !== 'paid' && p.status !== 'cancelled' && p.status !== 'failed' && (
                          <div>
                            <Button size="sm" variant="primary" onClick={() => setConfirmPaymentId(p.id)}>
                              تفعيل الاشتراك
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
                <h2 className="text-sm font-bold text-[#252A28]">الكوبونات</h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    addCoupon(newCouponCode, Number(newCouponPercent) || 10, newCouponScope);
                    setNewCouponCode('');
                  }}
                  className="grid grid-cols-3 gap-2 items-end"
                >
                  <TextInput
                    label="الكود"
                    value={newCouponCode}
                    onChange={(e) => setNewCouponCode(e.target.value)}
                    placeholder="SPRING25"
                  />
                  <TextInput
                    label="الخصم %"
                    type="number"
                    value={newCouponPercent}
                    onChange={(e) => setNewCouponPercent(e.target.value)}
                  />
                  <Button type="submit" variant="primary">
                    إنشاء
                  </Button>
                </form>

                <div className="divide-y divide-[#E4E7E2]">
                  {coupons.map((c) => (
                    <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-mono font-bold text-[#153D35]">{c.code}</div>
                        <div className="text-[11px] text-[#78827D] tabular-nums">
                          خصم {c.discountPercent}% · {c.scope} · استخدام {c.usageCount}/{c.maxUsage}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={c.active ? 'outline' : 'primary'}
                        onClick={() => toggleCouponActive(c.id)}
                      >
                        {c.active ? 'تعطيل' : 'تفعيل'}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-[#252A28]">أكواد الدعوة</h2>
              <p className="text-[11px] text-[#78827D]">
                أكواد "المتاجر الأولى" تُنشأ تلقائياً لأول 10 متاجر مسجلة (استخدام واحد: خصم 15% على
                Business و10% على Pro لمدة شهرين). كل متجر معتمد بعد ذلك يحصل على كود متجر بلا حد
                استخدام. هنا تنشئ أكواداً مخصصة بعدد استخدامات وخصومات ومدة تحددها.
              </p>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2 items-end">
                <TextInput
                  label="الكود"
                  value={newInviteCode}
                  onChange={(e) => setNewInviteCode(e.target.value)}
                  placeholder="RAMADAN30"
                  dir="ltr"
                />
                <TextInput
                  label="عدد الاستخدامات"
                  type="number"
                  value={newInviteUses}
                  onChange={(e) => setNewInviteUses(e.target.value)}
                />
                <TextInput
                  label="مدة الخصم (أشهر)"
                  type="number"
                  value={newInviteMonths}
                  onChange={(e) => setNewInviteMonths(e.target.value)}
                />
                <TextInput
                  label="خصم Pro %"
                  type="number"
                  value={newInvitePro}
                  onChange={(e) => setNewInvitePro(e.target.value)}
                />
                <TextInput
                  label="خصم Business %"
                  type="number"
                  value={newInviteBusiness}
                  onChange={(e) => setNewInviteBusiness(e.target.value)}
                />
                <TextInput
                  label="خصم Ultra %"
                  type="number"
                  value={newInviteUltra}
                  onChange={(e) => setNewInviteUltra(e.target.value)}
                />
              </div>
              <div>
                <Button variant="primary" onClick={createAdminInviteCode}>
                  إنشاء كود دعوة
                </Button>
              </div>
              <div className="divide-y divide-[#E4E7E2]">
                {inviteCodes.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-mono font-bold text-[#153D35]" dir="ltr">{c.code}</div>
                      <div className="text-[11px] text-[#78827D] tabular-nums">
                        {c.kind === 'founding_store' ? 'متجر أولي' : c.kind === 'referral' ? 'كود متجر' : 'كود إدارة'} · Pro {c.discount_pro_percent}%
                        {' · '}Business {c.discount_business_percent}%
                        {' · '}Ultra {c.discount_ultra_percent}% · {c.discount_months} شهر · استخدام{' '}
                        {c.uses_count}/{c.max_uses}
                      </div>
                    </div>
                    <Button size="sm" variant={c.active ? 'outline' : 'primary'} onClick={() => toggleInviteCode(c.id, c.active)}>
                      {c.active ? 'تعطيل' : 'تفعيل'}
                    </Button>
                  </div>
                ))}
                {inviteCodes.length === 0 && (
                  <p className="py-3 text-[11px] text-[#78827D]">لا توجد أكواد دعوة بعد.</p>
                )}
              </div>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-[#252A28]">مكافآت دعوة المتاجر</h2>
              <p className="text-[11px] text-[#78827D] leading-relaxed">
                عندما يفعّل المتجر المدعو أول اشتراك مدفوع (بعد تأكيدك استلام المبلغ)، يحصل المتجر الداعي على
                خصم مرة واحدة على دفعة اشتراك شهري. لا يجتمع خصمان على دفعة واحدة: كود الدعوة المكتوب يغلب،
                وإلا يُطبّق الأكبر بين شهور خصم الدعوة والمكافأة.
              </p>
              <div className="grid grid-cols-2 gap-2 items-end">
                <TextInput
                  label="نسبة المكافأة (%)"
                  type="number"
                  min={0}
                  max={100}
                  value={referralPercentDraft}
                  onChange={(e) => setReferralPercentDraft(e.target.value)}
                />
                <TextInput
                  label="الحد الشهري لمكافآت المتجر الواحد"
                  type="number"
                  min={0}
                  max={100}
                  value={referralCapDraft}
                  onChange={(e) => setReferralCapDraft(e.target.value)}
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  updatePlatformSettings({
                    ...platformSettings,
                    referralRewardPercent: Math.min(100, Math.max(0, Math.round(Number(referralPercentDraft) || 0))),
                    referralMonthlyCap: Math.min(100, Math.max(0, Math.round(Number(referralCapDraft) || 0))),
                  })
                }
              >
                حفظ إعدادات المكافآت
              </Button>
              <div className="divide-y divide-[#E4E7E2]">
                {referralRows.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-[#252A28] truncate">
                        {r.inviter_name} ← {r.invited_name}
                      </div>
                      <div className="text-[11px] text-[#78827D] tabular-nums">
                        خصم {r.reward_percent}% · {String(r.created_at).slice(0, 10)}
                        {r.note ? ` · ${r.note}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge tone={REFERRAL_STATUS_LABEL[r.status].tone} label={REFERRAL_STATUS_LABEL[r.status].label} />
                      {r.status === 'available' && (
                        <Button size="sm" variant="outline" onClick={() => revokeReferralReward(r.id)}>
                          إلغاء
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
                {referralRows.length === 0 && (
                  <p className="py-3 text-[11px] text-[#78827D]">لا توجد مكافآت دعوة بعد.</p>
                )}
              </div>
            </div>
          </div>
        );

      // 12. PLATFORM SETTINGS & INTEGRATIONS
      case 'settings':
        return (
          <div className="space-y-5 max-w-2xl">
            <h1 className="text-xl font-extrabold text-[#252A28]">إعدادات المنصة والربط السحابي</h1>

            {authProfile?.role === 'platform_owner' && (
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-[#153D35]">صلاحيات فريق الإدارة</h2>
                <p className="text-[11px] text-[#78827D]">
                  أنت المالك وتملك كل الصلاحيات دائماً. عطّل ما تشاء عن أي مشرف آخر؛ ما لم تُعطّله يبقى مسموحاً.
                </p>
                {!adminTeam ? (
                  <p className="text-xs text-[#78827D]">جارٍ تحميل الفريق...</p>
                ) : (
                  adminTeam
                    .filter((m) => m.role !== 'platform_owner')
                    .map((m) => (
                      <div key={m.userId} className="border border-[#E4E7E2] rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#252A28]">{m.fullName || m.email}</span>
                          <StatusBadge tone="info" label={m.role === 'platform_admin' ? 'مشرف' : 'موظف إدارة'} />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {([
                            ['view_reports', 'عرض التقارير'],
                            ['manage_stores', 'إدارة المتاجر'],
                            ['manage_users', 'إدارة المستخدمين'],
                            ['manage_payments', 'إدارة المدفوعات'],
                            ['manage_settings', 'إدارة الإعدادات'],
                          ] as const).map(([key, label]) => {
                            const allowed = m.permissions[key] !== false;
                            return (
                              <label key={key} className="flex items-center justify-between text-[11px] font-semibold bg-[#F6F4EE] rounded-lg px-2.5 py-1.5 cursor-pointer">
                                <span>{label}</span>
                                <input
                                  type="checkbox"
                                  checked={allowed}
                                  onChange={(e) => {
                                    const v = e.target.checked;
                                    void setAdminPermission(m.userId, key, v).then((ok) => {
                                      if (!ok) {
                                        showToast('تعذر حفظ الصلاحية', 'danger');
                                        return;
                                      }
                                      setAdminTeam((prev) =>
                                        (prev || []).map((x) =>
                                          x.userId === m.userId
                                            ? { ...x, permissions: { ...x.permissions, [key]: v } }
                                            : x
                                        )
                                      );
                                      showToast('حُدّثت الصلاحية', 'success');
                                    });
                                  }}
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))
                )}
              </div>
            )}

            {/* Supabase & Cloudflare R2 Readiness Panel */}
            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-[#153D35]">حالة الربط الإنتاجي</h2>
                <StatusBadge
                  tone={
                    integrationsStatus.supabaseConfigured && integrationsStatus.cloudflareR2Configured
                      ? 'success'
                      : 'warning'
                  }
                  label={
                    integrationsStatus.supabaseConfigured && integrationsStatus.cloudflareR2Configured
                      ? 'متصل بالكامل'
                      : 'جاهز للربط عبر المفاتيح'
                  }
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#252A28] inline-flex items-center gap-1.5">
                      <Database className="w-4 h-4 text-[#153D35]" />
                      Supabase (البيانات والمستخدمون)
                    </span>
                    <StatusBadge
                      tone={integrationsStatus.supabaseConfigured ? 'success' : 'neutral'}
                      label={integrationsStatus.supabaseConfigured ? 'متصل' : 'بانتظار الإعداد'}
                    />
                  </div>
                  <p className="text-[11px] text-[#78827D] leading-relaxed">
                    {integrationsStatus.supabaseConfigured
                      ? 'قاعدة البيانات متصلة، وتُحفظ التغييرات فيها مباشرة مع سياسات الوصول (RLS).'
                      : 'مخطط الجداول وسياسات RLS جاهزة للتفعيل فور إضافة عنوان المشروع ومفتاح الوصول العام.'}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#252A28] inline-flex items-center gap-1.5">
                      <Cloud className="w-4 h-4 text-[#153D35]" />
                      Cloudflare R2 (تخزين الصور)
                    </span>
                    <StatusBadge
                      tone={integrationsStatus.cloudflareR2Configured ? 'success' : 'neutral'}
                      label={integrationsStatus.cloudflareR2Configured ? 'متصل' : 'بانتظار الإعداد'}
                    />
                  </div>
                  <p className="text-[11px] text-[#78827D] leading-relaxed">
                    نقطة الرفع الخادومية الآمنة والتوقيع المباشر جاهزان للعمل مع حاوية R2 العامة.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-4">
              <TextInput
                label="اسم المنصة"
                value={settingsDraft.platformName}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, platformName: e.target.value })
                }
              />
              <TextInput
                label="واتساب الدعم الفني"
                value={settingsDraft.supportWhatsapp}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, supportWhatsapp: e.target.value })
                }
              />
              <TextInput
                label="ملخص شروط المشتري والدفع"
                value={settingsDraft.buyerTermsSummary}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, buyerTermsSummary: e.target.value })
                }
              />
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#F6F4EE] text-xs font-semibold cursor-pointer">
                <span>السماح بالشراء كضيف دون إنشاء حساب</span>
                <input
                  type="checkbox"
                  checked={settingsDraft.guestCheckoutEnabled}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      guestCheckoutEnabled: e.target.checked,
                    })
                  }
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#F6F4EE] text-xs font-semibold cursor-pointer">
                <span>تفعيل وضع الصيانة</span>
                <input
                  type="checkbox"
                  checked={settingsDraft.maintenanceMode}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      maintenanceMode: e.target.checked,
                    })
                  }
                />
              </label>
              <Button variant="primary" onClick={() => updatePlatformSettings(settingsDraft)}>
                حفظ إعدادات المنصة
              </Button>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-[#153D35]">واجهة الصفحة الرئيسية (الهيرو)</h2>
                <StatusBadge tone="info" label="يظهر لكل الزوار" />
              </div>
              <TextInput
                label="الشريط العلوي الصغير"
                value={settingsDraft.heroBadge}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, heroBadge: e.target.value })}
              />
              <TextInput
                label="العنوان الرئيسي"
                value={settingsDraft.heroTitle}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, heroTitle: e.target.value })}
              />
              <TextInput
                label="النص التعريفي"
                value={settingsDraft.heroSubtitle}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, heroSubtitle: e.target.value })}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TextInput
                  label="زر أول (ذهبي)"
                  value={settingsDraft.heroPrimaryLabel}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, heroPrimaryLabel: e.target.value })
                  }
                />
                <TextInput
                  label="زر ثانٍ (شفاف)"
                  value={settingsDraft.heroSecondaryLabel}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, heroSecondaryLabel: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <span className="text-xs font-bold text-[#252A28]">صورة الخلفية (اختياري)</span>
                {settingsDraft.heroImageUrl ? (
                  <div className="relative rounded-xl overflow-hidden border border-[#E4E7E2]">
                    <img
                      src={settingsDraft.heroImageUrl}
                      alt="صورة الهيرو"
                      className="w-full h-36 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setSettingsDraft({ ...settingsDraft, heroImageUrl: '' })}
                      className="absolute top-2 left-2 px-2.5 py-1 rounded-lg bg-black/55 text-white text-[11px] font-bold cursor-pointer"
                    >
                      إزالة الصورة
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#78827D]">
                    بدون صورة يظهر التدرج الأخضر الافتراضي.
                  </p>
                )}
                <label
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#153D35]/30 text-xs font-bold text-[#153D35] cursor-pointer hover:bg-[#153D35]/5 ${
                    heroUploading ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <ImagePlus className="w-4 h-4" />
                  {heroUploading ? 'جاري الرفع...' : 'رفع صورة للهيرو'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setHeroUploading(true);
                      const result = await uploadMediaImage(file, 'site');
                      setHeroUploading(false);
                      if (result.ok && result.url) {
                        setSettingsDraft((prev) => ({ ...prev, heroImageUrl: result.url! }));
                        showToast('تم رفع الصورة، اضغط حفظ لتثبيتها', 'success');
                      } else {
                        showToast(result.error || 'تعذر رفع الصورة', 'danger');
                      }
                    }}
                  />
                </label>
              </div>
              <Button variant="primary" onClick={() => updatePlatformSettings(settingsDraft)}>
                حفظ واجهة الهيرو
              </Button>
            </div>

            {!integrationsStatus.supabaseConfigured && (
            <div className="bg-white border border-[#B54747]/30 rounded-2xl p-5 flex items-center justify-between gap-4 flex-wrap">
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-[#B54747]">استعادة بيانات العرض الافتراضية</h2>
                <p className="text-xs text-[#78827D]">
                  وضع تجريبي: تُحفظ التغييرات محلياً في المتصفح لأن قاعدة البيانات غير متصلة. يمكنك إعادة ضبط البيانات في أي وقت.
                </p>
              </div>
              <Button variant="danger" size="sm" onClick={() => setResetConfirmOpen(true)}>
                <RotateCcw className="w-3.5 h-3.5" />
                استعادة البيانات الافتراضية
              </Button>
            </div>
            )}

            <ModalDialog
              open={resetConfirmOpen}
              title="تأكيد استعادة البيانات الافتراضية"
              onClose={() => setResetConfirmOpen(false)}
              footer={
                <>
                  <Button variant="ghost" size="sm" onClick={() => setResetConfirmOpen(false)}>
                    تراجع
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      resetDemoData();
                      setResetConfirmOpen(false);
                    }}
                  >
                    نعم، استعادة البيانات
                  </Button>
                </>
              }
            >
              <p className="text-xs text-[#252A28]">
                سيؤدي هذا الإجراء إلى مسح التعديلات المحفوظة محلياً واسترجاع المتاجر والمنتجات والطلبات الأولية.
              </p>
            </ModalDialog>
          </div>
        );

      // 17. AUDIT LOG
      case 'audit-log':
        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">سجل العمليات الإدارية (Audit Log)</h1>
            <div className="bg-white border border-[#E4E7E2] rounded-2xl divide-y divide-[#E4E7E2]">
              {auditLogs.length === 0 && (
                <p className="p-6 text-center text-xs text-[#78827D]">لا توجد عمليات مسجلة بعد.</p>
              )}
              {auditLogs.map((log) => (
                <div key={log.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        tone={
                          log.severity === 'danger'
                            ? 'danger'
                            : log.severity === 'warning'
                            ? 'warning'
                            : 'info'
                        }
                        label={log.action}
                      />
                      <span className="font-bold text-[#252A28]">{log.target}</span>
                    </div>
                    <p className="text-[#78827D]">
                      {log.details} — بواسطة: {log.actor}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#78827D] tabular-nums shrink-0">
                    {log.timestamp}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#F6F4EE] flex flex-col lg:flex-row">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex w-[260px] shrink-0 bg-white border-l border-[#E4E7E2] flex-col justify-between p-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E4E7E2]">
            <span className="text-sm font-extrabold text-[#153D35]">لوحة الإدارة</span>
            <span className="text-[11px] font-semibold text-[#78827D]">{ADMIN_NAV_ITEMS.length} قسماً</span>
          </div>
          <nav className="space-y-1" aria-label="قائمة لوحة الإدارة">
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = adminScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAdminScreen(item.id)}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2.5 text-right transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#153D35] text-white'
                      : 'text-[#252A28] hover:bg-[#F6F4EE]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void signOut()}
        >
          <LogOut className="w-4 h-4" />
          تسجيل الخروج
        </Button>
      </aside>

      {/* Mobile Admin Header Bar */}
      <div className="lg:hidden bg-white border-b border-[#E4E7E2] px-4 py-3 flex items-center justify-between">
        <BrandLogo />
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          className="h-9 px-3 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer"
        >
          {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          قائمة الإدارة
        </button>
      </div>

      <SmoothMenuOverlay
        open={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        title="قائمة لوحة الإدارة"
      >
        <div className="flex items-center justify-between pb-2 border-b border-[#E4E7E2]">
          <span className="text-xs font-extrabold text-[#153D35]">قائمة لوحة الإدارة</span>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="w-8 h-8 rounded-lg bg-[#F6F4EE] text-[#252A28] inline-flex items-center justify-center cursor-pointer"
            aria-label="إغلاق القائمة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {ADMIN_NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setAdminScreen(item.id);
                setMobileNavOpen(false);
              }}
              className={`px-3 py-2.5 rounded-xl text-xs font-bold text-right cursor-pointer transition-colors ${
                adminScreen === item.id
                  ? 'bg-[#153D35] text-white'
                  : 'bg-[#F6F4EE] text-[#252A28] hover:bg-[#E6EFEA]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </SmoothMenuOverlay>

      {/* Main Content */}
      <main className="flex-1 p-4 lg:p-6 max-w-[1200px] w-full mx-auto space-y-4">
        {isOffline && <OfflineBanner />}
        <PageTransition screenKey={adminScreen}>{renderMainScreen()}</PageTransition>
      </main>

      {/* Explicit Confirmation Modal before Suspend / Archive */}
      <ModalDialog
        open={Boolean(storeActionModal)}
        title={
          storeActionModal?.nextStatus === 'suspended'
            ? `تأكيد إيقاف متجر: ${storeActionModal?.store.name}`
            : `تأكيد أرشفة متجر: ${storeActionModal?.store.name}`
        }
        onClose={() => setStoreActionModal(null)}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setStoreActionModal(null)}>
              تراجع
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (storeActionModal) {
                  updateStoreStatus(
                    storeActionModal.store.id,
                    storeActionModal.nextStatus,
                    storeActionReason.trim() ||
                      (storeActionModal.nextStatus === 'suspended'
                        ? 'إيقاف مؤقت من لوحة الإدارة'
                        : 'أرشفة المتجر')
                  );
                }
                setStoreActionModal(null);
              }}
            >
              {storeActionModal?.nextStatus === 'suspended' ? 'تأكيد الإيقاف' : 'تأكيد الأرشفة'}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="bg-[#B54747]/10 border border-[#B54747]/25 rounded-xl p-3 text-[#B54747] font-semibold">
            {storeActionModal?.nextStatus === 'suspended'
              ? 'تنبيه: سيؤدي إيقاف المتجر إلى إخفاء جميع منتجاته فوراً عن المشترين ومنع استقبال طلبات جديدة حتى إعادة تفعيله.'
              : 'تنبيه: ستؤدي الأرشفة إلى إخراج المتجر من الواجهة العامة مع الإبقاء على سجل الطلبات والتقارير.'}
          </div>
          <TextInput
            label="سبب الإجراء (يُسجّل في Audit Log)"
            value={storeActionReason}
            onChange={(e) => setStoreActionReason(e.target.value)}
            placeholder="مثال: مخالفة شروط التسعير أو عدم استجابة المتجر"
          />
        </div>
      </ModalDialog>
    </div>
  );
}
