import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Copy,
  Gift,
  Share2,
  CreditCard,
  Flag,
  Download,
  Eye,
  FileText,
  Home,
  LayoutDashboard,
  Megaphone,
  Package,
  Plus,
  MoreHorizontal,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Ticket,
  Star,
} from 'lucide-react';
import { GAZA_REGIONS } from '../../data/seedData';
import { uploadMediaImage } from '../../services/cloudflareMedia';
import { ImageCropper } from '../ui/ImageCropper';
import { useMarketplace } from '../../store/MarketplaceContext';
import {
  fetchAdCampaignsForManagementFromSupabase,
  fetchAdCreditFromSupabase,
  fetchAdEventCountsFromSupabase,
  fetchStoreAdBalanceFromSupabase,
  requestAdWithBalanceInSupabase,
  fetchStoreSalesAnalytics,
  requestAdCampaignInSupabase,
  updateAdCampaignInSupabase,
  type AdCampaignRow,
  type AdCreditRow,
  type AdKind,
  type AdPeriod,
  type StoreSalesAnalytics,
} from '../../services/supabaseRepository';
import type { Coupon, GazaRegion, OrderStatus, PlanTier, Product, ProductVariant } from '../../types/marketplace';
import { buildStoreAnalyticsSeries } from '../../utils/analytics';
import {
  displayStock,
  formatMaxProducts,
  getNextOrderStatuses,
  isLowStock,
  isUnlimitedProducts,
  ORDER_STATUS_META,
  PLAN_LIMITS,
  whatsappDigits,
  yearlyPrice,
  yearlySaving,
  localDateString,
  validateStoreUsername,
  formatRating,
} from '../../utils/marketplace';
import {
  Button,
  EmptyState,
  ImageWithFallback,
  ModalDialog,
  OfflineBanner,
  SearchInputBar,
  SelectInput,
  StatCard,
  StatusBadge,
  TextInput,
  VerifiedBadge,
} from '../ui/DesignSystemKit';
import { HeroReveal, PageTransition, TextMaskReveal } from '../ui/MotionPrimitives';
import { MerchantAnalyticsCharts } from './MerchantAnalyticsCharts';
import { MerchantStartCards } from './MerchantStartCards';
import { previewSubscriptionPayment, type SubscriptionPreview } from '../../services/paymentService';
import { confirmEmailOtp, requestEmailOtp, checkUsernameAvailable, getSupabaseClient, getSupabaseProfile, hasActiveStaffRow, isRecoveryPending, requestPasswordReset, setOwnPassword, signInSupabaseEmail, signUpSupabaseEmail } from '../../lib/supabaseClient';
import { LearnMoreLink } from '../help/HelpPage';
import { AD_KIND_LABELS, AD_PERIOD_LABELS, AD_PERIODS, adDaysOf, adPriceOf } from '../../utils/adPricing';
import { ProblemReportForm } from '../reports/ProblemReportForm';
import {
  fetchPlanChangeQuote,
  getPlatformPaymentStatus,
  type PlanChangeQuote,
} from '../../services/paymentService';

