import React, { createContext, useContext, useEffect } from 'react';
import { attributeReferralInSupabase, ensureMyReferralCodeFromSupabase, fetchActiveAdCampaignsFromSupabase, fetchMyReferralCountFromSupabase, type AdCampaignRow, fetchMyNotificationPrefsFromSupabase, fetchTeamData } from '../services/supabaseRepository';
import { isSupabaseConfigured, type SupabaseProfile } from '../lib/supabaseClient';
import { type BuyerAccountState } from '../services/marketplaceRepository';
import { DEFAULT_NOTIFICATION_PREFS, type AppNotification, type NotificationPrefs, AdminScreenId, AuditLogEntry, BuyerScreenId, CartItem, Category, ContentReport, ProblemReport, Coupon, GazaRegion, MerchantScreenId, Order, OrderComplaint, OrderStatus, PaymentRecord, PlanTier, PlatformSettings, PlatformUser, Product, StaffActivityEntry, StaffMember, Store, StoreApplication, StoreStatus, SubscriptionPlan, WorkspaceId } from '../types/marketplace';
import type { MarketplaceContextValue } from './contextValue';
import { useMarketplaceCore, type IntegrationStatus } from './useMarketplaceCore';
import { createUiActions } from './actions/uiActions';
import { createBuyerActions } from './actions/buyerActions';
import { createStoresActions } from './actions/storesActions';
import { createPlansActions } from './actions/plansActions';
import { createStaffActions } from './actions/staffActions';
import { createAdminActions } from './actions/adminActions';





