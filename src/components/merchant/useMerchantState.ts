import { useEffect, useMemo, useState } from 'react';
import { Settings } from 'lucide-react';
import { uploadMediaImage } from '../../services/cloudflareMedia';
import { useMarketplace } from '../../store/MarketplaceContext';
import { fetchStoreSalesAnalytics, type StoreSalesAnalytics } from '../../services/supabaseRepository';
import { GazaRegion, OrderStatus, PlanTier, Product, ProductVariant } from '../../types/marketplace';
import { PLAN_LIMITS, validateStoreUsername } from '../../utils/marketplace';
import { previewSubscriptionPayment, type SubscriptionPreview, fetchPlanChangeQuote, type PlanChangeQuote } from '../../services/paymentService';
import { checkUsernameAvailable, getSupabaseClient, isRecoveryPending } from '../../lib/supabaseClient';

export function useMerchantState() {

  const {
    merchantScreen,
    setMerchantScreen,
    isOffline,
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

  // Archived products stay listed (so they can be shown again) but never count toward the plan limit.
  const activeProductCount = useMemo(() => storeProducts.filter((p) => !p.archived).length, [storeProducts]);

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

  const [settingsCover, setSettingsCover] = useState(currentStore?.coverImage || '');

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
    setSettingsCover(currentStore.coverImage || '');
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



  const merchantAuthorized = Boolean(
    authProfile &&
      authProfile.status === 'active' &&
      (['merchant', 'store_owner', 'store_manager', 'store_staff'].includes(authProfile.role) || isStaffLogin)
  );

  return {
    merchantScreen,
    setMerchantScreen,
    isOffline,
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
    ownStore,
    myStaffRecord,
    currentStore,
    isStaffLogin,
    can,
    canOpenScreen,
    needsPassword,
    setNeedsPassword,
    newPassword,
    setNewPassword,
    newPasswordConfirm,
    setNewPasswordConfirm,
    passwordSaving,
    setPasswordSaving,
    confirmRemoveStaff,
    setConfirmRemoveStaff,
    storeProducts,
    activeProductCount,
    storeOrders,
    planLimits,
    moreMenuOpen,
    setMoreMenuOpen,
    authTab,
    setAuthTab,
    loginEmail,
    setLoginEmail,
    loginPassword,
    setLoginPassword,
    loginError,
    setLoginError,
    loginLoading,
    setLoginLoading,
    forgotEmail,
    setForgotEmail,
    forgotSent,
    setForgotSent,
    forgotLoading,
    setForgotLoading,
    forgotError,
    setForgotError,
    appStoreName,
    setAppStoreName,
    appOwnerName,
    setAppOwnerName,
    appUsername,
    setAppUsername,
    appEmail,
    setAppEmail,
    otpSent,
    setOtpSent,
    otpCode,
    setOtpCode,
    otpBusy,
    setOtpBusy,
    otpVerifiedEmail,
    setOtpVerifiedEmail,
    otpCooldown,
    setOtpCooldown,
    otpError,
    setOtpError,
    appPhone,
    setAppPhone,
    appRegion,
    setAppRegion,
    appDescription,
    setAppDescription,
    appPassword,
    setAppPassword,
    appPasswordConfirm,
    setAppPasswordConfirm,
    appRegisterLoading,
    setAppRegisterLoading,
    appLogoUploaded,
    setAppLogoUploaded,
    appCoverUploaded,
    setAppCoverUploaded,
    appLogoPreview,
    setAppLogoPreview,
    appCoverPreview,
    setAppCoverPreview,
    appError,
    setAppError,
    latestSubmittedAppId,
    setLatestSubmittedAppId,
    uploadingImage,
    setUploadingImage,
    doImageUpload,
    cropRequest,
    setCropRequest,
    handleImageFileSelect,
    prodQuery,
    setProdQuery,
    prodFilter,
    setProdFilter,
    productModalOpen,
    setProductModalOpen,
    editingProductId,
    setEditingProductId,
    prodForm,
    setProdForm,
    emptyProdForm,
    bulkAddOpen,
    setBulkAddOpen,
    bulkRows,
    setBulkRows,
    csvOpen,
    setCsvOpen,
    csvText,
    setCsvText,
    bulkEditMode,
    setBulkEditMode,
    bulkEdits,
    setBulkEdits,
    confirmDeleteProd,
    setConfirmDeleteProd,
    orderTab,
    setOrderTab,
    selectedOrderId,
    setSelectedOrderId,
    internalNoteDraft,
    setInternalNoteDraft,
    comparePeriod,
    setComparePeriod,
    reportRange,
    setReportRange,
    salesCur,
    setSalesCur,
    salesPrev,
    setSalesPrev,
    salesLoading,
    setSalesLoading,
    staffModalOpen,
    setStaffModalOpen,
    staffForm,
    setStaffForm,
    staffInviteLoading,
    setStaffInviteLoading,
    settingsName,
    setSettingsName,
    settingsCover,
    setSettingsCover,
    settingsUsername,
    setSettingsUsername,
    settingsPhone,
    setSettingsPhone,
    settingsHours,
    setSettingsHours,
    settingsPolicies,
    setSettingsPolicies,
    settingsDeliveryGaza,
    setSettingsDeliveryGaza,
    settingsNotif,
    setSettingsNotif,
    settingsMinOrder,
    setSettingsMinOrder,
    settingsFreeAbove,
    setSettingsFreeAbove,
    emptyCouponForm,
    couponForm,
    setCouponForm,
    editingCouponId,
    setEditingCouponId,
    couponSaving,
    setCouponSaving,
    usernameValidation,
    usernameRemoteStatus,
    setUsernameRemoteStatus,
    billingPeriod,
    setBillingPeriod,
    payingPlanId,
    setPayingPlanId,
    payRequestLoading,
    setPayRequestLoading,
    payRequest,
    setPayRequest,
    planQuotes,
    setPlanQuotes,
    inviteCodeInput,
    setInviteCodeInput,
    storeReferral,
    setStoreReferral,
    storeInviteCode,
    payPreview,
    setPayPreview,
    merchantAuthorized,
  };
}

export type MerchantCtx = ReturnType<typeof useMerchantState>;