const MOBILE_MAIN_TABS = [
  { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
  { id: 'products', label: 'المنتجات', icon: Package },
  { id: 'orders', label: 'الطلبات', icon: ClipboardList },
  { id: 'analytics', label: 'الإحصائيات', icon: BarChart3 },
] as const;

// Reachable from the "المزيد" menu so every desktop section also exists on mobile.
const MOBILE_MORE_TABS = [
  { id: 'reviews', label: 'المراجعات', icon: Star },
  { id: 'ads', label: 'الإعلانات', icon: Megaphone },
  { id: 'coupons', label: 'الكوبونات', icon: Ticket },
  { id: 'subscriptions', label: 'الباقات والاشتراك', icon: CreditCard },
  { id: 'staff', label: 'فريق العمل', icon: Users },
  { id: 'support', label: 'الإبلاغ عن مشكلة', icon: Flag },
  { id: 'settings', label: 'إعدادات المتجر', icon: Settings },
] as const;

function ReviewReplyForm({ initial, onSave }: { initial: string; onSave: (text: string) => void }) {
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

const AD_STATUS_LABELS: Record<string, string> = {
  pending: 'بانتظار الدفع والتأكيد',
  active: 'نشط',
  paused: 'متوقف مؤقتاً',
  rejected: 'مرفوض',
  ended: 'منتهي',
};

function MerchantAdsPanel({ storeId, products }: { storeId: string; products: Product[] }) {
  const { showToast, platformSettings } = useMarketplace();
  const [campaigns, setCampaigns] = useState<AdCampaignRow[] | null>(null);
  const [counts, setCounts] = useState<Record<string, { impressions: number; clicks: number }>>({});
  const [kind, setKind] = useState<AdKind>('product');
  const [period, setPeriod] = useState<AdPeriod>('week');
  const [productId, setProductId] = useState('');
  const [busy, setBusy] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [ledger, setLedger] = useState<AdCreditRow[] | null>(null);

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
  }, [campaigns]);

  const price = adPriceOf(platformSettings, kind, period);
  const activeProducts = products.filter((p) => !p.archived);
  const needsProduct = kind === 'product';

  const openWhatsapp = (msg: string) => {
    const phone = (platformSettings?.supportWhatsapp || '').replace(/\D/g, '');
    if (phone) window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
    else showToast('رقم واتساب الإدارة غير مضبوط', 'danger');
  };

  return (
    <div className="p-4 pb-24 space-y-4 max-w-3xl mx-auto w-full">
      <h1 className="text-base font-extrabold text-[#252A28]">الإعلانات</h1>
      <p className="text-xs text-[#252A28] leading-6">
        الإعلان يعرض منتجك أو متجرك في أماكن بارزة في الصفحة الرئيسية. تدفع عبر واتساب للإدارة ويبدأ الإعلان بعد التأكيد.{' '}
        <LearnMoreLink topic="ads" />
      </p>

      <section className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2">
        <h2 className="text-xs font-extrabold text-[#153D35]">رصيد الإعلانات</h2>
        <p className="text-2xl font-extrabold text-[#252A28] tabular-nums">{balance ?? 0} ₪</p>
        <p className="text-[11px] text-[#252A28] leading-5">
          اشحن رصيدك مرة عبر واتساب، وكل إعلان تطلبه يُدفع منه ويبدأ فوراً. <LearnMoreLink topic="ads" />
        </p>
        <Button variant="outline" size="sm" onClick={() => openWhatsapp('مرحباً، أريد شحن رصيد الإعلانات لمتجري. المبلغ: ')}>
          اشحن الرصيد عبر واتساب
        </Button>
        {(ledger ?? []).slice(0, 6).map((r) => (
          <div key={r.id} className="flex items-center justify-between text-[11px] text-[#78827D] border-t border-[#E4E7E2] pt-1.5">
            <span>{r.note || (r.kind === 'ad_spend' ? 'دفع إعلان' : r.kind === 'manual_credit' ? 'شحن رصيد' : 'تعديل')}</span>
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
                    if (res.ok) return finish('تم دفع الإعلان من رصيدك وبدأ الآن', true);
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
          campaigns.map((c) => {
            const cc = counts[c.id];
            const productName = c.productId ? products.find((p) => p.id === c.productId)?.name : null;
            const expired = c.status === 'active' && c.endsAt && new Date(c.endsAt).getTime() < Date.now();
            const statusKey = expired ? 'ended' : c.status;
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
                {cc && (
                  <p className="text-[11px] text-[#78827D] tabular-nums">ظهور: {cc.impressions} · نقرات: {cc.clicks}</p>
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
          })
        )}
      </section>
    </div>
  );
}

export function MerchantApp() {
  const {
    merchantScreen,
    setMerchantScreen,
    isOffline,
    integrationsStatus,
    stores,
    categories,
    products,
    orders,
    applications,
    plans,
    staff,
    staffActivity,
    payments,
    submitStoreApplication,
    addProduct,
    updateProduct,
    duplicateProduct,
    deleteProduct,
    updateOrderStatus,
    updateOrderInternalNote,
    requestPlanUpgrade,
    schedulePlanChange,
    platformSettings,
    inviteStaff,
    toggleStaffActive,
    updateStaffPermissions,
    removeStaff,
    updateStoreSettings,
    toggleStoreFeatured,
    coupons,
    saveStoreCoupon,
    deleteStoreCoupon,
    replyToReview,
    showToast,
    signOut,
    authProfile,
  } = useMarketplace();

  // Bind the portal strictly to the merchant's own store (Supabase owner_id).
  // No store switcher: a merchant only ever sees their own store. Other
  // stores' sensitive data is also blocked server-side by RLS, so nothing
  // leaks even if this UI is bypassed.
  // A staff login is bound the same way, through its own active staff_members
  // row (RLS only returns that row to its owner), and gets only the sections
  // its permissions allow. The database enforces the same limits.
  const ownStore = authProfile ? stores.find((s) => s.ownerId && s.ownerId === authProfile.id) : undefined;
  const myStaffRecord =
    !ownStore && authProfile
      ? staff.find((m) => m.userId === authProfile.id && m.active)
      : undefined;
  const currentStore = ownStore || (myStaffRecord ? stores.find((s) => s.id === myStaffRecord.storeId) : undefined);
  const isStaffLogin = !ownStore && Boolean(myStaffRecord);
  const can = {
    products: !isStaffLogin || Boolean(myStaffRecord?.permissions.manageProducts),
    orders: !isStaffLogin || Boolean(myStaffRecord?.permissions.manageOrders),
    analytics: !isStaffLogin || Boolean(myStaffRecord?.permissions.viewAnalytics),
    ownerOnly: !isStaffLogin,
  };
  const canOpenScreen = (id: string) => {
    if (id === 'products' || id === 'coupons' || id === 'ads') return can.products;
    if (id === 'orders') return can.orders;
    if (id === 'analytics') return can.analytics;
    if (id === 'subscriptions' || id === 'staff' || id === 'settings') return can.ownerOnly;
    return true;
  };

  // Invited staff arrive signed in with no password: ask them to set one.
  const [needsPassword, setNeedsPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client || !authProfile) {
      setNeedsPassword(false);
      return;
    }
    let active = true;
    void client.auth.getUser().then(({ data }) => {
      if (active) setNeedsPassword(data.user?.user_metadata?.needs_password === true || isRecoveryPending());
    });
    return () => {
      active = false;
    };
  }, [authProfile?.id]);
  const [confirmRemoveStaff, setConfirmRemoveStaff] = useState<string | null>(null);
  const storeProducts = useMemo(
    () => products.filter((p) => p.storeId === currentStore?.id),
    [products, currentStore?.id]
  );
  const storeOrders = useMemo(
    () => orders.filter((o) => o.storeId === currentStore?.id),
    [orders, currentStore?.id]
  );

  // Plan limits: admin-editable values (max products, featured hours) come from
  // the plans table; PLAN_LIMITS is only a fallback for fields not in the DB.
  const planLimits = useMemo(() => {
    const base = PLAN_LIMITS[currentStore?.plan ?? 'free'];
    const dbPlan = plans.find((p) => p.id === currentStore?.plan);
    return {
      ...base,
      maxProducts: dbPlan?.maxProducts ?? base.maxProducts,
      featuredHoursMonthly: dbPlan?.featuredHoursMonthly ?? base.featuredHoursMonthly,
    };
  }, [plans, currentStore?.plan]);

  // Auth / Onboarding states
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register' | 'forgot'>('register');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');

  // Onboarding form
  const [appStoreName, setAppStoreName] = useState('');
  const [appOwnerName, setAppOwnerName] = useState('');
  const [appUsername, setAppUsername] = useState('');
  const [appEmail, setAppEmail] = useState('');
  // Email verification (code) before the rest of the application
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpVerifiedEmail, setOtpVerifiedEmail] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpError, setOtpError] = useState('');
  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setTimeout(() => setOtpCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [otpCooldown]);
  const [appPhone, setAppPhone] = useState('');
  const [appRegion, setAppRegion] = useState<GazaRegion>('مدينة غزة');
  const [appDescription, setAppDescription] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [appPasswordConfirm, setAppPasswordConfirm] = useState('');
  const [appRegisterLoading, setAppRegisterLoading] = useState(false);
  const [appLogoUploaded, setAppLogoUploaded] = useState(true);
  const [appCoverUploaded, setAppCoverUploaded] = useState(true);
  const [appLogoPreview, setAppLogoPreview] = useState<string>('');
  const [appCoverPreview, setAppCoverPreview] = useState<string>('');
  const [appError, setAppError] = useState<string | null>(null);
  const [latestSubmittedAppId, setLatestSubmittedAppId] = useState<string>('');
  const [uploadingImage, setUploadingImage] = useState(false);

  type UploadFolder = 'products' | 'stores' | 'proofs';
  const doImageUpload = async (
    file: File,
    folder: UploadFolder,
    onLoaded: (url: string, fileName: string) => void
  ) => {
    setUploadingImage(true);
    const result = await uploadMediaImage(file, folder);
    setUploadingImage(false);
    if (!result.ok || !result.url) {
      showToast(result.error || 'تعذر رفع الصورة.', 'danger');
      return;
    }
    onLoaded(result.url, file.name);
    showToast(
      result.source === 'cloudflare-r2'
        ? 'تم رفع الصورة إلى Cloudflare R2 بنجاح'
        : 'تم تجهيز الصورة للمعاينة (اربط Cloudflare R2 للنشر السحابي)',
      'success'
    );
  };

  // Images pass through a crop step first (aspect = how customers will see it).
  const [cropRequest, setCropRequest] = useState<{
    file: File;
    aspect: number;
    title: string;
    folder: UploadFolder;
    onLoaded: (url: string, fileName: string) => void;
  } | null>(null);

  const handleImageFileSelect = async (
    file: File | undefined,
    folder: UploadFolder,
    onLoaded: (url: string, fileName: string) => void,
    crop?: { aspect: number; title: string }
  ) => {
    if (!file) return;
    if (crop && file.type.startsWith('image/') && file.type !== 'image/gif') {
      setCropRequest({ file, folder, onLoaded, ...crop });
      return;
    }
    await doImageUpload(file, folder, onLoaded);
  };

  // Product management states
  const [prodQuery, setProdQuery] = useState('');
  const [prodFilter, setProdFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodForm, setProdForm] = useState({
    name: '',
    categoryId: categories[0]?.id || 'cat-food',
    price: '',
    compareAtPrice: '',
    stock: '10',
    sizes: 'قياسي, كبير',
    colors: 'أخضر, عاجي',
    description: '',
    images: [] as string[],
    imageUrl: '',
    variants: [] as ProductVariant[],
    colorImages: {} as Record<string, string[]>,
    lowStockThreshold: '',
    salePrice: '',
    saleStartsAt: '',
    saleEndsAt: '',
  });
  const emptyProdForm = {
    name: '',
    categoryId: categories[0]?.id || 'cat-food',
    price: '',
    compareAtPrice: '',
    stock: '10',
    sizes: 'قياسي, كبير',
    colors: 'أخضر, عاجي',
    description: '',
    images: [] as string[],
    imageUrl: '',
    variants: [] as ProductVariant[],
    colorImages: {} as Record<string, string[]>,
    lowStockThreshold: '',
    salePrice: '',
    saleStartsAt: '',
    saleEndsAt: '',
  };
  // Bulk tools (Phase 2)
  const [bulkAddOpen, setBulkAddOpen] = useState(false);
  const [bulkRows, setBulkRows] = useState([{ name: '', price: '', stock: '10', categoryId: '' }]);
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [bulkEditMode, setBulkEditMode] = useState(false);
  const [bulkEdits, setBulkEdits] = useState<Record<string, { price: string; stock: string }>>({});
  const [confirmDeleteProd, setConfirmDeleteProd] = useState<Product | null>(null);

  // Orders management states
  const [orderTab, setOrderTab] = useState<'all' | OrderStatus>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(storeOrders[0]?.id || '');
  const [internalNoteDraft, setInternalNoteDraft] = useState('');

  // Analytics period compare
  const [comparePeriod, setComparePeriod] = useState<'week' | 'month'>('week');
  // Sales reports (Phase 4): completed orders only, straight from the database.
  const [reportRange, setReportRange] = useState<'today' | 'week' | 'month'>('week');
  const [salesCur, setSalesCur] = useState<StoreSalesAnalytics | null>(null);
  const [salesPrev, setSalesPrev] = useState<StoreSalesAnalytics | null>(null);
  const [salesLoading, setSalesLoading] = useState(false);
  useEffect(() => {
    const storeId = currentStore?.id;
    if (!storeId) return;
    const days = reportRange === 'today' ? 1 : reportRange === 'week' ? 7 : 30;
    const toD = new Date();
    const fromD = new Date();
    fromD.setDate(fromD.getDate() - (days - 1));
    const prevToD = new Date(fromD);
    prevToD.setDate(prevToD.getDate() - 1);
    const prevFromD = new Date(prevToD);
    prevFromD.setDate(prevFromD.getDate() - (days - 1));
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    let active = true;
    setSalesLoading(true);
    void Promise.all([
      fetchStoreSalesAnalytics(storeId, fmt(fromD), fmt(toD)),
      fetchStoreSalesAnalytics(storeId, fmt(prevFromD), fmt(prevToD)),
    ]).then(([cur, prev]) => {
      if (!active) return;
      setSalesCur(cur);
      setSalesPrev(prev);
      setSalesLoading(false);
    });
    return () => {
      active = false;
    };
  }, [currentStore?.id, reportRange]);

  // Staff modal
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    role: 'منسق طلبات',
    manageProducts: false,
    manageOrders: true,
    viewAnalytics: true,
  });
  const [staffInviteLoading, setStaffInviteLoading] = useState(false);

  // Settings form
  const [settingsName, setSettingsName] = useState(currentStore?.name || '');
  const [settingsUsername, setSettingsUsername] = useState(currentStore?.username || '');
  const [settingsPhone, setSettingsPhone] = useState(currentStore?.phone || '');
  const [settingsHours, setSettingsHours] = useState(currentStore?.workingHours || '');
  const [settingsPolicies, setSettingsPolicies] = useState(currentStore?.policies || '');
  const [settingsDeliveryGaza, setSettingsDeliveryGaza] = useState(
    String(currentStore?.deliveryFees?.['مدينة غزة'] ?? 10)
  );
  const [settingsNotif, setSettingsNotif] = useState(currentStore?.orderNotificationsEnabled ?? true);
  const [settingsMinOrder, setSettingsMinOrder] = useState(
    currentStore?.minOrderAmount != null ? String(currentStore.minOrderAmount) : ''
  );
  const [settingsFreeAbove, setSettingsFreeAbove] = useState(
    currentStore?.freeDeliveryAbove != null ? String(currentStore.freeDeliveryAbove) : ''
  );
  // The store loads after the first render, so the form must be refilled when it arrives.
  useEffect(() => {
    if (!currentStore) return;
    setSettingsName(currentStore.name);
    setSettingsUsername(currentStore.username);
    setSettingsPhone(currentStore.phone);
    setSettingsHours(currentStore.workingHours || '');
    setSettingsPolicies(currentStore.policies || '');
    setSettingsDeliveryGaza(String(currentStore.deliveryFees?.['مدينة غزة'] ?? 10));
    setSettingsNotif(currentStore.orderNotificationsEnabled ?? true);
    setSettingsMinOrder(currentStore.minOrderAmount != null ? String(currentStore.minOrderAmount) : '');
    setSettingsFreeAbove(currentStore.freeDeliveryAbove != null ? String(currentStore.freeDeliveryAbove) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStore?.id]);

  // Coupons (Phase 3): store-funded discount codes managed by the merchant.
  const emptyCouponForm = {
    code: '',
    discountType: 'percent' as 'percent' | 'fixed',
    discountPercent: '',
    discountValue: '',
    scope: 'store' as 'store' | 'product' | 'category',
    targetId: '',
    minOrderAmount: '',
    maxUsage: '',
    maxPerUser: '',
    startsAt: '',
    expiresAt: '',
  };
  const [couponForm, setCouponForm] = useState(emptyCouponForm);
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [couponSaving, setCouponSaving] = useState(false);

  const usernameValidation = useMemo(
    () => validateStoreUsername(appUsername, stores),
    [appUsername, stores]
  );

  // Live availability check against Supabase (stores + pending applications)
  const [usernameRemoteStatus, setUsernameRemoteStatus] = useState<
    'idle' | 'checking' | 'taken' | 'available'
  >('idle');

  useEffect(() => {
    if (!usernameValidation.valid) {
      setUsernameRemoteStatus('idle');
      return;
    }
    setUsernameRemoteStatus('checking');
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await checkUsernameAvailable(usernameValidation.normalized);
      if (cancelled) return;
      setUsernameRemoteStatus(result === false ? 'taken' : result === true ? 'available' : 'idle');
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [appUsername, usernameValidation.valid, usernameValidation.normalized]);

  // Plan payment panel state (WhatsApp manual flow)
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'yearly'>('monthly');
  const [payingPlanId, setPayingPlanId] = useState<PlanTier | null>(null);
  const [payRequestLoading, setPayRequestLoading] = useState(false);
  const [payRequest, setPayRequest] = useState<{
    paymentId: string;
    amount: number;
    planName: string;
    kind: 'new' | 'renewal' | 'upgrade';
    period: 'monthly' | 'yearly';
  } | null>(null);
  // Server-computed cost of moving to each plan (upgrade = prorated difference).
  const [planQuotes, setPlanQuotes] = useState<Record<string, PlanChangeQuote>>({});
  useEffect(() => {
    let cancelled = false;
    if (!currentStore) return;
    const storeId = currentStore.id;
    void Promise.all(
      (['pro', 'business', 'ultra'] as const).map(async (id) => [id, await fetchPlanChangeQuote(storeId, id, billingPeriod)] as const)
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, PlanChangeQuote> = {};
      for (const [id, q] of entries) if (q) next[id] = q;
      setPlanQuotes(next);
    });
    return () => {
      cancelled = true;
    };
  }, [currentStore?.id, currentStore?.plan, currentStore?.planEndDate, currentStore?.nextPlan, billingPeriod, platformSettings.yearlyDiscountPercent]);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [storeReferral, setStoreReferral] = useState<{
    code: string;
    kind: 'founding_store' | 'referral' | 'admin';
    reward_percent: number;
    reward_available: boolean;
    invited_total: number;
    rewards_total: number;
  } | null>(null);
  const storeInviteCode = storeReferral?.code ?? null;

  // Every approved store has an invite code (the first 10 stores get a
  // single-use founding code) and earns a discount when an invited store pays.
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client || !currentStore?.id) return;
    let cancelled = false;
    client
      .rpc('get_store_referral_info', { p_store_id: currentStore.id })
      .then(({ data, error }) => {
        const info = data as typeof storeReferral;
        if (!cancelled && !error && info && typeof info.code === 'string' && info.code) setStoreReferral(info);
      });
    return () => {
      cancelled = true;
    };
  }, [currentStore?.id, currentStore?.plan, currentStore?.planEndDate]);

  // Live price for the open payment panel: the one discount that applies
  // (typed code, remaining invite months or referral reward), from the server.
  const [payPreview, setPayPreview] = useState<SubscriptionPreview | null>(null);
  useEffect(() => {
    if (!payingPlanId || payingPlanId === 'free' || !currentStore?.id) {
      setPayPreview(null);
      return;
    }
    let cancelled = false;
    const storeId = currentStore.id;
    const planId = payingPlanId;
    const timer = window.setTimeout(() => {
      void previewSubscriptionPayment(storeId, planId, billingPeriod, inviteCodeInput).then((res) => {
        if (!cancelled) setPayPreview(res);
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [payingPlanId, billingPeriod, inviteCodeInput, currentStore?.id, currentStore?.plan, currentStore?.planEndDate]);

  // 1. AUTH & ONBOARDING
  const renderAuth = () => {
    const handleRegisterSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const em = appEmail.trim().toLowerCase();
      if (otpVerifiedEmail !== em) return;
      if (!appStoreName.trim() || !appOwnerName.trim() || !appEmail.trim() || !appPhone.trim()) {
        setAppError('يرجى تعبئة اسم المتجر واسم المالك والبريد ورقم التواصل.');
        return;
      }
      if (!usernameValidation.valid) {
        setAppError(usernameValidation.error || 'اسم المستخدم غير صالح.');
        return;
      }
      if (usernameRemoteStatus === 'checking') {
        setAppError('جارٍ التحقق من توفر اسم المستخدم، انتظر لحظة.');
        return;
      }
      const remoteAvailability = await checkUsernameAvailable(usernameValidation.normalized);
      if (remoteAvailability === false) {
        setUsernameRemoteStatus('taken');
        setAppError('اسم المستخدم مستخدم بالفعل، جرّب اسماً آخر.');
        return;
      }
      if (appPassword.length < 6) {
        setAppError('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
        return;
      }
      if (appPassword !== appPasswordConfirm) {
        setAppError('كلمتا المرور غير متطابقتين.');
        return;
      }
      // Guard: a live session under a DIFFERENT email must not silently own
      // this application (audit fix, Dec 2026: an application submitted while
      // signed in as the platform owner became impossible to log into).
      if (
        authProfile?.email &&
        authProfile.email.trim().toLowerCase() !== appEmail.trim().toLowerCase()
      ) {
        setAppError(
          `أنت مسجل دخول بالبريد ${authProfile.email}. سجّل خروج أولاً، أو استخدم نفس البريد في الطلب حتى يرتبط المتجر بالحساب الصحيح.`
        );
        return;
      }
      setAppError(null);
      setAppRegisterLoading(true);
      // Reuse the live session when the visitor is already signed in with the
      // same email; otherwise create the merchant account first so the
      // password works immediately, then attach the application to it.
      let applicantUserId: string | null = authProfile?.id ?? null;
      if (!applicantUserId) {
        const signUp = await signUpSupabaseEmail({
          email: appEmail.trim(),
          password: appPassword,
          fullName: appOwnerName.trim(),
          role: 'merchant',
          region: appRegion,
          phone: appPhone.trim(),
        });
        if (!signUp.user) {
          setAppRegisterLoading(false);
          setAppError(signUp.error || 'تعذر إنشاء الحساب. تحقق من البريد أو جرّب لاحقاً.');
          return;
        }
        applicantUserId = signUp.user.id;
      }
      setAppRegisterLoading(false);
      const created = submitStoreApplication({
        storeName: appStoreName.trim(),
        username: usernameValidation.normalized,
        ownerName: appOwnerName.trim(),
        email: appEmail.trim(),
        phone: appPhone.trim(),
        whatsapp: appPhone.trim().startsWith('970') ? appPhone.trim() : `970${appPhone.trim().replace(/^0/, '')}`,
        region: appRegion,
        description: appDescription.trim() || 'متجر محلي مسجل عبر تطبيق التاجر.',
        proofDocumentName: 'بدون مستند مرفق',
        proofDocumentUrl: undefined,
        logoUrl: appLogoPreview || undefined,
        coverUrl: appCoverPreview || undefined,
        proofSummary: 'لا يُطلب مستند إثبات من التاجر.',
      }, applicantUserId);
      setLatestSubmittedAppId(created.id);
      // The merchant goes straight to their dashboard (pending store); until the
      // store row loads, the review-status screen is shown as a fallback.
      setMerchantScreen('dashboard');
    };

    const normalizedAppEmail = appEmail.trim().toLowerCase();
    const emailVerified =
      Boolean(normalizedAppEmail) &&
      otpVerifiedEmail === normalizedAppEmail;
    const otpErrorText = (code?: string, left?: number) =>
      code === 'cooldown' ? 'انتظر قليلاً قبل إعادة الإرسال.'
      : code === 'rate_limited' ? 'محاولات كثيرة. جرّب بعد ساعة.'
      : code === 'bad_email' ? 'اكتب بريداً صحيحاً.'
      : code === 'invalid' ? `الرمز غير صحيح${left !== undefined ? ` (متبقي ${left} محاولات)` : ''}.`
      : code === 'locked' ? 'تجاوزت المحاولات. اطلب رمزاً جديداً.'
      : code === 'expired' ? 'انتهى الرمز. اطلب رمزاً جديداً.'
      : 'تعذر الإرسال. حاول مرة أخرى.';
    const sendOtp = async () => {
      setOtpError('');
      setOtpBusy(true);
      const res = await requestEmailOtp(appEmail);
      setOtpBusy(false);
      if (!res.ok) {
        setOtpError(otpErrorText(res.error));
        if (res.error === 'cooldown') setOtpCooldown(60);
        return;
      }
      setOtpSent(true);
      setOtpCode('');
      setOtpCooldown(res.retryAfter || 60);
    };
    const checkOtp = async () => {
      setOtpError('');
      setOtpBusy(true);
      const res = await confirmEmailOtp(appEmail, otpCode);
      setOtpBusy(false);
      if (!res.ok) {
        setOtpError(otpErrorText(res.error, res.attemptsLeft));
        return;
      }
      setOtpVerifiedEmail(normalizedAppEmail);
    };

    return (
      <div className="p-4 space-y-4 pb-24">
        <HeroReveal className="bg-[#153D35] text-white rounded-2xl p-4 space-y-1">
          <h1 className="text-base font-extrabold">
            <TextMaskReveal trigger="mount" delay={0.08}>
              بوابة التاجر — سوقنا
            </TextMaskReveal>
          </h1>
          <p className="text-xs text-white/80">
            سجّل متجرك وأدر منتجاتك وطلباتك بسهولة من الهاتف. لا حاجة لأي مستندات.
          </p>
        </HeroReveal>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-xs">
          {[
            { id: 'register', label: 'تقديم متجر' },
            { id: 'login', label: 'دخول التاجر' },
            { id: 'forgot', label: 'استعادة' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAuthTab(t.id as typeof authTab)}
              className={`py-2 rounded-lg font-bold cursor-pointer ${
                authTab === t.id ? 'bg-white text-[#153D35]' : 'text-[#78827D]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {authTab === 'login' && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <TextInput
              label="البريد الإلكتروني"
              value={loginEmail}
              onChange={(e) => setLoginEmail(e.target.value)}
            />
            <TextInput
              label="كلمة المرور"
              type="password"
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
            />
            <Button
              variant="primary"
              className="w-full"
              onClick={async () => {
                setLoginError(null);
                setLoginLoading(true);
                const result = await signInSupabaseEmail(loginEmail.trim(), loginPassword);
                const profile = result.user ? await getSupabaseProfile(result.user.id) : null;
                setLoginLoading(false);
                if (!result.user || !profile || profile.status !== 'active' || !['merchant', 'store_owner', 'store_manager', 'store_staff'].includes(profile.role) && !(await hasActiveStaffRow(result.user.id))) {
                  setLoginError(result.error || 'هذا الحساب لا يملك صلاحية دخول بوابة التاجر.');
                  return;
                }
                showToast('تم تسجيل الدخول إلى لوحة التاجر', 'success');
                setMerchantScreen('dashboard');
              }}
            >
              {loginLoading ? 'جارٍ التحقق...' : 'تسجيل الدخول'}
            </Button>
            {loginError && <div className="text-xs font-semibold text-[#B54747]">{loginError}</div>}
          </div>
        )}

        {authTab === 'forgot' && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <TextInput
              label="البريد الإلكتروني المسجل"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder="merchant@example.com"
            />
            {forgotSent && (
              <div className="bg-[#E6EFEA] text-[#153D35] rounded-xl p-3 text-xs font-semibold">
                إن كان هذا البريد مسجلاً لدينا فسيصلك رابط استعادة كلمة المرور خلال دقائق. تحقق أيضاً من البريد المزعج.
              </div>
            )}
            <Button
              variant="primary"
              className="w-full"
              disabled={forgotLoading || !forgotEmail.trim()}
              onClick={async () => {
                setForgotLoading(true);
                setForgotError('');
                const res = await requestPasswordReset(forgotEmail);
                setForgotLoading(false);
                if (res.ok) setForgotSent(true);
                else setForgotError(res.error || 'تعذر إرسال الرابط.');
              }}
            >
              {forgotLoading ? 'جارٍ الإرسال...' : 'إرسال رابط الاستعادة'}
            </Button>
            {forgotError && <div className="text-xs font-semibold text-[#B54747]">{forgotError}</div>}
          </div>
        )}

        {authTab === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-[#153D35]">بيانات المتجر والمالك</h2>
            {appError && (
              <div className="bg-[#B54747]/10 border border-[#B54747]/30 rounded-xl p-3 text-xs font-semibold text-[#B54747]">
                {appError}
              </div>
            )}
            <div className="space-y-2 bg-[#F6F4EE] rounded-xl p-3">
              <TextInput
                label="البريد الإلكتروني"
                type="email"
                dir="ltr"
                value={appEmail}
                onChange={(e) => {
                  setAppEmail(e.target.value);
                  setOtpSent(false);
                  setOtpCode('');
                  setOtpError('');
                }}
                placeholder="name@store.ps"
                disabled={emailVerified}
              />
              {emailVerified ? (
                <div className="text-xs font-bold text-[#2F7D58] flex items-center justify-between">
                  <span>✓ تم التحقق من البريد</span>
                  <button type="button" className="text-[#78827D] underline cursor-pointer" onClick={() => { setOtpVerifiedEmail(''); setOtpSent(false); }}>
                    تغيير
                  </button>
                </div>
              ) : (
                <>
                  {otpSent && (
                    <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                      <TextInput
                        label="رمز التحقق"
                        dir="ltr"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="______"
                      />
                      <Button type="button" variant="primary" onClick={checkOtp} disabled={otpBusy || otpCode.length !== 6}>
                        تحقق
                      </Button>
                    </div>
                  )}
                  {otpError && <div className="text-xs font-semibold text-[#B54747]">{otpError}</div>}
                  <Button
                    type="button"
                    variant={otpSent ? 'secondary' : 'primary'}
                    className="w-full"
                    onClick={sendOtp}
                    disabled={otpBusy || otpCooldown > 0 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(appEmail.trim())}
                  >
                    {otpCooldown > 0 ? `إعادة الإرسال بعد ${otpCooldown} ث` : otpSent ? 'إعادة إرسال الرمز' : 'إرسال الرمز'}
                  </Button>
                </>
              )}
            </div>
            {emailVerified && (<>
            <TextInput
              label="اسم المتجر"
              value={appStoreName}
              onChange={(e) => setAppStoreName(e.target.value)}
              placeholder="مثال: مخابز النخيل"
            />
            <TextInput
              label="اسم صاحب المتجر"
              value={appOwnerName}
              onChange={(e) => setAppOwnerName(e.target.value)}
              placeholder="الاسم الكامل"
            />
            <div className="space-y-1.5">
              <TextInput
                label="اسم المستخدم الفريد للمتجر (Username)"
                dir="ltr"
                value={appUsername}
                onChange={(e) => setAppUsername(e.target.value)}
                placeholder="gaza_crafts.01"
                error={
                  appUsername
                    ? !usernameValidation.valid
                      ? usernameValidation.error
                      : usernameRemoteStatus === 'taken'
                        ? 'اسم المستخدم مستخدم بالفعل، جرّب اسماً آخر.'
                        : undefined
                    : undefined
                }
              />
              <div className="text-[11px] text-[#78827D] space-y-0.5 bg-[#F6F4EE] p-2.5 rounded-xl">
                <div>قواعد اسم المستخدم:</div>
                <div>· يبدأ بحرف إنجليزي، 3 أحرف على الأقل</div>
                <div>· يسمح بالإنجليزية والأرقام والنقطة (.) والشرطة السفلية (_)</div>
                <div>· لا يتكرر بين المتاجر (غير حساس لحالة الأحرف)</div>
                {appUsername && usernameValidation.valid && usernameRemoteStatus === 'checking' && (
                  <div className="text-[#78827D] font-bold pt-1">
                    جارٍ التحقق من توفر الاسم...
                  </div>
                )}
                {appUsername && usernameValidation.valid && usernameRemoteStatus === 'available' && (
                  <div className="text-[#2F7D58] font-bold pt-1">
                    الاسم متاح وصالح: @{usernameValidation.normalized}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <TextInput
                label="هاتف / واتساب"
                value={appPhone}
                onChange={(e) => setAppPhone(e.target.value)}
                placeholder="0599XXXXXX"
              />
            </div>

            <SelectInput
              label="المنطقة"
              value={appRegion}
              onChange={(e) => setAppRegion(e.target.value as GazaRegion)}
            >
              {GAZA_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </SelectInput>

            <TextInput
              label="وصف النشاط التجاري"
              value={appDescription}
              onChange={(e) => setAppDescription(e.target.value)}
              placeholder="نبذة مختصرة عن منتجات المتجر"
            />

            <div className="grid grid-cols-2 gap-2">
              <label
                className={`p-3 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1.5 cursor-pointer ${
                  appLogoUploaded ? 'bg-[#E6EFEA] border-[#2F7D58]/30 text-[#153D35]' : 'bg-[#F6F4EE] border-[#E4E7E2]'
                }`}
              >
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void handleImageFileSelect(
                      f,
                      'stores',
                      (dataUrl) => {
                        setAppLogoPreview(dataUrl);
                        setAppLogoUploaded(true);
                        showToast('تم تحميل شعار المتجر', 'success');
                      },
                      { aspect: 1, title: 'اضبط شعار المتجر (مربع)' }
                    );
                  }}
                />
                {appLogoPreview ? (
                  <img src={appLogoPreview} alt="معاينة الشعار" className="w-9 h-9 rounded-lg object-cover border border-[#E4E7E2]" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>{appLogoPreview ? 'تغيير الشعار' : appLogoUploaded ? 'رفع شعار من الجهاز' : 'رفع الشعار'}</span>
              </label>

              <label
                className={`p-3 rounded-xl border text-xs font-semibold flex flex-col items-center gap-1.5 cursor-pointer ${
                  appCoverUploaded ? 'bg-[#E6EFEA] border-[#2F7D58]/30 text-[#153D35]' : 'bg-[#F6F4EE] border-[#E4E7E2]'
                }`}
              >
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    void handleImageFileSelect(
                      f,
                      'stores',
                      (dataUrl) => {
                        setAppCoverPreview(dataUrl);
                        setAppCoverUploaded(true);
                        showToast('تم تحميل صورة الغلاف', 'success');
                      },
                      { aspect: 16 / 9, title: 'اضبط صورة الغلاف (عريضة)' }
                    );
                  }}
                />
                {appCoverPreview ? (
                  <img src={appCoverPreview} alt="معاينة الغلاف" className="w-14 h-9 rounded-lg object-cover border border-[#E4E7E2]" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>{appCoverPreview ? 'تغيير الغلاف' : appCoverUploaded ? 'رفع غلاف من الجهاز' : 'رفع الغلاف'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextInput
                label="كلمة المرور لحساب التاجر"
                type="password"
                value={appPassword}
                onChange={(e) => setAppPassword(e.target.value)}
                hint="6 أحرف على الأقل"
              />
              <TextInput
                label="تأكيد كلمة المرور"
                type="password"
                value={appPasswordConfirm}
                onChange={(e) => setAppPasswordConfirm(e.target.value)}
              />
            </div>

            <Button type="submit" variant="primary" className="w-full" disabled={appRegisterLoading || uploadingImage}>
              {appRegisterLoading ? 'جارٍ إنشاء الحساب وإرسال الطلب...' : 'إرسال الطلب للمراجعة الإدارية'}
            </Button>
            </>)}
          </form>
        )}
      </div>
    );
  };

  // 2. REVIEW STATUS
  const renderReviewStatus = () => {
    const selectedApp =
      applications.find((a) => a.id === latestSubmittedAppId) || applications[0];
    if (!selectedApp) {
      return (
        <div className="p-4 pb-24">
          <EmptyState title="لا يوجد طلب بعد" description="قدّم طلب إنشاء متجر أولاً." />
        </div>
      );
    }

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-extrabold text-[#252A28]">حالة مراجعة طلب المتجر</h1>
          <Button variant="outline" size="sm" onClick={() => setMerchantScreen('auth')}>
            تقديم طلب جديد
          </Button>
        </div>

        {authProfile?.email && (
          <div className="bg-[#E6EFEA] border border-[#2F7D58]/20 rounded-xl p-3 text-xs font-semibold text-[#153D35]">
            الطلب مرتبط بحساب: <span dir="ltr">{authProfile.email}</span> — سجّل دخول التاجر بنفس هذا البريد.
          </div>
        )}

        {/* Switch between existing application states */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {applications.map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => setLatestSubmittedAppId(app.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                selectedApp?.id === app.id
                  ? 'bg-[#153D35] text-white border-[#153D35]'
                  : 'bg-white text-[#252A28] border-[#E4E7E2]'
              }`}
            >
              {app.storeName}
            </button>
          ))}
        </div>

        {selectedApp && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-[#252A28]">{selectedApp.storeName}</h2>
                <div className="text-xs text-[#78827D]" dir="ltr">
                  @{selectedApp.username}
                </div>
              </div>
              <StatusBadge
                tone={
                  selectedApp.status === 'approved'
                    ? 'success'
                    : selectedApp.status === 'rejected'
                    ? 'danger'
                    : selectedApp.status === 'needs_info'
                    ? 'warning'
                    : 'info'
                }
                label={
                  selectedApp.status === 'approved'
                    ? 'الطلب مقبول'
                    : selectedApp.status === 'rejected'
                    ? 'الطلب مرفوض'
                    : selectedApp.status === 'needs_info'
                    ? 'طلب استكمال البيانات'
                    : 'قيد المراجعة'
                }
              />
            </div>

            {selectedApp.status === 'pending' && (
              <div className="bg-[#153D35]/5 border border-[#153D35]/20 rounded-xl p-3.5 text-xs text-[#252A28] space-y-1">
                <div className="font-bold text-[#153D35]">طلبك قيد المراجعة من فريق إدارة سوقنا</div>
                <p className="text-[#78827D]">
                  سنراجع بيانات متجرك (@{selectedApp.username}) ونرد عليك قريباً. متجرك غير ظاهر للزبائن حتى الموافقة.
                </p>
              </div>
            )}

            {selectedApp.status === 'approved' && (
              <div className="bg-[#E6EFEA] border border-[#2F7D58]/20 rounded-xl p-3.5 text-xs text-[#153D35] space-y-2">
                <div className="font-bold">تهانينا! تم اعتماد متجرك ويمكنك البدء بإضافة المنتجات.</div>
                <Button variant="primary" size="sm" onClick={() => setMerchantScreen('dashboard')}>
                  الدخول إلى لوحة التاجر
                </Button>
              </div>
            )}

            {selectedApp.status === 'rejected' && (
              <div className="bg-[#B54747]/10 border border-[#B54747]/30 rounded-xl p-3.5 text-xs space-y-2">
                <div className="font-bold text-[#B54747]">سبب الرفض:</div>
                <p className="text-[#252A28]">{selectedApp.rejectionReason}</p>
                <Button variant="outline" size="sm" onClick={() => setMerchantScreen('auth')}>
                  تعديل وإعادة التقديم
                </Button>
              </div>
            )}

            {selectedApp.status === 'needs_info' && (
              <div className="bg-[#D5A64A]/15 border border-[#D5A64A]/40 rounded-xl p-3.5 text-xs space-y-2">
                <div className="font-bold text-[#7a5812]">مطلوب استكمال البيانات التالية:</div>
                <p className="text-[#252A28]">{selectedApp.infoRequestNote}</p>
                <Button variant="primary" size="sm" onClick={() => setMerchantScreen('auth')}>
                  استكمال البيانات الآن
                </Button>
              </div>
            )}

            <div className="pt-2 border-t border-[#E4E7E2] text-xs space-y-1 text-[#78827D]">
              <div>المالك: {selectedApp.ownerName}</div>
              <div>المنطقة: {selectedApp.region}</div>
            </div>
          </div>
        )}
      </div>
    );
  };

  // 3. MERCHANT DASHBOARD
  const renderDashboard = () => {
    if (!currentStore) return null;
    const activeProducts = storeProducts.filter((p) => !p.archived && p.available);
    const totalSales = storeOrders
      .filter((o) => o.status !== 'rejected' && o.status !== 'cancelled')
      .reduce((s, o) => s + o.total, 0);
    const planMeta = { ...PLAN_LIMITS[currentStore.plan], maxProducts: planLimits.maxProducts };

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs text-[#78827D]">لوحة تحكم المتجر</div>
              <h1 className="text-base font-extrabold text-[#252A28] truncate">{currentStore.name}</h1>
              <div className="text-[11px] text-[#78827D]" dir="ltr">
                @{currentStore.username}
              </div>
            </div>
            <VerifiedBadge verified={currentStore.verified} />
          </div>

        </div>

        <div className="grid grid-cols-2 gap-3">
          {can.orders && <StatCard title="المبيعات المسجلة" value={`${totalSales} ₪`} subtext={`${storeOrders.length} طلبات`} />}
          <StatCard
            title="المنتجات النشطة"
            value={activeProducts.length}
            subtext={`من أصل ${storeProducts.length} منتجات`}
          />
          <StatCard title="زيارات المتجر" value={currentStore.views} subtext="إجمالي مسجل" />
          {can.orders && (
            <StatCard
              title="الطلبات الجديدة"
              value={storeOrders.filter((o) => o.status === 'new').length}
              subtext="تحتاج إجراء"
            />
          )}
        </div>

        <MerchantStartCards
          store={currentStore}
          productCount={storeProducts.length}
          orders={storeOrders}
          showToast={showToast}
          canSeeAnalytics={!isStaffLogin || Boolean(myStaffRecord?.permissions.viewAnalytics)}
        />

        {/* Plan usage & Quick Add */}
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-[#252A28]">حدود الخطة الحالية: {planMeta.label}</span>
            <span className="font-bold text-[#153D35] tabular-nums">
              {storeProducts.length} / {formatMaxProducts(planMeta.maxProducts)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#F6F4EE] overflow-hidden">
            <div
              className="h-full bg-[#153D35] rounded-full"
              style={{
                width: `${Math.min(
                  100,
                  isUnlimitedProducts(planMeta.maxProducts) ? 0 : (storeProducts.length / planMeta.maxProducts) * 100
                )}%`,
              }}
            />
          </div>
          <div className="flex gap-2">
            <Button
              variant="primary"
              size="sm"
              className="flex-1"
              onClick={() => {
                setEditingProductId(null);
                setProdForm({ ...emptyProdForm, price: '50', stock: '12' });
                setProductModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              إضافة منتج
            </Button>
            {can.ownerOnly && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setMerchantScreen('subscriptions')}
              >
                ترقية الخطة
              </Button>
            )}
          </div>
        </div>

        {/* Alerts */}
        {can.orders && storeOrders.some((o) => o.status === 'new') && (
        <div className="bg-[#E6EFEA] border border-[#2F7D58]/20 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-[#153D35]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">تنبيهات المتجر</div>
            <p className="text-[#252A28] mt-0.5">
              يوجد {storeOrders.filter((o) => o.status === 'new').length} طلب جديد بانتظار القبول أو التجهيز.
            </p>
          </div>
        </div>

        )}

        {/* Latest Orders */}
        {can.orders && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#252A28]">آخر الطلبات</h2>
            <button
              type="button"
              onClick={() => setMerchantScreen('orders')}
              className="text-xs font-bold text-[#153D35] cursor-pointer"
            >
              إدارة الطلبات
            </button>
          </div>
          {storeOrders.slice(0, 3).map((ord) => (
            <button
              key={ord.id}
              type="button"
              onClick={() => {
                setSelectedOrderId(ord.id);
                setMerchantScreen('orders');
              }}
              className="w-full text-right bg-white border border-[#E4E7E2] rounded-2xl p-3.5 flex items-center justify-between cursor-pointer"
            >
              <div>
                <div className="text-xs font-extrabold text-[#153D35] tabular-nums">
                  {ord.orderNumber} — {ord.customerName}
                </div>
                <div className="text-[11px] text-[#78827D] mt-0.5">
                  {ord.region} · {ord.total} ₪
                </div>
              </div>
              <StatusBadge
                tone={ORDER_STATUS_META[ord.status].tone}
                label={ORDER_STATUS_META[ord.status].label}
              />
            </button>
          ))}
        </div>
        )}
      </div>
    );
  };

  // 4. PRODUCTS MANAGEMENT
  const renderProducts = () => {
    if (!currentStore) return null;
    const canAdd = storeProducts.length < planLimits.maxProducts;
    const remaining = Math.max(0, planLimits.maxProducts - storeProducts.length);
    const filtered = storeProducts.filter((p) => {
      if (prodFilter === 'active' && p.archived) return false;
      if (prodFilter === 'archived' && !p.archived) return false;
      if (prodQuery.trim() && !p.name.toLowerCase().includes(prodQuery.trim().toLowerCase())) {
        return false;
      }
      return true;
    });

    const openEditModal = (p: Product) => {
      setEditingProductId(p.id);
      setProdForm({
        name: p.name,
        categoryId: p.categoryId,
        price: String(p.price),
        compareAtPrice: p.compareAtPrice ? String(p.compareAtPrice) : '',
        stock: String(p.stock),
        sizes: p.sizes.join(', '),
        colors: p.colors.join(', '),
        description: p.description,
        images: [...p.images],
        imageUrl: '',
        variants: p.variants.map((v) => ({ ...v })),
        colorImages: Object.fromEntries(
          Object.entries(p.colorImages ?? {}).map(([c, imgs]) => [c, [...imgs]])
        ),
        lowStockThreshold: p.lowStockThreshold != null ? String(p.lowStockThreshold) : '',
        salePrice: p.salePrice != null ? String(p.salePrice) : '',
        saleStartsAt: p.saleStartsAt ?? '',
        saleEndsAt: p.saleEndsAt ?? '',
      });
      setProductModalOpen(true);
    };

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="space-y-2.5">
          <div>
            <h1 className="text-base font-extrabold text-[#252A28]">إدارة المنتجات</h1>
            <p className="text-[11px] text-[#78827D] tabular-nums">
              المستخدم: {storeProducts.length} · المتبقي:{' '}
              {currentStore.plan === 'business' ? 'غير محدود' : remaining}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant="primary"
              size="sm"
              className="flex-1 min-w-[140px]"
              disabled={!canAdd}
              onClick={() => {
                setEditingProductId(null);
                setProdForm(emptyProdForm);
                setProductModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              منتج جديد
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBulkEditMode((v) => !v)}
            >
              {bulkEditMode ? 'إنهاء التعديل الجماعي' : 'تعديل جماعي'}
            </Button>
            <Button variant="outline" size="sm" disabled={!canAdd} onClick={() => setBulkAddOpen(true)}>
              إضافة دفعة
            </Button>
            <Button variant="outline" size="sm" disabled={!canAdd} onClick={() => setCsvOpen(true)}>
              استيراد CSV
            </Button>
          </div>
        </div>

        <SearchInputBar value={prodQuery} onChange={setProdQuery} placeholder="ابحث في منتجاتك..." />

        <div className="flex gap-1.5">
          {[
            { id: 'all', label: `الكل (${storeProducts.length})` },
            { id: 'active', label: 'النشطة' },
            { id: 'archived', label: 'المؤرشفة' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setProdFilter(f.id as typeof prodFilter)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                prodFilter === f.id
                  ? 'bg-[#153D35] text-white border-[#153D35]'
                  : 'bg-white text-[#252A28] border-[#E4E7E2]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="لا توجد منتجات مطابقة"
            description="أضف منتجك الأول أو غيّر معايير التصفية."
            actionLabel="إضافة منتج"
            onAction={() => setProductModalOpen(true)}
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((p) => (
              <div
                key={p.id}
                className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-3"
              >
                <div className="flex gap-3">
                  <ImageWithFallback
                    src={p.images[0]}
                    alt={p.name}
                    className="w-16 h-16 rounded-xl object-cover shrink-0 border border-[#E4E7E2]"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-bold text-[#252A28] line-clamp-2">{p.name}</h3>
                      <StatusBadge
                        tone={
                          p.archived || p.pausedByPlan
                            ? 'neutral'
                            : displayStock(p) <= 0
                              ? 'danger'
                              : isLowStock(p)
                                ? 'warning'
                                : 'success'
                        }
                        label={
                          p.archived
                            ? 'مؤرشف'
                            : p.pausedByPlan
                              ? 'مخفي (حد الباقة)'
                              : displayStock(p) <= 0
                                ? 'نفد'
                                : isLowStock(p)
                                  ? `مخزون منخفض (${displayStock(p)})`
                                  : `مخزون ${displayStock(p)}`
                        }
                      />
                    </div>
                    <div className="flex items-center gap-2 text-xs tabular-nums">
                      <span className="font-extrabold text-[#153D35]">{p.price} ₪</span>
                      <span className="text-[#78827D]">· {p.views} مشاهدة</span>
                    </div>
                  </div>
                </div>

                {bulkEditMode && (
                  <div className="flex items-end gap-1.5 pt-2 border-t border-[#E4E7E2]">
                    <div className="flex-1">
                      <label className="text-[10px] font-bold text-[#78827D]">السعر</label>
                      <input
                        className="w-full h-8 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                        type="number"
                        value={bulkEdits[p.id]?.price ?? String(p.price)}
                        onChange={(e) =>
                          setBulkEdits((prev) => ({
                            ...prev,
                            [p.id]: {
                              price: e.target.value,
                              stock: prev[p.id]?.stock ?? String(displayStock(p)),
                            },
                          }))
                        }
                      />
                    </div>
                    <div className="flex-1">
                      <label className="text-[10px] font-bold text-[#78827D]">
                        {p.variants.length > 0 ? 'المخزون (للمنتج، المتغيرات من شاشة التعديل)' : 'المخزون'}
                      </label>
                      <input
                        className="w-full h-8 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                        type="number"
                        value={bulkEdits[p.id]?.stock ?? String(displayStock(p))}
                        onChange={(e) =>
                          setBulkEdits((prev) => ({
                            ...prev,
                            [p.id]: {
                              price: prev[p.id]?.price ?? String(p.price),
                              stock: e.target.value,
                            },
                          }))
                        }
                      />
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        const edit = bulkEdits[p.id];
                        if (!edit) return;
                        const nextStock = Number(edit.stock) || 0;
                        updateProduct(p.id, {
                          price: Number(edit.price) || p.price,
                          ...(p.variants.length === 0
                            ? { stock: nextStock, available: nextStock > 0 }
                            : {}),
                        });
                        setBulkEdits((prev) => {
                          const { [p.id]: _, ...rest } = prev;
                          return rest;
                        });
                      }}
                    >
                      حفظ
                    </Button>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#E4E7E2]">
                  <Button variant="outline" size="sm" onClick={() => openEditModal(p)}>
                    تعديل
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => duplicateProduct(p.id)}>
                    <Copy className="w-3.5 h-3.5" />
                    نسخ
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => updateProduct(p.id, { archived: !p.archived })}
                  >
                    <Archive className="w-3.5 h-3.5" />
                    {p.archived ? 'إظهار' : 'أرشفة'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-[#B54747]"
                    onClick={() => setConfirmDeleteProd(p)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        <ModalDialog
          open={Boolean(confirmDeleteProd)}
          title="تأكيد حذف المنتج"
          onClose={() => setConfirmDeleteProd(null)}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDeleteProd(null)}>
                تراجع
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  if (confirmDeleteProd) deleteProduct(confirmDeleteProd.id);
                  setConfirmDeleteProd(null);
                }}
              >
                حذف نهائي
              </Button>
            </>
          }
        >
          <p className="text-xs text-[#252A28]">
            هل أنت متأكد من حذف المنتج "{confirmDeleteProd?.name}"؟ يمكنك استخدام الأرشفة بدلاً من الحذف للحفاظ على سجل الطلبات.
          </p>
        </ModalDialog>

        {/* Bulk add modal */}
        <ModalDialog
          open={bulkAddOpen}
          title="إضافة منتجات دفعة واحدة"
          onClose={() => setBulkAddOpen(false)}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setBulkAddOpen(false)}>
                إلغاء
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const rows = bulkRows.filter((r) => r.name.trim() && r.price);
                  for (const r of rows) {
                    addProduct({
                      storeId: currentStore.id,
                      categoryId: r.categoryId || categories[0]?.id || '',
                      name: r.name.trim(),
                      description: '',
                      price: Number(r.price) || 0,
                      images: [],
                      sizes: [],
                      colors: [],
                      stock: Number(r.stock) || 0,
                      available: (Number(r.stock) || 0) > 0,
                      archived: false,
                      variants: [],
                    });
                  }
                  setBulkRows([{ name: '', price: '', stock: '10', categoryId: '' }]);
                  setBulkAddOpen(false);
                }}
              >
                إضافة ({bulkRows.filter((r) => r.name.trim() && r.price).length})
              </Button>
            </>
          }
        >
          <div className="space-y-2">
            <p className="text-[11px] text-[#78827D]">
              أدخل الاسم والسعر والكمية لكل منتج. يمكنك إكمال الصور والتفاصيل لاحقاً من زر تعديل.
            </p>
            {bulkRows.map((r, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                <input
                  className="col-span-5 h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs"
                  placeholder="اسم المنتج"
                  value={r.name}
                  onChange={(e) =>
                    setBulkRows((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))
                  }
                />
                <input
                  className="col-span-2 h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                  placeholder="السعر"
                  type="number"
                  value={r.price}
                  onChange={(e) =>
                    setBulkRows((prev) => prev.map((x, i) => (i === idx ? { ...x, price: e.target.value } : x)))
                  }
                />
                <input
                  className="col-span-2 h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                  placeholder="الكمية"
                  type="number"
                  value={r.stock}
                  onChange={(e) =>
                    setBulkRows((prev) => prev.map((x, i) => (i === idx ? { ...x, stock: e.target.value } : x)))
                  }
                />
                <select
                  className="col-span-2 h-9 rounded-lg border border-[#E4E7E2] px-1 text-xs bg-white"
                  value={r.categoryId}
                  onChange={(e) =>
                    setBulkRows((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, categoryId: e.target.value } : x))
                    )
                  }
                >
                  <option value="">التصنيف</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="حذف السطر"
                  className="col-span-1 h-9 rounded-lg text-[#B54747] hover:bg-[#B54747]/10 cursor-pointer"
                  onClick={() => setBulkRows((prev) => prev.filter((_, i) => i !== idx))}
                >
                  ×
                </button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setBulkRows((prev) => [...prev, { name: '', price: '', stock: '10', categoryId: '' }])
              }
            >
              <Plus className="w-3.5 h-3.5" />
              سطر آخر
            </Button>
          </div>
        </ModalDialog>

        {/* CSV import modal */}
        <ModalDialog
          open={csvOpen}
          title="استيراد منتجات من CSV"
          onClose={() => setCsvOpen(false)}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setCsvOpen(false)}>
                إلغاء
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const lines = csvText
                    .split('\n')
                    .map((l) => l.trim())
                    .filter(Boolean);
                  let imported = 0;
                  for (const line of lines) {
                    const cols = line.split(',').map((c) => c.trim());
                    // Skip a header row like: name,price,stock,...
                    if (cols[0] && isNaN(Number(cols[1]))) continue;
                    const [name, price, stock, categoryName, description] = cols;
                    if (!name || !price || isNaN(Number(price))) continue;
                    const cat = categories.find(
                      (c) => c.name === categoryName || c.slug === categoryName
                    );
                    addProduct({
                      storeId: currentStore.id,
                      categoryId: cat?.id || categories[0]?.id || '',
                      name,
                      description: description || '',
                      price: Number(price),
                      images: [],
                      sizes: [],
                      colors: [],
                      stock: Number(stock) || 0,
                      available: (Number(stock) || 0) > 0,
                      archived: false,
                      variants: [],
                    });
                    imported += 1;
                  }
                  showToast(
                    imported > 0 ? `تم استيراد ${imported} منتج` : 'لم يتم العثور على أسطر صالحة',
                    imported > 0 ? 'success' : 'danger'
                  );
                  setCsvText('');
                  setCsvOpen(false);
                }}
              >
                استيراد
              </Button>
            </>
          }
        >
          <div className="space-y-2">
            <p className="text-[11px] text-[#78827D]">
              الصق محتوى CSV هنا. كل سطر: الاسم، السعر، الكمية، التصنيف (اختياري)، الوصف (اختياري).
            </p>
            <p className="text-[11px] text-[#78827D] tabular-nums" dir="ltr">
              Example: زيتون مكبوس,45,20,أغذية,وصف اختياري
            </p>
            <textarea
              className="w-full h-40 rounded-xl border border-[#E4E7E2] p-2 text-xs"
              dir="rtl"
              placeholder={'زيتون مكبوس,45,20\nجبنة بيضاء,30,15'}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
            {csvText.trim() && (
              <p className="text-[11px] font-bold text-[#153D35]">
                أسطر صالحة للاستيراد:{' '}
                {
                  csvText
                    .split('\n')
                    .map((l) => l.trim())
                    .filter((l) => {
                      if (!l) return false;
                      const cols = l.split(',').map((c) => c.trim());
                      return cols[0] && cols[1] && !isNaN(Number(cols[1]));
                    }).length
                }
              </p>
            )}
          </div>
        </ModalDialog>
      </div>
    );
  };

  // 5. ORDERS MANAGEMENT
  const renderOrders = () => {
    const filtered = storeOrders.filter((o) => orderTab === 'all' || o.status === orderTab);
    const activeOrder = filtered.find((o) => o.id === selectedOrderId) || filtered[0];

    return (
      <div className="p-4 space-y-4 pb-24">
        <h1 className="text-base font-extrabold text-[#252A28]">إدارة الطلبات</h1>

        <div className="relative">
        <div className="flex gap-1.5 overflow-x-auto pb-1 thin-scroll">
          {[
            { id: 'all', label: 'الكل' },
            { id: 'new', label: 'الجديدة' },
            { id: 'accepted', label: 'المقبولة' },
            { id: 'preparing', label: 'قيد التجهيز' },
            { id: 'out_for_delivery', label: 'خرجت للتوصيل' },
            { id: 'completed', label: 'المكتملة' },
            { id: 'rejected', label: 'مرفوضة/ملغاة' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setOrderTab(t.id as typeof orderTab)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                orderTab === t.id
                  ? 'bg-[#153D35] text-white border-[#153D35]'
                  : 'bg-white text-[#252A28] border-[#E4E7E2]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#F6F4EE] to-transparent md:hidden" />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="لا توجد طلبات في هذه الحالة"
            description="ستظهر الطلبات هنا فور وصولها من المشترين."
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((ord) => {
              const isSelected = activeOrder?.id === ord.id;
              const nextActions = getNextOrderStatuses(ord.status);
              return (
                <div
                  key={ord.id}
                  className={`bg-white border rounded-2xl p-4 space-y-3 ${
                    isSelected ? 'border-[#153D35]' : 'border-[#E4E7E2]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(ord.id);
                      setInternalNoteDraft(ord.internalNote || '');
                    }}
                    className="w-full text-right flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-extrabold text-[#153D35] tabular-nums">
                        {ord.orderNumber} · {ord.customerName}
                      </div>
                      <div className="text-[11px] text-[#78827D]">
                        {ord.customerPhone} · {ord.region}
                      </div>
                    </div>
                    <StatusBadge
                      tone={ORDER_STATUS_META[ord.status].tone}
                      label={ORDER_STATUS_META[ord.status].label}
                    />
                  </button>

                  {isSelected && (
                    <div className="pt-3 border-t border-[#E4E7E2] space-y-3 text-xs">
                      <div className="bg-[#F6F4EE] rounded-xl p-3 space-y-1">
                        <div>العنوان: {ord.address}</div>
                        <div className="flex flex-wrap gap-2 pt-1.5">
                          <a
                            href={`tel:${ord.customerPhone.replace(/[^\d+]/g, '')}`}
                            className="px-3 py-2 rounded-xl bg-[#153D35] text-white font-bold"
                          >
                            اتصال بالزبون
                          </a>
                          <a
                            href={`https://wa.me/${whatsappDigits(ord.customerPhone)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-2 rounded-xl bg-[#E6EFEA] text-[#153D35] font-bold border border-[#2F7D58]/30"
                          >
                            واتساب الزبون
                          </a>
                        </div>
                        {ord.notes && <div>ملاحظة المشتري: {ord.notes}</div>}
                        <div className="font-bold text-[#153D35] tabular-nums pt-1">
                          الإجمالي: {ord.total} ₪ ({ord.channel === 'whatsapp' ? 'واتساب' : 'المنصة'})
                        </div>
                      </div>

                      {nextActions.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="font-bold text-[#252A28]">تحديث حالة الطلب:</div>
                          <div className="flex flex-wrap gap-2">
                            {nextActions.map((ns) => (
                              <Button
                                key={ns}
                                size="sm"
                                variant={ns === 'rejected' || ns === 'cancelled' ? 'danger' : 'primary'}
                                onClick={() => updateOrderStatus(ord.id, ns, 'التاجر')}
                              >
                                تحويل إلى: {ORDER_STATUS_META[ns].label}
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <TextInput
                          label="ملاحظة داخلية للتاجر"
                          value={internalNoteDraft}
                          onChange={(e) => setInternalNoteDraft(e.target.value)}
                          placeholder="ملاحظة خاصة بفريق التجهيز..."
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => updateOrderInternalNote(ord.id, internalNoteDraft)}
                        >
                          حفظ الملاحظة الداخلية
                        </Button>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-[#E4E7E2]">
                        <div className="font-bold text-[#252A28]">سجل تغييرات الحالة:</div>
                        {ord.timeline.map((t, i) => (
                          <div key={i} className="flex justify-between text-[11px] text-[#78827D]">
                            <span>
                              {t.label} ({t.actor})
                            </span>
                            <span className="tabular-nums">{t.timestamp}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // 6. ANALYTICS (Recharts Interactive Weekly & Monthly Charts)
  const renderAnalytics = () => {
    if (!currentStore) return null;
    const totalProdViews = storeProducts.reduce((s, p) => s + p.views, 0);
    const analyticsData = buildStoreAnalyticsSeries({
      orders: storeOrders,
      products: storeProducts,
      period: comparePeriod,
    });

    const rangeLabel = reportRange === 'today' ? 'اليوم' : reportRange === 'week' ? 'آخر 7 أيام' : 'آخر 30 يوم';
    const deltaPct = (cur: number, prev: number): string | null => {
      if (prev <= 0) return cur > 0 ? '+100%' : null;
      const d = Math.round(((cur - prev) / prev) * 100);
      return `${d > 0 ? '+' : ''}${d}%`;
    };

    const handleDownloadCsv = () => {
      const rows: string[][] = salesCur
        ? [
            ['التاريخ', 'الطلبات المكتملة', 'المبيعات (₪)'],
            ...salesCur.daily.map((d) => [d.date, String(d.orders), String(d.revenue)]),
            ['الإجمالي', String(salesCur.orders), String(salesCur.revenue)],
            ['متوسط الطلب (₪)', '', String(salesCur.avgOrder)],
            ['الزوار الفريدون', '', String(salesCur.uniqueVisitors)],
            ['معدل التحويل', '', `${(salesCur.conversion * 100).toFixed(1)}%`],
          ]
        : [
            ['المنتج', 'السعر', 'المشاهدات', 'المخزون'],
            ...storeProducts.map((p) => [p.name, String(p.price), String(p.views), String(p.stock)]),
          ];
      const csv = '\ufeff' + rows.map((r) => r.join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `souqna-${currentStore.username}-report.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('تم تنزيل التقرير (CSV)', 'success');
    };

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-base font-extrabold text-[#252A28]">الإحصائيات والتقارير التفاعلية</h1>
          <Button variant="secondary" size="sm" onClick={handleDownloadCsv}>
            <Download className="w-3.5 h-3.5" />
            تنزيل التقرير
          </Button>
        </div>

        <div className="flex gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-xs max-w-md">
          <button
            type="button"
            onClick={() => setComparePeriod('week')}
            className={`flex-1 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
              comparePeriod === 'week' ? 'bg-white text-[#153D35] shadow-2xs' : 'text-[#78827D]'
            }`}
          >
            المبيعات والطلبات الأسبوعية
          </button>
          <button
            type="button"
            onClick={() => setComparePeriod('month')}
            className={`flex-1 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
              comparePeriod === 'month' ? 'bg-white text-[#153D35] shadow-2xs' : 'text-[#78827D]'
            }`}
          >
            المبيعات والطلبات الشهرية
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard
            title="مشاهدات المنتجات"
            value={totalProdViews}
            subtext={`${storeProducts.length} منتجاً نشطاً`}
          />
          <StatCard
            title="الطلبات المسجلة"
            value={analyticsData.totalOrders}
            subtext={comparePeriod === 'week' ? 'آخر 7 أيام من الرسم' : 'آخر 6 أشهر من الرسم'}
          />
          <StatCard
            title="المبيعات المسجلة"
            value={`${analyticsData.totalSales} ₪`}
            subtext="إجمالي الطلبات"
          />
        </div>

        <MerchantAnalyticsCharts
          period={comparePeriod}
          series={analyticsData.series}
          productBreakdown={analyticsData.productBreakdown}
        />

        {/* Sales reports (Phase 4): completed orders only, database-computed. */}
        <div className="pt-2 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-extrabold text-[#252A28]">تقارير المبيعات والزوار</h2>
            <div className="flex gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-[11px]">
              {([
                { id: 'today', label: 'اليوم' },
                { id: 'week', label: '7 أيام' },
                { id: 'month', label: '30 يوماً' },
              ] as const).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setReportRange(r.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer transition-colors ${
                    reportRange === r.id ? 'bg-white text-[#153D35] shadow-2xs' : 'text-[#78827D]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {salesLoading && !salesCur ? (
            <p className="text-xs text-[#78827D]">جارٍ تحميل التقرير...</p>
          ) : salesCur ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <StatCard
                  title="المبيعات المكتملة"
                  value={`${salesCur.revenue} ₪`}
                  subtext={salesPrev ? `مقابل ${salesPrev.revenue} ₪ (${deltaPct(salesCur.revenue, salesPrev.revenue) ?? '—'})` : rangeLabel}
                />
                <StatCard
                  title="الطلبات المكتملة"
                  value={salesCur.orders}
                  subtext={salesPrev ? `مقابل ${salesPrev.orders} (${deltaPct(salesCur.orders, salesPrev.orders) ?? '—'})` : rangeLabel}
                />
                <StatCard
                  title="متوسط قيمة الطلب"
                  value={`${salesCur.avgOrder} ₪`}
                  subtext={salesPrev ? `مقابل ${salesPrev.avgOrder} ₪ (${deltaPct(salesCur.avgOrder, salesPrev.avgOrder) ?? '—'})` : rangeLabel}
                />
                <StatCard
                  title="الزوار الفريدون"
                  value={salesCur.uniqueVisitors}
                  subtext={`${salesCur.visits} زيارة إجمالاً`}
                />
                <StatCard
                  title="معدل التحويل"
                  value={`${(salesCur.conversion * 100).toFixed(1)}%`}
                  subtext="طلبات مكتملة ÷ زوار فريدون"
                />
                <StatCard
                  title="مشاهدات المنتجات"
                  value={salesCur.productViews}
                  subtext={rangeLabel}
                />
              </div>

              <div className="grid md:grid-cols-2 gap-3">
                <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
                  <h3 className="text-xs font-bold text-[#153D35]">الأفضل مبيعاً</h3>
                  {salesCur.topSellers.length === 0 && (
                    <p className="text-[11px] text-[#78827D]">لا مبيعات مكتملة في هذه الفترة.</p>
                  )}
                  {salesCur.topSellers.map((t, i) => (
                    <div key={t.productId ?? i} className="flex justify-between text-xs">
                      <span className="text-[#252A28] truncate">{i + 1}. {t.name}</span>
                      <span className="tabular-nums shrink-0 font-bold">{t.units} قطعة • {t.revenue} ₪</span>
                    </div>
                  ))}
                </div>
                <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
                  <h3 className="text-xs font-bold text-[#B54747]">الأقل مبيعاً</h3>
                  {salesCur.bottomSellers.length === 0 && (
                    <p className="text-[11px] text-[#78827D]">لا توجد منتجات نشطة.</p>
                  )}
                  {salesCur.bottomSellers.map((t, i) => (
                    <div key={t.productId ?? i} className="flex justify-between text-xs">
                      <span className="text-[#252A28] truncate">{t.name}</span>
                      <span className="tabular-nums shrink-0">{t.units} قطعة • {t.revenue} ₪</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-[#F6F4EE] rounded-xl p-3 text-[11px] text-[#78827D] leading-relaxed">
                تعريف المقاييس: المبيعات والطلبات من الطلبات «المكتملة» فقط. الزائر الفريد = متصفح واحد
                (معرّف عشوائي مجهول لا يكشف هويته) يُحسب مرة واحدة في اليوم. معدل التحويل = الطلبات
                المكتملة ÷ الزوار الفريدين. متوسط الطلب = المبيعات ÷ عدد الطلبات المكتملة.
              </div>
            </>
          ) : (
            <p className="text-xs text-[#78827D]">تعذر تحميل التقرير الآن.</p>
          )}
        </div>
      </div>
    );
  };

  // 7. SUBSCRIPTIONS & PROMOTIONS
  const renderSubscriptions = () => {
    if (!currentStore) return null;
    const storePayments = payments.filter((p) => p.storeId === currentStore.id);
    const currentPlanFeaturedQuota =
      plans.find((p) => p.id === currentStore.plan)?.featuredHoursMonthly ?? 0;

    return (
      <div className="p-4 space-y-4 pb-24">
        <h1 className="text-base font-extrabold text-[#252A28]">الاشتراكات والترويج</h1>

        <div className="bg-[#153D35] text-white rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-white/80">الباقة الحالية</span>
            <span className="text-xs font-bold bg-[#D5A64A] text-[#252A28] px-2.5 py-0.5 rounded-lg">
              {PLAN_LIMITS[currentStore.plan].label}
            </span>
          </div>
          <div className="text-xs text-white/90 tabular-nums">
            {currentStore.plan === 'free'
              ? 'الباقة المجانية دائمة ولا تنتهي'
              : `من ${currentStore.planStartDate} إلى ${currentStore.planEndDate}`}
          </div>
          <div className="text-xs text-white/80 tabular-nums">
            الحد المسموح: {isUnlimitedProducts(planLimits.maxProducts) ? 'غير محدود' : `${planLimits.maxProducts} منتجاً`}
          </div>
        </div>

        {currentStore.plan !== 'free' && currentStore.planEndDate && currentStore.planEndDate < localDateString() && (
          <div className="bg-[#B54747]/10 border border-[#B54747]/30 rounded-2xl p-3 text-xs text-[#B54747] font-semibold">
            انتهى اشتراكك بتاريخ {currentStore.planEndDate}. أمامك مهلة {platformSettings.subscriptionGraceDays} أيام للتجديد قبل العودة إلى الباقة المجانية. لا تُحذف منتجاتك أبداً.
          </div>
        )}
        {storeProducts.some((p) => p.pausedByPlan) && (
          <div className="bg-[#D5A64A]/15 border border-[#D5A64A]/40 rounded-2xl p-3 text-xs text-[#252A28] font-semibold">
            {storeProducts.filter((p) => p.pausedByPlan).length} منتج مخفي مؤقتاً لأنه يتجاوز حد باقتك. يعود ظهورها فور الترقية أو التجديد.
          </div>
        )}

        {currentStore.nextPlan && (
          <div className="bg-[#153D35]/5 border border-[#153D35]/20 rounded-2xl p-3 text-xs text-[#252A28] font-semibold flex items-center justify-between gap-2">
            <span>
              عند {currentStore.planEndDate} ينتقل متجرك إلى {PLAN_LIMITS[currentStore.nextPlan].label}. تستمر باقتك الحالية حتى ذلك التاريخ.
            </span>
            <button
              type="button"
              onClick={() => void schedulePlanChange(currentStore.id, null)}
              className="text-[11px] font-bold text-[#B54747] cursor-pointer shrink-0"
            >
              إلغاء
            </button>
          </div>
        )}

        {/* Billing period */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F6F4EE] text-xs font-bold">
          {(['monthly', 'yearly'] as const).map((per) => (
            <button
              key={per}
              type="button"
              onClick={() => setBillingPeriod(per)}
              className={`py-2 rounded-lg cursor-pointer ${
                billingPeriod === per ? 'bg-white text-[#153D35] shadow-sm' : 'text-[#78827D]'
              }`}
            >
              {per === 'monthly'
                ? 'شهري'
                : `سنوي${platformSettings.yearlyDiscountPercent > 0 ? ` (وفّر ${platformSettings.yearlyDiscountPercent}%)` : ''}`}
            </button>
          ))}
        </div>

        {/* Plans List */}
        <div className="space-y-3">
          {plans.map((pl) => {
            const isCurrent = currentStore.plan === pl.id;
            return (
              <div
                key={pl.id}
                className={`bg-white border rounded-2xl p-4 space-y-2.5 ${
                  isCurrent ? 'border-[#153D35]' : 'border-[#E4E7E2]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-[#252A28]">{pl.name}</h2>
                    <p className="text-[11px] text-[#78827D]">{pl.subtitle}</p>
                  </div>
                  <div className="text-left">
                    <div className="text-base font-extrabold text-[#153D35] tabular-nums">
                      {pl.monthlyPrice === 0
                        ? 'مجاناً'
                        : billingPeriod === 'yearly'
                        ? `${yearlyPrice(pl.monthlyPrice, platformSettings.yearlyDiscountPercent).toFixed(2)} ₪/سنة`
                        : `${pl.monthlyPrice} ₪/شهر`}
                    </div>
                    {pl.monthlyPrice > 0 && billingPeriod === 'yearly' && platformSettings.yearlyDiscountPercent > 0 && (
                      <div className="text-[11px] font-bold text-[#2F7D58] tabular-nums">
                        توفير {yearlySaving(pl.monthlyPrice, platformSettings.yearlyDiscountPercent).toFixed(2)} ₪ (خصم {platformSettings.yearlyDiscountPercent}%)
                      </div>
                    )}
                  </div>
                </div>
                <ul className="space-y-1 text-xs text-[#252A28]">
                  {pl.features.map((f) => (
                    <li key={f} className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#2F7D58] shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                {(() => {
                  if (isCurrent) return null;
                  const quote = planQuotes[pl.id];
                  const paidActive =
                    currentStore.plan !== 'free' && currentStore.planEndDate >= localDateString();
                  if (pl.id === 'free') {
                    if (!paidActive) return null;
                    return (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-[#78827D]">
                          تعود إلى المجانية عند نهاية الاشتراك ({currentStore.planEndDate}) بدون استرداد.
                        </p>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="w-full"
                          disabled={currentStore.nextPlan === 'free'}
                          onClick={() => void schedulePlanChange(currentStore.id, 'free')}
                        >
                          {currentStore.nextPlan === 'free' ? 'مجدولة للمجانية' : 'العودة للمجانية عند نهاية الاشتراك'}
                        </Button>
                      </div>
                    );
                  }
                  if (quote?.kind === 'downgrade') {
                    return (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-[#78827D]">
                          تبدأ هذه الباقة عند نهاية اشتراكك الحالي ({currentStore.planEndDate}). لا دفع الآن ولا استرداد.
                        </p>
                        <Button
                          variant="secondary"
                          size="sm"
                          className="w-full"
                          disabled={currentStore.nextPlan === pl.id}
                          onClick={() => void schedulePlanChange(currentStore.id, pl.id as PlanTier)}
                        >
                          {currentStore.nextPlan === pl.id ? `مجدولة: ${pl.name}` : `الانتقال إلى ${pl.name} عند نهاية الاشتراك`}
                        </Button>
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-1.5">
                      {quote?.kind === 'upgrade' && (
                        <p className="text-[11px] font-semibold text-[#2F7D58] tabular-nums">
                          ترقية الآن: تدفع الفرق فقط {quote.amount.toFixed(2)} ₪ عن {quote.remainingDays} يوم متبقٍ
                          {quote.period === 'yearly' ? ' من اشتراكك السنوي' : ''}. يبقى تاريخ الانتهاء {quote.currentEndDate}.
                        </p>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          setPayingPlanId(pl.id as PlanTier);
                          setPayRequest(null);
                        }}
                      >
                        {quote?.kind === 'upgrade' ? `الترقية إلى ${pl.name}` : `الاشتراك في ${pl.name}`}
                      </Button>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>

        {/* Plan payment panel: WhatsApp manual activation */}
        {payingPlanId && (
          <div className="bg-white border border-[#D5A64A]/60 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#252A28]">
                دفع اشتراك {plans.find((p) => p.id === payingPlanId)?.name || ''}
              </h2>
              <button
                type="button"
                onClick={() => { setPayingPlanId(null); setPayRequest(null); }}
                className="text-[11px] font-bold text-[#78827D] cursor-pointer"
              >
                إغلاق
              </button>
            </div>
            {!payRequest ? (
              <>
                <p className="text-xs text-[#78827D]">
                  الدفع عبر واتساب: ترسل طلبك وتنسّق الدفع مع الإدارة، ثم يتم تفعيل الخطة يدوياً.
                </p>
                {planQuotes[payingPlanId]?.kind === 'upgrade' ? (
                  <p className="text-[11px] font-bold text-[#153D35] tabular-nums">
                    المبلغ المستحق الآن: {planQuotes[payingPlanId].amount.toFixed(2)} ₪ (فرق السعر لباقي المدة).
                  </p>
                ) : billingPeriod === 'yearly' ? (
                  <p className="text-[11px] text-[#78827D]">كود الدعوة متاح للاشتراك الشهري فقط.</p>
                ) : (
                  <TextInput
                    label="كود الدعوة (اختياري)"
                    value={inviteCodeInput}
                    onChange={(e) => setInviteCodeInput(e.target.value)}
                    placeholder="SOUQNA-XXXX"
                    dir="ltr"
                  />
                )}
                {payPreview?.ok && payPreview.amount != null && (
                  <div className="rounded-xl border border-[#D5A64A]/60 bg-[#F6F4EE] p-3 text-center space-y-0.5">
                    {payPreview.discountPercent ? (
                      <div className="text-[11px] text-[#78827D] tabular-nums">
                        السعر {payPreview.baseAmount?.toFixed(2)} ₪ · خصم{' '}
                        <bdi dir="ltr">{payPreview.discountPercent}%</bdi>{' '}
                        {payPreview.discountSource === 'referral_reward'
                          ? '(مكافأة دعوتك)'
                          : payPreview.discountSource === 'invite_months'
                          ? '(شهر خصم من كود الدعوة)'
                          : '(كود الدعوة)'}
                      </div>
                    ) : null}
                    <div className="text-base font-extrabold text-[#153D35] tabular-nums">{payPreview.amount.toFixed(2)} ₪</div>
                  </div>
                )}
                {payPreview && !payPreview.ok && payPreview.error && inviteCodeInput.trim() && (
                  <p className="text-[11px] font-bold text-[#B3261E]">{payPreview.error}</p>
                )}
                <Button
                  variant="primary"
                  className="w-full"
                  disabled={payRequestLoading}
                  onClick={async () => {
                    setPayRequestLoading(true);
                    const res = await requestPlanUpgrade(
                      currentStore.id,
                      payingPlanId,
                      billingPeriod === 'yearly' || planQuotes[payingPlanId]?.kind === 'upgrade' ? undefined : inviteCodeInput.trim() || undefined,
                      billingPeriod
                    );
                    setPayRequestLoading(false);
                    if (res) {
                      setPayRequest({
                        paymentId: res.paymentId,
                        amount: res.amount,
                        planName: plans.find((p) => p.id === payingPlanId)?.name || '',
                        kind: res.kind,
                        period: res.billingPeriod,
                      });
                    }
                  }}
                >
                  {payRequestLoading ? 'جارٍ تسجيل الطلب...' : 'الدفع والتفعيل عبر واتساب'}
                </Button>
              </>
            ) : (
              <div className="space-y-2.5">
                <StatusBadge tone="info" label="بانتظار تأكيد الدفع والتفعيل من الإدارة" />
                <p className="text-xs text-[#78827D]">
                  أرسل رسالة واتساب للإدارة لإتمام الدفع ({payRequest.amount} ₪ {payRequest.kind === 'upgrade' ? 'فرق الترقية' : payRequest.period === 'yearly' ? 'سنوياً' : 'شهرياً'})، وسيتم تفعيل
                  الخطة فور تأكيد الاستلام.
                </p>
                <a
                  href={`https://wa.me/${platformSettings.supportWhatsapp}?text=${encodeURIComponent(
                    `مرحباً، أريد تفعيل اشتراك ${payRequest.planName} لمتجر ${currentStore.name} (@${currentStore.username}) بقيمة ${payRequest.amount} ₪ ${payRequest.kind === 'upgrade' ? '(فرق الترقية لباقي المدة)' : payRequest.period === 'yearly' ? 'سنوياً' : 'شهرياً'}. رقم عملية الدفع: ${payRequest.paymentId}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block"
                >
                  <Button variant="primary" className="w-full">
                    فتح واتساب لإتمام الدفع
                  </Button>
                </a>
                <div className="text-[11px] text-[#78827D] tabular-nums" dir="ltr">
                  {payRequest.paymentId}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Store invite code: founding (single use) or referral (unlimited) */}
        {storeInviteCode && (
          <div className="relative overflow-hidden rounded-2xl p-4 space-y-3 text-white bg-gradient-to-br from-[#153D35] via-[#1B4A40] to-[#0F2D27] border border-[#D5A64A]/60 shadow-[0_8px_24px_rgba(21,61,53,0.25)]">
            <div className="absolute -top-8 -left-8 w-28 h-28 rounded-full bg-[#D5A64A]/20 blur-2xl pointer-events-none" aria-hidden="true" />
            <div className="relative flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#D5A64A] text-[#252A28] flex items-center justify-center shrink-0">
                <Gift className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <span className="inline-block text-[10px] font-extrabold bg-[#D5A64A] text-[#252A28] px-2 py-0.5 rounded-full">
                  {storeReferral?.kind === 'founding_store' ? 'هدية من متجر مؤسس' : 'ادعُ تاجراً واربح خصماً'}
                </span>
                <h2 className="text-base font-extrabold leading-snug">كود الدعوة الخاص بمتجرك</h2>
              </div>
            </div>
            <p className="relative text-xs text-white/90 leading-relaxed">
              {storeReferral?.kind === 'founding_store' ? 'لأن متجرك من أوائل 10 متاجر مسجلة، لديك كود واحد تمنحه لتاجر جديد:' : 'شارك كودك مع تاجر جديد لم يشترك من قبل:'}{' '}
              <bdi dir="ltr" className="font-extrabold text-[#D5A64A]">15%</bdi> خصم على باقة{' '}
              <bdi dir="ltr" className="font-bold">Business</bdi>، و{' '}
              <bdi dir="ltr" className="font-extrabold text-[#D5A64A]">10%</bdi> خصم على باقة{' '}
              <bdi dir="ltr" className="font-bold">Pro</bdi>، لأول شهرين.
              {storeReferral?.kind === 'founding_store' ? ' يُستخدم مرة واحدة فقط.' : ''}
            </p>
            {storeReferral && storeReferral.reward_percent > 0 && (
              <p className="relative text-xs leading-relaxed rounded-xl bg-white/10 px-3 py-2 text-white">
                {storeReferral.reward_available ? (
                  <>
                    لديك خصم <bdi dir="ltr" className="font-extrabold text-[#D5A64A]">{storeReferral.reward_percent}%</bdi> على دفعة اشتراكك الشهري القادمة، يُطبّق تلقائياً عند الدفع.
                  </>
                ) : (
                  <>
                    عندما يفعّل المتجر الذي دعوته أول اشتراك مدفوع، تحصل على خصم{' '}
                    <bdi dir="ltr" className="font-extrabold text-[#D5A64A]">{storeReferral.reward_percent}%</bdi> على اشتراك شهري.
                  </>
                )}
                {storeReferral.invited_total > 0 ? ` متاجر دعوتها: ${storeReferral.invited_total}.` : ''}
              </p>
            )}
            <div className="relative rounded-xl bg-white/10 border border-dashed border-[#D5A64A] p-3 text-center">
              <code className="block font-mono text-xl font-extrabold tracking-wider text-[#D5A64A] select-all" dir="ltr">
                {storeInviteCode}
              </code>
            </div>
            <div className="relative grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="gold"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(storeInviteCode);
                    showToast('تم نسخ كود الدعوة', 'success');
                  } catch {
                    showToast('تعذر النسخ، انسخ الكود يدوياً', 'danger');
                  }
                }}
              >
                <Copy className="w-4 h-4" />
                نسخ الكود
              </Button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `جرّب منصة سوقنا لمتاجر غزة. استخدم كود الدعوة ${storeInviteCode} عند الاشتراك لتحصل على خصم لأول شهرين: ${window.location.origin}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/40 text-xs font-bold text-white py-2 hover:bg-white/10"
              >
                <Share2 className="w-4 h-4" />
                مشاركة واتساب
              </a>
            </div>
          </div>
        )}

        {/* Featured Storefront Toggle */}
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#252A28]">إبراز المتجر في الصفحة الرئيسية</h2>
              <StatusBadge
                tone={currentStore.featured ? 'success' : 'neutral'}
                label={currentStore.featured ? 'متجر مميز' : 'عادي'}
              />
            </div>
            <p className="text-[11px] text-[#78827D]">
              يظهر المتجر ضمن قسم "متاجر مميزة" في شاشة المشتري الرئيسية لزيادة الزيارات.
            </p>
            {currentPlanFeaturedQuota > 0 && (
              <p className="text-[11px] text-[#78827D] tabular-nums">
                حصة هذا الشهر: {Math.round((currentStore.featuredHoursUsed || 0) * 10) / 10} من{' '}
                {currentPlanFeaturedQuota} ساعة مستهلكة
                {currentStore.featured ? ' (العداد يعمل الآن)' : ''}
              </p>
            )}
          </div>
          {currentPlanFeaturedQuota > 0 ? (
            <Button
              size="sm"
              variant={currentStore.featured ? 'outline' : 'gold'}
              onClick={() => toggleStoreFeatured(currentStore.id)}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {currentStore.featured ? 'إلغاء الإبراز' : 'تفعيل الإبراز'}
            </Button>
          ) : (
            <StatusBadge tone="neutral" label="متاح في Business و Ultra فقط" />
          )}
        </div>

        {/* Payments History */}
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2.5">
          <h2 className="text-xs font-bold text-[#252A28]">سجل المدفوعات</h2>
          {storePayments.length === 0 ? (
            <p className="text-xs text-[#78827D]">لا توجد مدفوعات مسجلة بعد.</p>
          ) : (
            <div className="divide-y divide-[#E4E7E2]">
              {storePayments.map((pay) => (
                <div key={pay.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[#252A28]">{pay.description}</div>
                    <div className="text-[11px] text-[#78827D] tabular-nums">{pay.date}</div>
                  </div>
                  <span className="font-extrabold text-[#153D35] tabular-nums">{pay.amount} ₪</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  // 8. STAFF MANAGEMENT (BUSINESS PLAN)
  const renderStaff = () => {
    if (!currentStore) return null;
    const allowsStaff = planLimits.allowsStaff;
    const storeStaff = staff.filter((s) => s.storeId === currentStore.id);

    if (!allowsStaff) {
      return (
        <div className="p-4 space-y-4 pb-24">
          <h1 className="text-base font-extrabold text-[#252A28]">إدارة الموظفين والصلاحيات</h1>
          <EmptyState
            title="ميزة متاحة في خطة الأعمال (Business)"
            description="قم بالترقية إلى خطة Business لإضافة موظفين وتحديد صلاحيات المنتجات والطلبات ومتابعة سجل النشاط."
            actionLabel="الترقية الآن لخطة Business"
            onAction={() => {
              setPayingPlanId('business');
              setPayRequest(null);
              setMerchantScreen('subscriptions');
            }}
          />
        </div>
      );
    }

    const PERMS = [
      { key: 'manageProducts', label: 'المنتجات' },
      { key: 'manageOrders', label: 'الطلبات' },
      { key: 'viewAnalytics', label: 'الإحصائيات' },
    ] as const;

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-extrabold text-[#252A28]">فريق العمل والصلاحيات</h1>
          <Button variant="primary" size="sm" onClick={() => setStaffModalOpen(true)}>
            <Plus className="w-4 h-4" />
            إضافة موظف
          </Button>
        </div>

        {storeStaff.length === 0 && (
          <EmptyState title="لا يوجد موظفون بعد" description="أضف موظفاً وسنرسل له دعوة بالبريد ليدخل بصلاحيات محددة." />
        )}

        <div className="space-y-2.5">
          {storeStaff.map((m) => (
            <div key={m.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-[#252A28]">{m.name}</div>
                  <div className="text-[11px] text-[#78827D]">
                    {m.role} · <bdi dir="ltr">{m.email}</bdi>
                  </div>
                  <div className="text-[11px] text-[#78827D]">آخر نشاط: {m.lastActivity}</div>
                </div>
                <StatusBadge
                  tone={m.active ? 'success' : 'danger'}
                  label={m.active ? 'مفعل' : 'معطل'}
                />
              </div>
              <div className="pt-2 border-t border-[#E4E7E2] space-y-2">
                <div className="text-[11px] font-bold text-[#252A28]">الصلاحيات (تُطبَّق من قاعدة البيانات):</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#252A28]">
                  {PERMS.map((perm) => (
                    <label key={perm.key} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={m.permissions[perm.key]}
                        onChange={(e) =>
                          updateStaffPermissions(m.id, { ...m.permissions, [perm.key]: e.target.checked })
                        }
                      />
                      {perm.label}
                    </label>
                  ))}
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <button
                    type="button"
                    onClick={() => toggleStaffActive(m.id)}
                    className="font-bold text-[#153D35] underline cursor-pointer"
                  >
                    {m.active ? 'تعطيل الوصول' : 'إعادة التفعيل'}
                  </button>
                  {confirmRemoveStaff === m.id ? (
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          removeStaff(m.id);
                          setConfirmRemoveStaff(null);
                        }}
                        className="font-bold text-[#B3261E] cursor-pointer"
                      >
                        تأكيد الحذف
                      </button>
                      <button type="button" onClick={() => setConfirmRemoveStaff(null)} className="text-[#78827D] cursor-pointer">
                        إلغاء
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveStaff(m.id)}
                      className="font-bold text-[#B3261E] cursor-pointer"
                    >
                      حذف
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
          <h2 className="text-xs font-bold text-[#252A28]">سجل نشاط الموظفين</h2>
          {staffActivity.length === 0 && <p className="text-xs text-[#78827D]">لا يوجد نشاط مسجل بعد.</p>}
          <div className="space-y-2 text-xs">
            {staffActivity.map((act) => (
              <div key={act.id} className="flex justify-between gap-2 text-[#78827D]">
                <span>
                  <strong className="text-[#252A28]">{act.staffName}:</strong> {act.action}
                </span>
                <span className="tabular-nums shrink-0">{act.timestamp}</span>
              </div>
            ))}
          </div>
        </div>

        <ModalDialog
          open={staffModalOpen}
          title="إضافة موظف جديد"
          onClose={() => setStaffModalOpen(false)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!staffForm.name.trim() || !staffForm.email.trim()) return;
              setStaffInviteLoading(true);
              const err = await inviteStaff({
                storeId: currentStore.id,
                name: staffForm.name.trim(),
                email: staffForm.email.trim(),
                role: staffForm.role,
                permissions: {
                  manageProducts: staffForm.manageProducts,
                  manageOrders: staffForm.manageOrders,
                  viewAnalytics: staffForm.viewAnalytics,
                },
              });
              setStaffInviteLoading(false);
              if (err) {
                showToast(err, 'danger');
                return;
              }
              setStaffModalOpen(false);
            }}
            className="space-y-3"
          >
            <TextInput
              label="اسم الموظف"
              value={staffForm.name}
              onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
              required
            />
            <TextInput
              label="البريد الإلكتروني"
              type="email"
              value={staffForm.email}
              onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
              required
            />
            <TextInput
              label="المسمى الوظيفي"
              value={staffForm.role}
              onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
            />
            <div className="space-y-1.5 text-xs">
              <div className="font-bold text-[#252A28]">الصلاحيات:</div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={staffForm.manageProducts}
                  onChange={(e) =>
                    setStaffForm({ ...staffForm, manageProducts: e.target.checked })
                  }
                />
                إدارة المنتجات
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={staffForm.manageOrders}
                  onChange={(e) =>
                    setStaffForm({ ...staffForm, manageOrders: e.target.checked })
                  }
                />
                إدارة الطلبات
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={staffForm.viewAnalytics}
                  onChange={(e) =>
                    setStaffForm({ ...staffForm, viewAnalytics: e.target.checked })
                  }
                />
                عرض الإحصائيات
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={() => setStaffModalOpen(false)}>
                إلغاء
              </Button>
              <Button variant="primary" type="submit" disabled={staffInviteLoading}>
                {staffInviteLoading ? 'جارٍ إرسال الدعوة...' : 'إرسال دعوة الموظف'}
              </Button>
            </div>
          </form>
        </ModalDialog>
      </div>
    );
  };

  // 9. STORE SETTINGS
  const renderReviews = () => {
    const reviewed = storeProducts
      .filter((p) => p.reviews.length > 0)
      .sort((a, b) => b.reviewCount - a.reviewCount);
    const total = reviewed.reduce((sum, p) => sum + p.reviews.length, 0);
    return (
      <div className="p-4 pb-24 space-y-4 max-w-3xl mx-auto w-full">
        <h1 className="text-base font-extrabold text-[#252A28]">مراجعات منتجاتك ({total})</h1>
        {total === 0 ? (
          <EmptyState
            title="لا توجد مراجعات بعد"
            description="عندما يقيّم المشترون منتجاتك بعد اكتمال طلباتهم ستظهر مراجعاتهم هنا ويمكنك الرد عليها."
          />
        ) : (
          reviewed.map((p) => (
            <section key={p.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#252A28]">{p.name}</h2>
                <span className="text-xs text-[#D5A64A] tabular-nums">
                  ★ {formatRating(p.rating, p.reviewCount)} ({p.reviewCount})
                </span>
              </div>
              <div className="space-y-3 divide-y divide-[#E4E7E2]">
                {p.reviews.map((rev) => (
                  <div key={rev.id} className="pt-3 first:pt-0 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#252A28]">{rev.author}</span>
                      <span className="text-[#D5A64A] tabular-nums">★ {rev.rating}</span>
                    </div>
                    <p className="text-xs text-[#78827D]">{rev.comment}</p>
                    {(rev.images ?? []).length > 0 && (
                      <div className="flex gap-1.5 flex-wrap">
                        {(rev.images ?? []).map((img) => (
                          <img
                            key={img}
                            src={img}
                            alt="صورة من المراجعة"
                            className="w-14 h-14 rounded-lg object-cover border border-[#E4E7E2]"
                            loading="lazy"
                          />
                        ))}
                      </div>
                    )}
                    <ReviewReplyForm
                      initial={rev.merchantReply ?? ''}
                      onSave={(text) => void replyToReview(p.id, rev.id, text)}
                    />
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    );
  };

  const renderAds = () => {
    return <MerchantAdsPanel storeId={currentStore?.id ?? ''} products={storeProducts} />;
  };

  const renderCoupons = () => {
    if (!currentStore) return null;
    const myCoupons = coupons.filter((c) => c.storeId === currentStore.id);
    const storeProducts = products.filter((p) => p.storeId === currentStore.id && !p.archived);

    const startEdit = (c: Coupon) => {
      setEditingCouponId(c.id);
      setCouponForm({
        code: c.code,
        discountType: c.discountType ?? 'percent',
        discountPercent: String(c.discountPercent),
        discountValue: c.discountValue != null ? String(c.discountValue) : '',
        scope: c.scope === 'product' || c.scope === 'category' ? c.scope : 'store',
        targetId: c.targetId ?? '',
        minOrderAmount: c.minOrderAmount != null ? String(c.minOrderAmount) : '',
        maxUsage: c.maxUsage ? String(c.maxUsage) : '',
        maxPerUser: c.maxPerUser != null ? String(c.maxPerUser) : '',
        startsAt: c.startsAt ?? '',
        expiresAt: c.expiresAt ?? '',
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const submit = async () => {
      if (!couponForm.code.trim()) {
        showToast('أدخل كود الكوبون', 'danger');
        return;
      }
      if (couponForm.discountType === 'percent' && !(Number(couponForm.discountPercent) > 0 && Number(couponForm.discountPercent) <= 100)) {
        showToast('نسبة الخصم يجب أن تكون بين 1 و 100', 'danger');
        return;
      }
      if (couponForm.discountType === 'fixed' && !(Number(couponForm.discountValue) > 0)) {
        showToast('أدخل قيمة خصم صحيحة بالشيكل', 'danger');
        return;
      }
      if ((couponForm.scope === 'product' || couponForm.scope === 'category') && !couponForm.targetId) {
        showToast('اختر المنتج أو التصنيف الذي يشمله الكوبون', 'danger');
        return;
      }
      setCouponSaving(true);
      const ok = await saveStoreCoupon(currentStore.id, {
        ...(editingCouponId ? { id: editingCouponId } : {}),
        code: couponForm.code.trim().toUpperCase(),
        discountType: couponForm.discountType,
        discountPercent: Number(couponForm.discountPercent) || 0,
        discountValue: couponForm.discountType === 'fixed' ? Number(couponForm.discountValue) : undefined,
        scope: couponForm.scope,
        targetId: couponForm.scope === 'store' ? undefined : couponForm.targetId || undefined,
        minOrderAmount: couponForm.minOrderAmount ? Number(couponForm.minOrderAmount) : undefined,
        maxUsage: couponForm.maxUsage ? Number(couponForm.maxUsage) : 0,
        maxPerUser: couponForm.maxPerUser ? Number(couponForm.maxPerUser) : undefined,
        startsAt: couponForm.startsAt || undefined,
        expiresAt: couponForm.expiresAt || '',
        active: true,
      });
      setCouponSaving(false);
      if (ok) {
        showToast(editingCouponId ? 'تم تحديث الكوبون' : 'تم إنشاء الكوبون', 'success');
        setCouponForm(emptyCouponForm);
        setEditingCouponId(null);
      } else {
        showToast('تعذر حفظ الكوبون، حاول مرة أخرى', 'danger');
      }
    };

    return (
      <div className="p-4 space-y-4 pb-24">
        <div>
          <h1 className="text-base font-extrabold text-[#252A28]">الكوبونات والعروض</h1>
          <p className="text-xs text-[#78827D]">كوبوناتك ممولة من متجرك: الخصم يُخصم من إجمالي طلب الزبون لديك فقط.</p>
        </div>

        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <h2 className="text-xs font-bold text-[#153D35]">{editingCouponId ? 'تعديل كوبون' : 'كوبون جديد'}</h2>
          <div className="grid grid-cols-2 gap-2">
            <TextInput
              label="الكود"
              dir="ltr"
              value={couponForm.code}
              onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value })}
              placeholder="SALE10"
            />
            <SelectInput
              label="نوع الخصم"
              value={couponForm.discountType}
              onChange={(e) => setCouponForm({ ...couponForm, discountType: e.target.value as 'percent' | 'fixed' })}
            >
              <option value="percent">نسبة مئوية %</option>
              <option value="fixed">مبلغ ثابت ₪</option>
            </SelectInput>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {couponForm.discountType === 'percent' ? (
              <TextInput
                label="النسبة (%)"
                type="number"
                placeholder="مثال: 10"
                value={couponForm.discountPercent}
                onChange={(e) => setCouponForm({ ...couponForm, discountPercent: e.target.value })}
              />
            ) : (
              <TextInput
                label="قيمة الخصم (₪)"
                type="number"
                value={couponForm.discountValue}
                onChange={(e) => setCouponForm({ ...couponForm, discountValue: e.target.value })}
              />
            )}
            <SelectInput
              label="يشمل"
              value={couponForm.scope}
              onChange={(e) => setCouponForm({ ...couponForm, scope: e.target.value as 'store' | 'product' | 'category', targetId: '' })}
            >
              <option value="store">كل منتجات المتجر</option>
              <option value="product">منتج محدد</option>
              <option value="category">تصنيف محدد</option>
            </SelectInput>
          </div>
          {couponForm.scope === 'product' && (
            <SelectInput
              label="المنتج"
              value={couponForm.targetId}
              onChange={(e) => setCouponForm({ ...couponForm, targetId: e.target.value })}
            >
              <option value="">اختر منتجاً</option>
              {storeProducts.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </SelectInput>
          )}
          {couponForm.scope === 'category' && (
            <SelectInput
              label="التصنيف"
              value={couponForm.targetId}
              onChange={(e) => setCouponForm({ ...couponForm, targetId: e.target.value })}
            >
              <option value="">اختر تصنيفاً</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </SelectInput>
          )}
          <div className="grid grid-cols-2 gap-2">
            <TextInput
              label="أقل قيمة طلب (₪، اختياري)"
              type="number"
              value={couponForm.minOrderAmount}
              onChange={(e) => setCouponForm({ ...couponForm, minOrderAmount: e.target.value })}
            />
            <TextInput
              label="عدد الاستخدامات الكلي (فارغ = بلا حد)"
              type="number"
              value={couponForm.maxUsage}
              onChange={(e) => setCouponForm({ ...couponForm, maxUsage: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <TextInput
              label="الحد لكل زبون (اختياري)"
              type="number"
              value={couponForm.maxPerUser}
              onChange={(e) => setCouponForm({ ...couponForm, maxPerUser: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-2">
              <TextInput
                label="يبدأ"
                type="date"
                value={couponForm.startsAt}
                onChange={(e) => setCouponForm({ ...couponForm, startsAt: e.target.value })}
              />
              <TextInput
                label="ينتهي"
                type="date"
                value={couponForm.expiresAt}
                onChange={(e) => setCouponForm({ ...couponForm, expiresAt: e.target.value })}
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" disabled={couponSaving} onClick={() => void submit()}>
              {couponSaving ? 'جارٍ الحفظ...' : editingCouponId ? 'حفظ التعديلات' : 'إنشاء الكوبون'}
            </Button>
            {editingCouponId && (
              <Button
                variant="outline"
                onClick={() => {
                  setEditingCouponId(null);
                  setCouponForm(emptyCouponForm);
                }}
              >
                إلغاء
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-2">
          {myCoupons.length === 0 && (
            <EmptyState title="لا توجد كوبونات بعد" description="أنشئ أول كوبون خصم لزبائنك من الأعلى." />
          )}
          {myCoupons.map((c) => (
            <div key={c.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-sm text-[#153D35] tabular-nums" dir="ltr">{c.code}</span>
                  <StatusBadge tone={c.active ? 'success' : 'danger'} label={c.active ? 'فعّال' : 'موقوف'} />
                </div>
                <span className="text-xs font-bold text-[#B54747]">
                  {c.discountType === 'fixed' ? `خصم ${c.discountValue} ₪` : `خصم ${c.discountPercent}%`}
                </span>
              </div>
              <div className="text-[11px] text-[#78827D] space-y-0.5">
                <p>
                  {c.scope === 'product' ? 'منتج محدد' : c.scope === 'category' ? 'تصنيف محدد' : 'كل منتجات المتجر'}
                  {c.minOrderAmount != null ? ` • أقل طلب ${c.minOrderAmount} ₪` : ''}
                  {c.maxUsage ? ` • الاستخدامات ${c.usageCount}/${c.maxUsage}` : ` • استخدم ${c.usageCount} مرة`}
                  {c.maxPerUser != null ? ` • ${c.maxPerUser} لكل زبون` : ''}
                </p>
                <p>
                  {c.startsAt ? `من ${c.startsAt}` : 'من الآن'}
                  {c.expiresAt ? ` حتى ${c.expiresAt}` : ' بلا تاريخ انتهاء'}
                </p>
              </div>
              <div className="flex gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={() => startEdit(c)}>تعديل</Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void saveStoreCoupon(currentStore.id, { ...c, active: !c.active })}
                >
                  {c.active ? 'إيقاف' : 'تفعيل'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-[#B54747]"
                  onClick={() => {
                    if (window.confirm(`حذف الكوبون ${c.code}؟`)) {
                      void deleteStoreCoupon(c.id).then((ok) => {
                        if (!ok) showToast('تعذر حذف الكوبون', 'danger');
                      });
                    }
                  }}
                >
                  حذف
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderSettings = () => {
    if (!currentStore) return null;
    const checkUsername = validateStoreUsername(settingsUsername, stores, currentStore.id);

    return (
      <div className="p-4 space-y-4 pb-24">
        <h1 className="text-base font-extrabold text-[#252A28]">إعدادات المتجر</h1>
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <TextInput
            label="اسم المتجر"
            value={settingsName}
            onChange={(e) => setSettingsName(e.target.value)}
          />
          <TextInput
            label="اسم المستخدم (Username)"
            dir="ltr"
            value={settingsUsername}
            onChange={(e) => setSettingsUsername(e.target.value)}
            error={checkUsername.valid ? undefined : checkUsername.error}
          />
          <TextInput
            label="رقم التواصل وواتساب"
            value={settingsPhone}
            onChange={(e) => setSettingsPhone(e.target.value)}
          />
          <TextInput
            label="ساعات العمل"
            value={settingsHours}
            onChange={(e) => setSettingsHours(e.target.value)}
          />
          <TextInput
            label="رسوم التوصيل لمدينة غزة (₪)"
            type="number"
            value={settingsDeliveryGaza}
            onChange={(e) => setSettingsDeliveryGaza(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-2">
            <TextInput
              label="الحد الأدنى للطلب (₪، اختياري)"
              type="number"
              value={settingsMinOrder}
              onChange={(e) => setSettingsMinOrder(e.target.value)}
              placeholder="بدون حد"
            />
            <TextInput
              label="توصيل مجاني فوق (₪، اختياري)"
              type="number"
              value={settingsFreeAbove}
              onChange={(e) => setSettingsFreeAbove(e.target.value)}
              placeholder="غير مفعّل"
            />
          </div>
          <TextInput
            label="سياسات المتجر والاستبدال"
            value={settingsPolicies}
            onChange={(e) => setSettingsPolicies(e.target.value)}
          />
          <label className="flex items-center justify-between p-3 rounded-xl bg-[#F6F4EE] text-xs font-semibold cursor-pointer">
            <span>تفعيل إشعارات الطلبات الفورية</span>
            <input
              type="checkbox"
              checked={settingsNotif}
              onChange={(e) => setSettingsNotif(e.target.checked)}
            />
          </label>
          <Button
            variant="primary"
            className="w-full"
            disabled={!checkUsername.valid}
            onClick={() =>
              updateStoreSettings(currentStore.id, {
                name: settingsName,
                username: checkUsername.normalized,
                phone: settingsPhone,
                workingHours: settingsHours,
                policies: settingsPolicies,
                orderNotificationsEnabled: settingsNotif,
                deliveryFees: {
                  ...currentStore.deliveryFees,
                  'مدينة غزة': Number(settingsDeliveryGaza) || 0,
                },
                minOrderAmount: settingsMinOrder ? Number(settingsMinOrder) : null,
                freeDeliveryAbove: settingsFreeAbove ? Number(settingsFreeAbove) : null,
              })
            }
          >
            حفظ الإعدادات
          </Button>
          <Button
            variant="outline"
            className="w-full text-[#B54747]"
            onClick={() => void signOut()}
          >
            تسجيل الخروج
          </Button>
        </div>
      </div>
    );
  };

  // Payment return screen: PayUnit sends the merchant back to
  // /seller/payment/pending|failed?payment_id=... and this polls the platform API.
  const renderPaymentReturn = () => {
    return <PaymentReturnPanel onGoSubscriptions={() => setMerchantScreen('subscriptions')} />;
  };

  const merchantAuthorized = Boolean(
    authProfile &&
      authProfile.status === 'active' &&
      (['merchant', 'store_owner', 'store_manager', 'store_staff'].includes(authProfile.role) || isStaffLogin)
  );

  const renderScreen = () => {
    if (!merchantAuthorized && merchantScreen !== 'auth' && merchantScreen !== 'payment-return') return renderAuth();
    if (merchantAuthorized && merchantScreen !== 'payment-return' && merchantScreen !== 'auth' && !currentStore) {
      // A signed-in merchant with no store yet: show their application's
      // review status when one exists, otherwise a way to apply - never a
      // dead end, and never to a signed-out visitor (they get renderAuth).
      const myApplication =
        applications.find((a) => a.applicantId && a.applicantId === authProfile?.id) ||
        applications.find(
          (a) => a.email && authProfile?.email && a.email.toLowerCase() === authProfile.email.toLowerCase()
        );
      if (myApplication && (myApplication.status === 'pending' || myApplication.status === 'needs_info')) {
        return renderReviewStatus();
      }
      return (
        <div className="p-4 pb-24 flex-1 flex flex-col items-center justify-center gap-4">
          <EmptyState
            title="لا يوجد متجر مرتبط بحسابك بعد"
            description="قدّم طلب إنشاء متجرك وسيراجعه فريق الإدارة، وبعد الاعتماد سيظهر متجرك هنا."
          />
          <Button variant="primary" onClick={() => setMerchantScreen('auth')}>
            تقديم طلب إنشاء متجر
          </Button>
        </div>
      );
    }
    if (merchantAuthorized && isStaffLogin && !canOpenScreen(merchantScreen) && merchantScreen !== 'auth') {
      return (
        <div className="p-4 pb-24 flex-1 flex flex-col items-center justify-center gap-4">
          <EmptyState title="لا تملك صلاحية لهذا القسم" description="تواصل مع صاحب المتجر لمنحك الصلاحية." />
          <Button variant="primary" onClick={() => setMerchantScreen('dashboard')}>
            العودة للرئيسية
          </Button>
        </div>
      );
    }
    switch (merchantScreen) {
      case 'auth':
        return renderAuth();
      case 'payment-return':
        return renderPaymentReturn();
      case 'review-status':
        return renderReviewStatus();
      case 'dashboard':
        return renderDashboard();
      case 'products':
        return renderProducts();
      case 'orders':
        return renderOrders();
      case 'analytics':
        return renderAnalytics();
      case 'reviews':
        return renderReviews();
      case 'ads':
        return renderAds();
      case 'coupons':
        return renderCoupons();
      case 'subscriptions':
        return renderSubscriptions();
      case 'staff':
        return renderStaff();
      case 'settings':
        return renderSettings();
      case 'support':
        return (
          <div className="p-4 pb-24 max-w-lg mx-auto w-full">
            <ProblemReportForm
              source="merchant"
              defaultEmail={authProfile?.email || ''}
              storeId={currentStore?.id || null}
              storeName={currentStore?.name}
            />
          </div>
        );
      default:
        return renderDashboard();
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col justify-between bg-[#F6F4EE] max-w-5xl mx-auto w-full">
      {cropRequest && (
        <ImageCropper
          file={cropRequest.file}
          aspect={cropRequest.aspect}
          title={cropRequest.title}
          onCancel={() => setCropRequest(null)}
          onSkip={() => {
            const r = cropRequest;
            setCropRequest(null);
            void doImageUpload(r.file, r.folder, r.onLoaded);
          }}
          onConfirm={(cropped) => {
            const r = cropRequest;
            setCropRequest(null);
            void doImageUpload(cropped, r.folder, r.onLoaded);
          }}
        />
      )}
      {isOffline && (
        <div className="p-3 pb-0">
          <OfflineBanner onReconnect={() => window.location.reload()} />
        </div>
      )}

      {/* Desktop Merchant Navigation Strip */}
      <div className="hidden md:flex items-center gap-1.5 px-4 pt-4 overflow-x-auto">
        {[
          { id: 'dashboard', label: 'لوحة التاجر' },
          { id: 'products', label: 'المنتجات' },
          { id: 'orders', label: 'الطلبات' },
          { id: 'analytics', label: 'الإحصائيات والرسوم البيانية' },
          { id: 'reviews', label: 'المراجعات' },
          { id: 'ads', label: 'الإعلانات' },
          { id: 'coupons', label: 'الكوبونات والعروض' },
          { id: 'subscriptions', label: 'الباقات والاشتراك' },
          { id: 'staff', label: 'فريق العمل' },
          { id: 'support', label: 'الإبلاغ عن مشكلة' },
          { id: 'settings', label: 'إعدادات المتجر' },
          ...(isStaffLogin ? [] : [{ id: 'auth', label: 'تسجيل متجر جديد' }]),
        ]
          .filter((tab) => canOpenScreen(tab.id))
          .map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMerchantScreen(tab.id as typeof merchantScreen)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              merchantScreen === tab.id
                ? 'bg-[#153D35] text-white'
                : 'bg-white border border-[#E4E7E2] text-[#252A28] hover:bg-[#E6EFEA]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1">
        {currentStore && currentStore.status === 'pending' && merchantScreen !== 'payment-return' && (
          <div className="mx-4 mt-3 rounded-2xl border border-[#D5A64A]/50 bg-[#D5A64A]/15 p-3 text-xs text-[#252A28] space-y-0.5" data-testid="pending-store-banner">
            <div className="font-extrabold text-[#7a5812]">متجرك قيد المراجعة</div>
            <p>لم تتم الموافقة على متجرك بعد، ولن يظهر في سوقنا للزبائن قبل الموافقة. يمكنك من الآن إضافة منتجاتك وإدارة كل شيء ضمن حدود الباقة المجانية.</p>
          </div>
        )}
        {currentStore && currentStore.status === 'archived' && ownStore && merchantScreen !== 'payment-return' && (
          <div className="mx-4 mt-3 rounded-2xl border border-[#B54747]/30 bg-[#B54747]/10 p-3 text-xs text-[#B54747]">
            <div className="font-extrabold">متجرك غير مفعّل حالياً</div>
            <p>لا يظهر متجرك للزبائن. تواصل مع إدارة سوقنا لمعرفة السبب.</p>
          </div>
        )}
        <PageTransition screenKey={merchantScreen}>{renderScreen()}</PageTransition>
      </div>

      {/* Add/Edit Product Modal (available directly from Dashboard & Products without page transition) */}
      {/* ModalDialog evaluates children eagerly, so the whole modal must stay
          unmounted until a store exists - otherwise a no-store account crashes. */}
      {currentStore && (
      <ModalDialog
        open={productModalOpen}
        title={editingProductId ? 'تعديل المنتج' : 'إضافة منتج جديد'}
        onClose={() => setProductModalOpen(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!prodForm.name.trim()) return;
            if (!(Number(prodForm.price) > 0)) {
              showToast('اكتب سعر المنتج قبل الحفظ', 'danger');
              return;
            }
            const variantList = prodForm.variants
              .map((v) => ({ ...v, color: v.color.trim(), size: v.size.trim() }))
              .filter((v) => v.color || v.size);
            const variantStock = variantList.reduce((n, v) => n + (Number(v.stock) || 0), 0);
            const totalStock = variantList.length > 0 ? variantStock : Number(prodForm.stock) || 0;
            const payload = {
              storeId: currentStore.id,
              categoryId: prodForm.categoryId,
              name: prodForm.name.trim(),
              description: prodForm.description.trim() || 'منتج محلي بجودة مضمونة.',
              price: Number(prodForm.price) || 0,
              compareAtPrice: prodForm.compareAtPrice
                ? Number(prodForm.compareAtPrice)
                : undefined,
              images: prodForm.images,
              sizes: prodForm.sizes
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              colors: prodForm.colors
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              stock: totalStock,
              available: totalStock > 0,
              archived: false,
              variants: variantList,
              colorImages: prodForm.colorImages,
              lowStockThreshold: prodForm.lowStockThreshold
                ? Number(prodForm.lowStockThreshold)
                : undefined,
              salePrice: prodForm.salePrice ? Number(prodForm.salePrice) : null,
              saleStartsAt: prodForm.saleStartsAt || null,
              saleEndsAt: prodForm.saleEndsAt || null,
            };
            if (editingProductId) {
              updateProduct(editingProductId, payload);
            } else {
              addProduct(payload);
            }
            setProductModalOpen(false);
          }}
          className="space-y-3"
        >
          <TextInput
            label="اسم المنتج"
            value={prodForm.name}
            onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
            placeholder="مثال: زيتون أخضر مكبوس"
            required
          />
          <SelectInput
            label="التصنيف"
            value={prodForm.categoryId}
            onChange={(e) => setProdForm({ ...prodForm, categoryId: e.target.value })}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectInput>
          <div className="grid grid-cols-3 gap-2">
            <TextInput
              label="السعر (₪)"
              type="number"
              placeholder="مثال: 25"
              value={prodForm.price}
              onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })}
              required
            />
            <TextInput
              label="قبل الخصم"
              type="number"
              value={prodForm.compareAtPrice}
              onChange={(e) => setProdForm({ ...prodForm, compareAtPrice: e.target.value })}
            />
            <TextInput
              label="المخزون"
              type="number"
              value={prodForm.stock}
              onChange={(e) => setProdForm({ ...prodForm, stock: e.target.value })}
            />
          </div>
          <div className="rounded-xl border border-[#E4E7E2] p-3 space-y-2">
            <p className="text-xs font-bold text-[#153D35]">عرض خاص بسعر مخفّض (اختياري)</p>
            <div className="grid grid-cols-3 gap-2">
              <TextInput
                label="سعر العرض (₪)"
                type="number"
                value={prodForm.salePrice}
                onChange={(e) => setProdForm({ ...prodForm, salePrice: e.target.value })}
              />
              <TextInput
                label="يبدأ"
                type="date"
                value={prodForm.saleStartsAt}
                onChange={(e) => setProdForm({ ...prodForm, saleStartsAt: e.target.value })}
              />
              <TextInput
                label="ينتهي"
                type="date"
                value={prodForm.saleEndsAt}
                onChange={(e) => setProdForm({ ...prodForm, saleEndsAt: e.target.value })}
              />
            </div>
            <p className="text-[11px] text-[#78827D]">بدون تاريخ البدء يبدأ العرض فوراً، وبدون تاريخ الانتهاء يستمر حتى تزيله.</p>
          </div>
          <TextInput
            label="الأحجام (مفصولة بفاصلة)"
            value={prodForm.sizes}
            onChange={(e) => setProdForm({ ...prodForm, sizes: e.target.value })}
          />
          <TextInput
            label="الألوان (مفصولة بفاصلة)"
            value={prodForm.colors}
            onChange={(e) => setProdForm({ ...prodForm, colors: e.target.value })}
          />
          <TextInput
            label="حد تنبيه نقص المخزون (اختياري، الافتراضي 3)"
            type="number"
            value={prodForm.lowStockThreshold}
            onChange={(e) => setProdForm({ ...prodForm, lowStockThreshold: e.target.value })}
          />

          {/* Variants: independent color x size rows with their own stock and optional price */}
          <div className="space-y-2 rounded-xl border border-[#E4E7E2] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#252A28]">متغيرات المنتج (مخزون مستقل لكل لون/مقاس)</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  className="px-2.5 py-1 rounded-lg bg-[#F6F4EE] border border-[#E4E7E2] text-[11px] font-bold cursor-pointer"
                  onClick={() => {
                    const cs = prodForm.colors.split(',').map((s) => s.trim()).filter(Boolean);
                    const ss = prodForm.sizes.split(',').map((s) => s.trim()).filter(Boolean);
                    const colors = cs.length > 0 ? cs : [''];
                    const sizes = ss.length > 0 ? ss : [''];
                    const generated: ProductVariant[] = [];
                    for (const color of colors) {
                      for (const size of sizes) {
                        if (!generated.some((g) => g.color === color && g.size === size)) {
                          generated.push({
                            id: `var-${crypto.randomUUID()}`,
                            color,
                            size,
                            stock: Number(prodForm.stock) || 0,
                          });
                        }
                      }
                    }
                    setProdForm((prev) => ({ ...prev, variants: generated }));
                  }}
                >
                  توليد من الألوان والمقاسات
                </button>
                <button
                  type="button"
                  className="px-2.5 py-1 rounded-lg bg-[#153D35] text-white text-[11px] font-bold cursor-pointer"
                  onClick={() =>
                    setProdForm((prev) => ({
                      ...prev,
                      variants: [
                        ...prev.variants,
                        { id: `var-${crypto.randomUUID()}`, color: '', size: '', stock: 0 },
                      ],
                    }))
                  }
                >
                  + متغير
                </button>
              </div>
            </div>
            {prodForm.variants.length === 0 ? (
              <p className="text-[11px] text-[#78827D]">
                بدون متغيرات يُستخدم حقل المخزون الواحد أعلاه. أضف متغيرات لتتبع المخزون لكل لون ومقاس على حدة.
              </p>
            ) : (
              <div className="space-y-2">
                {prodForm.variants.map((v, idx) => (
                  <div key={v.id} className="grid grid-cols-6 gap-1.5 items-end">
                    <input
                      className="col-span-2 h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs"
                      placeholder="اللون"
                      value={v.color}
                      onChange={(e) =>
                        setProdForm((prev) => ({
                          ...prev,
                          variants: prev.variants.map((x, i) =>
                            i === idx ? { ...x, color: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <input
                      className="h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs"
                      placeholder="المقاس"
                      value={v.size}
                      onChange={(e) =>
                        setProdForm((prev) => ({
                          ...prev,
                          variants: prev.variants.map((x, i) =>
                            i === idx ? { ...x, size: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <input
                      className="h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                      placeholder="المخزون"
                      type="number"
                      value={String(v.stock)}
                      onChange={(e) =>
                        setProdForm((prev) => ({
                          ...prev,
                          variants: prev.variants.map((x, i) =>
                            i === idx ? { ...x, stock: Number(e.target.value) || 0 } : x
                          ),
                        }))
                      }
                    />
                    <input
                      className="h-9 rounded-lg border border-[#E4E7E2] px-2 text-xs tabular-nums"
                      placeholder="سعر خاص"
                      type="number"
                      value={v.price != null ? String(v.price) : ''}
                      onChange={(e) =>
                        setProdForm((prev) => ({
                          ...prev,
                          variants: prev.variants.map((x, i) =>
                            i === idx
                              ? { ...x, price: e.target.value ? Number(e.target.value) : undefined }
                              : x
                          ),
                        }))
                      }
                    />
                    <button
                      type="button"
                      aria-label="حذف المتغير"
                      className="h-9 rounded-lg text-[#B54747] hover:bg-[#B54747]/10 cursor-pointer"
                      onClick={() =>
                        setProdForm((prev) => ({
                          ...prev,
                          variants: prev.variants.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <Trash2 className="w-3.5 h-3.5 mx-auto" />
                    </button>
                  </div>
                ))}
                <p className="text-[11px] text-[#78827D]">
                  "سعر خاص" اختياري: اتركه فارغاً ليُستخدم سعر المنتج الأساسي.
                </p>
              </div>
            )}
          </div>

          {/* Per-color images */}
          {prodForm.images.length > 0 &&
            prodForm.colors.split(',').map((s) => s.trim()).filter(Boolean).length > 0 && (
              <div className="space-y-2 rounded-xl border border-[#E4E7E2] p-3">
                <div className="text-xs font-bold text-[#252A28]">صور كل لون (تظهر عند اختيار اللون)</div>
                {prodForm.colors
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .map((color) => (
                    <div key={color} className="space-y-1">
                      <span className="text-[11px] font-bold text-[#78827D]">{color}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {prodForm.images.map((url, idx) => {
                          const selected = (prodForm.colorImages[color] ?? []).includes(url);
                          return (
                            <button
                              key={url + idx}
                              type="button"
                              onClick={() =>
                                setProdForm((prev) => {
                                  const current = prev.colorImages[color] ?? [];
                                  const next = selected
                                    ? current.filter((u) => u !== url)
                                    : [...current, url];
                                  return {
                                    ...prev,
                                    colorImages: { ...prev.colorImages, [color]: next },
                                  };
                                })
                              }
                              className={`w-11 h-11 rounded-lg overflow-hidden border-2 cursor-pointer ${
                                selected ? 'border-[#153D35]' : 'border-[#E4E7E2] opacity-50'
                              }`}
                            >
                              <ImageWithFallback
                                src={url}
                                alt={`${color} ${idx + 1}`}
                                className="w-full h-full object-cover"
                                fallbackTitle="صورة"
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                <p className="text-[11px] text-[#78827D]">اللون بدون صور محددة يعرض كل صور المنتج.</p>
              </div>
            )}

          <div className="space-y-2">
            <div className="text-xs font-bold text-[#252A28]">
              صور المنتج ({prodForm.images.length}/{planLimits.maxImagesPerProduct} حسب باقتك)
            </div>
            {prodForm.images.length === 0 && (
              <p className="text-[11px] text-[#9A6B12] bg-[#FBF3E0] rounded-lg p-2">
                أضف صورة واحدة على الأقل. المنتج بدون صورة يظهر للزبائن كمربع فارغ وتقل مبيعاته.
              </p>
            )}
            {prodForm.images.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {prodForm.images.map((url, idx) => (
                  <div key={url + idx} className="relative w-14 h-14 rounded-xl overflow-hidden border border-[#E4E7E2]">
                    <ImageWithFallback
                      src={url}
                      alt={`صورة المنتج ${idx + 1}`}
                      className="w-full h-full object-cover"
                      fallbackTitle="صورة"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setProdForm((prev) => ({ ...prev, images: prev.images.filter((_, i) => i !== idx) }))
                      }
                      className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-black/60 text-white text-[10px] leading-none cursor-pointer"
                      aria-label="إزالة الصورة"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            {prodForm.images.length < planLimits.maxImagesPerProduct ? (
              <>
                <div className="flex items-center gap-2">
                  <div className="flex-1">
                    <TextInput
                      label="رابط صورة (Cloudflare R2 CDN)"
                      dir="ltr"
                      value={prodForm.imageUrl}
                      onChange={(e) => setProdForm({ ...prodForm, imageUrl: e.target.value })}
                      placeholder="https://cdn.souqna.ps/products/..."
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!prodForm.imageUrl.trim()}
                    onClick={() =>
                      setProdForm((prev) => ({
                        ...prev,
                        images: [...prev.images, prev.imageUrl.trim()],
                        imageUrl: '',
                      }))
                    }
                  >
                    إضافة
                  </Button>
                </div>
                <label className="px-3 py-2 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] text-xs font-bold text-[#153D35] flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#E6EFEA]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingImage ? 'جاري الرفع...' : 'رفع صورة من الجهاز إلى Cloudflare R2'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    disabled={uploadingImage}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      void handleImageFileSelect(
                        f,
                        'products',
                        (url) => {
                          setProdForm((prev) =>
                            prev.images.length < planLimits.maxImagesPerProduct
                              ? { ...prev, images: [...prev.images, url] }
                              : prev
                          );
                        },
                        { aspect: 4 / 3, title: 'اضبط صورة المنتج (كما تظهر للزبون)' }
                      );
                    }}
                  />
                </label>
              </>
            ) : (
              <p className="text-[11px] text-[#78827D]">
                وصلت لحد الصور في باقتك. رقِّ الباقة لإضافة صور أكثر لكل منتج.
              </p>
            )}
          </div>
          <TextInput
            label="وصف المنتج"
            value={prodForm.description}
            onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" type="button" onClick={() => setProductModalOpen(false)}>
              إلغاء
            </Button>
            <Button variant="primary" type="submit">
              حفظ المنتج
            </Button>
          </div>
        </form>
      </ModalDialog>
      )}

      {moreMenuOpen && (
        <div className="md:hidden sticky bottom-16 z-30 px-3 pb-2">
          <div className="bg-white border border-[#E4E7E2] rounded-2xl shadow-lg divide-y divide-[#E4E7E2] overflow-hidden">
            {MOBILE_MORE_TABS.filter((tab) => canOpenScreen(tab.id)).map((tab) => {
              const Icon = tab.icon;
              const active = merchantScreen === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMerchantScreen(tab.id);
                    setMoreMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-xs text-right cursor-pointer ${
                    active ? 'text-[#153D35] font-extrabold bg-[#E6EFEA]' : 'text-[#252A28] font-semibold'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <ModalDialog open={needsPassword} title={isRecoveryPending() ? 'اختر كلمة مرور جديدة' : 'عيّن كلمة مرور حسابك'} onClose={() => undefined}>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (newPassword.length < 8) {
              showToast('كلمة المرور 8 أحرف على الأقل', 'danger');
              return;
            }
            if (newPassword !== newPasswordConfirm) {
              showToast('كلمتا المرور غير متطابقتين', 'danger');
              return;
            }
            setPasswordSaving(true);
            const res = await setOwnPassword(newPassword);
            setPasswordSaving(false);
            if (!res.ok) {
              showToast(res.error || 'تعذر حفظ كلمة المرور', 'danger');
              return;
            }
            setNewPassword('');
            setNewPasswordConfirm('');
            setNeedsPassword(false);
            showToast('تم حفظ كلمة المرور. يمكنك الدخول بها لاحقاً.', 'success');
          }}
        >
          <p className="text-xs text-[#78827D]">{isRecoveryPending() ? 'اختر كلمة مرور جديدة لحسابك.' : 'تمت دعوتك للانضمام إلى فريق المتجر. اختر كلمة مرور لتسجيل الدخول بها لاحقاً.'}</p>
          <TextInput label="كلمة المرور الجديدة" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} hint="8 أحرف على الأقل" />
          <TextInput
            label="تأكيد كلمة المرور"
            type="password"
            autoComplete="new-password"
            value={newPasswordConfirm}
            onChange={(e) => setNewPasswordConfirm(e.target.value)}
            error={newPasswordConfirm && newPassword !== newPasswordConfirm ? 'كلمتا المرور غير متطابقتين' : undefined}
          />
          <Button variant="primary" type="submit" className="w-full" disabled={passwordSaving}>
            {passwordSaving ? 'جارٍ الحفظ...' : 'حفظ كلمة المرور'}
          </Button>
        </form>
      </ModalDialog>

      <nav
        aria-label="تنقل التاجر السفلي"
        className="md:hidden sticky bottom-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E4E7E2] grid h-16 px-1"
        style={{ gridTemplateColumns: `repeat(${MOBILE_MAIN_TABS.filter((t) => canOpenScreen(t.id)).length + (MOBILE_MORE_TABS.some((t) => canOpenScreen(t.id)) ? 1 : 0)}, minmax(0, 1fr))` }}
      >
        {MOBILE_MAIN_TABS.filter((tab) => canOpenScreen(tab.id)).map((tab) => {
          const Icon = tab.icon;
          const active = merchantScreen === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMerchantScreen(tab.id);
                setMoreMenuOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${
                active ? 'text-[#153D35] font-extrabold' : 'text-[#78827D] font-medium'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
        {MOBILE_MORE_TABS.some((t) => canOpenScreen(t.id)) && (
        <button
          type="button"
          aria-expanded={moreMenuOpen}
          onClick={() => setMoreMenuOpen((open) => !open)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer ${
            moreMenuOpen || MOBILE_MORE_TABS.some((t) => t.id === merchantScreen)
              ? 'text-[#153D35] font-extrabold'
              : 'text-[#78827D] font-medium'
          }`}
        >
          <MoreHorizontal className="w-5 h-5" />
          <span>المزيد</span>
        </button>
        )}
      </nav>
    </div>
  );
}

function PaymentReturnPanel({ onGoSubscriptions }: { onGoSubscriptions: () => void }) {
  const [status, setStatus] = useState<'loading' | 'paid' | 'failed' | 'processing' | 'error'>('loading');
  const [message, setMessage] = useState<string>('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentId = params.get('payment_id') || '';
    const cancelled = window.location.pathname.includes('/failed');
    if (!paymentId) {
      setStatus('error');
      setMessage('لم يصل معرف عملية الدفع في الرابط.');
      return;
    }
    let attempts = 0;
    let timer: number | undefined;
    const poll = async () => {
      attempts += 1;
      try {
        const result = await getPlatformPaymentStatus(paymentId);
        if (result.status === 'paid') {
          setStatus('paid');
          return;
        }
        if (result.status === 'failed' || result.status === 'cancelled' || result.status === 'expired') {
          setStatus('failed');
          return;
        }
      } catch (err) {
        if (attempts > 6) {
          setStatus('error');
          setMessage(err instanceof Error ? err.message : 'تعذر التحقق من عملية الدفع.');
          return;
        }
      }
      if (attempts > 20) {
        setStatus(cancelled ? 'failed' : 'processing');
        return;
      }
      setStatus('processing');
      timer = window.setTimeout(poll, 3000);
    };
    void poll();
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  return (
    <div className="min-h-[480px] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-[#E4E7E2] rounded-2xl p-6 space-y-4 text-center">
        <StatusBadge
          tone={status === 'paid' ? 'success' : status === 'failed' || status === 'error' ? 'danger' : 'info'}
          label={
            status === 'paid'
              ? 'تم الدفع بنجاح'
              : status === 'failed'
              ? 'فشل الدفع'
              : status === 'error'
              ? 'تعذر التحقق'
              : 'جارٍ التحقق من الدفع'
          }
        />
        <p className="text-xs text-[#78827D] leading-relaxed">
          {status === 'paid'
            ? 'وصل تأكيد الدفع. يتم تفعيل الخدمة على متجرك تلقائياً.'
            : status === 'failed'
            ? 'لم تكتمل عملية الدفع. يمكنك المحاولة مرة أخرى من صفحة الاشتراكات.'
            : status === 'error'
            ? message || 'حدث خطأ غير متوقع أثناء التحقق.'
            : 'نتحقق من نتيجة الدفع، انتظر لحظات ولا تغلق الصفحة.'}
        </p>
        {status !== 'loading' && status !== 'processing' && (
          <Button variant="primary" className="w-full" onClick={onGoSubscriptions}>
            العودة إلى الاشتراكات
          </Button>
        )}
      </div>
    </div>
  );
}