const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
  const core = useMarketplaceCore();
  const {
    workspace,
    setWorkspace,
    buyerScreen,
    setBuyerScreen,
    merchantScreen,
    setMerchantScreen,
    adminScreen,
    setAdminScreen,
    isOffline,
    setIsOffline,
    integrationsStatus,
    setIntegrationsStatus,
    selectedRegion,
    setSelectedRegion,
    selectedCategoryId,
    setSelectedCategoryId,
    selectedProductId,
    setSelectedProductId,
    selectedStoreId,
    setSelectedStoreId,
    checkoutStoreId,
    setCheckoutStoreId,
    activeOrderId,
    setActiveOrderId,
    initialSnap,
    favorites,
    setFavorites,
    followedStoreIds,
    setFollowedStoreIds,
    compareIds,
    setCompareIds,
    notifications,
    setNotifications,
    activeAdCampaigns,
    setActiveAdCampaigns,
    myReferralCode,
    setMyReferralCode,
    myReferralCount,
    setMyReferralCount,
    notificationPrefs,
    setNotificationPrefs,
    searchHistory,
    setSearchHistory,
    cartsByStore,
    setCartsByStore,
    buyerAccount,
    setBuyerAccount,
    categories,
    setCategories,
    stores,
    setStores,
    products,
    setProducts,
    dataLoading,
    setDataLoading,
    orders,
    setOrders,
    ratedOrderIds,
    setRatedOrderIds,
    applications,
    setApplications,
    selectedApplicationId,
    setSelectedApplicationId,
    activeMerchantStoreId,
    setActiveMerchantStoreId,
    plans,
    setPlans,
    staff,
    setStaff,
    staffActivity,
    setStaffActivity,
    payments,
    setPayments,
    coupons,
    setCoupons,
    users,
    setUsers,
    reports,
    setReports,
    problemReports,
    setProblemReports,
    complaints,
    setComplaints,
    auditLogs,
    setAuditLogs,
    platformSettings,
    setPlatformSettings,
    adminAuthenticated,
    setAdminAuthenticated,
    authProfile,
    setAuthProfile,
    authLoading,
    setAuthLoading,
    cartFeedbackCount,
    setCartFeedbackCount,
    cartNotices,
    setCartNotices,
    cartsRef,
    lastCartCheckRef,
    revalidateCart,
    dismissCartNotices,
    toast,
    setToast,
    lastSessionUserRef,
    signOut,
    deepLinkHandled,
    activatingPaymentsRef,
    refreshCoupons,
  } = core;
  const uiActions = createUiActions(core);
  const buyerActions = createBuyerActions(core, uiActions);
  const storesActions = createStoresActions(core, uiActions);
  const plansActions = createPlansActions(core, uiActions);
  const staffActions = createStaffActions(core, uiActions);
  const adminActions = createAdminActions(core, uiActions);
  const {
    showToast,
    pushAudit,
    openProduct,
    openStore,
    startCheckoutForStore,
    openOrderTracking,
    refreshNotifications,
    recordAdEvent,
    markNotificationRead,
    setNotificationPref,
  } = uiActions;
  const {
    toggleFavorite,
    toggleFollowStore,
    toggleCompare,
    clearCompare,
    addSearchHistory,
    clearSearchHistory,
    stockLimitFor,
    addToCart,
    updateCartQty,
    removeCartItem,
    toggleBuyerSignIn,
    addBuyerAddress,
    removeBuyerAddress,
    resetDemoData,
    placeOrder,
    cancelOrderAsBuyer,
    submitStoreRating,
    addProductReview,
    reportReview,
  } = buyerActions;
  const {
    submitStoreApplication,
    reviewStoreApplication,
    updateStoreStatus,
    toggleStoreVerification,
    updateStoreSettings,
    addProduct,
    updateProduct,
    duplicateProduct,
    deleteProduct,
    updateOrderStatus,
    updateOrderInternalNote,
    toggleStoreFeatured,
    replyToReview,
  } = storesActions;
  const {
    upgradeStorePlan,
    requestPlanUpgrade,
    schedulePlanChange,
    adminActivatePlanPayment,
    adminGrantStorePlan,
    updatePlan,
  } = plansActions;
  const {
    reloadTeam,
    inviteStaff,
    toggleStaffActive,
    updateStaffPermissions,
    removeStaff,
  } = staffActions;
  const {
    addCategory,
    deleteCategory,
    moveCategory,
    toggleCategoryActive,
    toggleCouponActive,
    addCoupon,
    saveStoreCoupon,
    deleteStoreCoupon,
    resolveReport,
    replyProblemReport,
    resolveProblemReport,
    updateComplaintStatus,
    toggleUserStatus,
    renameCategoryPersist,
    renameCategory,
    updatePlatformSettings,
  } = adminActions;

  useEffect(() => {
    if (deepLinkHandled.current || products.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const pathPid = window.location.pathname.match(/^\/product\/([0-9a-f-]{36})/i)?.[1];
    const pid = params.get('product') || pathPid || null;
    const scr = params.get('screen');
    if (pid && products.some((p) => p.id === pid)) {
      deepLinkHandled.current = true;
      openProduct(pid);
      params.delete('product');
      const qs = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
    } else if (scr === 'cart') {
      deepLinkHandled.current = true;
      setBuyerScreen('cart');
      params.delete('screen');
      const qs = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products]);


  // Staff live in the database (staff_members); RLS gives an owner the whole
  // team + log and a staff login only their own row.
  useEffect(() => {
    if (authLoading || !isSupabaseConfigured) return;
    if (!authProfile) {
      setStaff([]);
      setStaffActivity([]);
      return;
    }
    let active = true;
    void fetchTeamData().then((team) => {
      if (!active || !team) return;
      setStaff(team.staff);
      setStaffActivity(team.activity);
    });
    return () => {
      active = false;
    };
  }, [authProfile?.id, authLoading]);


  useEffect(() => {
    void refreshNotifications();
  }, [refreshNotifications]);


  // Active ad campaigns drive the public "إعلان ممول" badge.
  useEffect(() => {
    void fetchActiveAdCampaignsFromSupabase().then((rows) => {
      if (rows) setActiveAdCampaigns(rows);
    });
  }, []);


  // Referral: capture ?ref= once, attribute after sign-in, load my code.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const code = new URLSearchParams(window.location.search).get('ref');
    if (code) {
      try {
        window.localStorage.setItem('souqna_ref', code);
      } catch {
        /* ignore */
      }
    }
  }, []);


  useEffect(() => {
    if (!buyerAccount.signedIn) {
      setMyReferralCode(null);
      setMyReferralCount(0);
      return;
    }
    void ensureMyReferralCodeFromSupabase().then((code) => setMyReferralCode(code));
    void fetchMyReferralCountFromSupabase().then((count) => {
      if (count !== null) setMyReferralCount(count);
    });
    let pending: string | null = null;
    try {
      pending = window.localStorage.getItem('souqna_ref');
    } catch {
      /* ignore */
    }
    if (pending) {
      void attributeReferralInSupabase(pending).then((res) => {
        if (res.ok || res.error === 'already_attributed') {
          try {
            window.localStorage.removeItem('souqna_ref');
          } catch {
            /* ignore */
          }
        }
      });
    }
  }, [buyerAccount.signedIn]);


  useEffect(() => {
    if (!buyerAccount.signedIn) {
      setNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS });
      return;
    }
    void fetchMyNotificationPrefsFromSupabase().then((prefs) => {
      if (prefs) setNotificationPrefs(prefs);
    });
  }, [buyerAccount.signedIn]);


  return (
    <MarketplaceContext.Provider
      value={{
        workspace,
        setWorkspace,
        buyerScreen,
        setBuyerScreen,
        merchantScreen,
        setMerchantScreen,
        adminScreen,
        setAdminScreen,
        isOffline,
        integrationsStatus,
        selectedRegion,
        setSelectedRegion,
        selectedCategoryId,
        setSelectedCategoryId,
        selectedProductId,
        openProduct,
        selectedStoreId,
        openStore,
        checkoutStoreId,
        startCheckoutForStore,
        activeOrderId,
        openOrderTracking,
        favorites,
        toggleFavorite,
        followedStoreIds,
        toggleFollowStore,
        compareIds,
        toggleCompare,
        clearCompare,
        searchHistory,
        addSearchHistory,
        clearSearchHistory,
        cartsByStore,
        cartFeedbackCount,
        cartNotices,
        dismissCartNotices,
        addToCart,
        updateCartQty,
        removeCartItem,
        buyerAccount,
        toggleBuyerSignIn,
        addBuyerAddress,
        removeBuyerAddress,
        categories,
        stores,
        products,
        orders,
        applications,
        selectedApplicationId,
        setSelectedApplicationId,
        activeMerchantStoreId,
        setActiveMerchantStoreId,
        plans,
        staff,
        staffActivity,
        payments,
        coupons,
        users,
        reports,
        problemReports,
        complaints,
        auditLogs,
        platformSettings,
        adminAuthenticated,
        setAdminAuthenticated,
        authProfile,
        authLoading,
        dataLoading,
        signOut,
        toast,
        showToast,
        resetDemoData,
        placeOrder,
        submitStoreApplication,
        reviewStoreApplication,
        updateStoreStatus,
        toggleStoreVerification,
        toggleStoreFeatured,
        updateStoreSettings,
        addProduct,
        updateProduct,
        duplicateProduct,
        deleteProduct,
        addProductReview,
        replyToReview,
        reportReview,
        notifications,
        unreadNotificationCount: notifications.filter((n) => !n.readAt).length,
        markNotificationRead,
        refreshNotifications,
        notificationPrefs,
        setNotificationPref,
        activeAdCampaigns,
        recordAdEvent,
        myReferralCode,
        myReferralCount,
        submitStoreRating,
        ratedOrderIds,
        updateOrderStatus,
        cancelOrderAsBuyer,
        updateOrderInternalNote,
        upgradeStorePlan,
        requestPlanUpgrade,
        schedulePlanChange,
        adminActivatePlanPayment,
        adminGrantStorePlan,
        updatePlan,
        inviteStaff,
        toggleStaffActive,
        updateStaffPermissions,
        removeStaff,
        addCategory,
        renameCategory,
        toggleCategoryActive,
        deleteCategory,
        moveCategory,
        toggleCouponActive,
        addCoupon,
        saveStoreCoupon,
        deleteStoreCoupon,
        refreshCoupons,
        resolveReport,
        replyProblemReport,
        resolveProblemReport,
        updateComplaintStatus,
        toggleUserStatus,
        updatePlatformSettings,
      }}
    >
      {children}
    </MarketplaceContext.Provider>
  );
}

export function useMarketplace() {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) throw new Error('useMarketplace must be used inside MarketplaceProvider');
  return ctx;
}
