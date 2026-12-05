import { useEffect, useMemo, useState } from 'react';
import { useMarketplace } from '../../store/MarketplaceContext';
import { fetchAdminTeam, fetchPlatformAnalytics, type AdminTeamMember, type PlatformAnalytics } from '../../services/supabaseRepository';
import { PlanTier, Store, StoreStatus } from '../../types/marketplace';
import { Pagination } from '../ui/DesignSystemKit';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { AdminInviteCode } from './AdminParts';

export function useAdminState() {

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


  const [referralPercentDraft, setReferralPercentDraft] = useState(String(platformSettings.referralRewardPercent));

  const [referralCapDraft, setReferralCapDraft] = useState(String(platformSettings.referralMonthlyCap));

  useEffect(() => {
    setReferralPercentDraft(String(platformSettings.referralRewardPercent));
    setReferralCapDraft(String(platformSettings.referralMonthlyCap));
  }, [platformSettings.referralRewardPercent, platformSettings.referralMonthlyCap]);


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

  const [newCouponScope] = useState('ترقية الباقات');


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

  return {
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
    mobileNavOpen,
    setMobileNavOpen,
    reportDays,
    setReportDays,
    reportStoreId,
    setReportStoreId,
    reportCategoryId,
    setReportCategoryId,
    platformReport,
    setPlatformReport,
    reportLoading,
    setReportLoading,
    adminTeam,
    setAdminTeam,
    problemStatusFilter,
    setProblemStatusFilter,
    problemNotes,
    setProblemNotes,
    problemReplies,
    setProblemReplies,
    adminEmail,
    setAdminEmail,
    adminPass,
    setAdminPass,
    loginError,
    setLoginError,
    loginLoading,
    setLoginLoading,
    managerName,
    setManagerName,
    managerEmail,
    setManagerEmail,
    managerInviteLoading,
    setManagerInviteLoading,
    decisionNote,
    setDecisionNote,
    verifyOnApprove,
    setVerifyOnApprove,
    storeActionModal,
    setStoreActionModal,
    storeActionReason,
    setStoreActionReason,
    storeSearch,
    setStoreSearch,
    STORES_PAGE_SIZE,
    storeFilter,
    setStoreFilter,
    storePage,
    setStorePage,
    detailStoreId,
    setDetailStoreId,
    newCategoryName,
    setNewCategoryName,
    editingCatId,
    setEditingCatId,
    deletingCatId,
    setDeletingCatId,
    heroUploading,
    setHeroUploading,
    editingCatName,
    setEditingCatName,
    newCouponCode,
    setNewCouponCode,
    inviteCodes,
    setInviteCodes,
    newInviteCode,
    setNewInviteCode,
    newInviteUses,
    setNewInviteUses,
    newInvitePro,
    setNewInvitePro,
    newInviteBusiness,
    setNewInviteBusiness,
    newInviteUltra,
    setNewInviteUltra,
    newInviteMonths,
    setNewInviteMonths,
    referralPercentDraft,
    setReferralPercentDraft,
    referralCapDraft,
    setReferralCapDraft,
    refreshInviteCodes,
    createAdminInviteCode,
    toggleInviteCode,
    newCouponPercent,
    setNewCouponPercent,
    newCouponScope,
    editingPlan,
    setEditingPlan,
    settingsDraft,
    setSettingsDraft,
    confirmPaymentId,
    setConfirmPaymentId,
    graceDraft,
    setGraceDraft,
    discountDraft,
    setDiscountDraft,
    resetConfirmOpen,
    setResetConfirmOpen,
    storeMap,
  };
}

export type AdminCtx = ReturnType<typeof useAdminState>;
