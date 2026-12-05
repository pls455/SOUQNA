import React, { useEffect, useRef, useState } from 'react';
import { type AdCampaignRow, fetchSupabaseAdminData, fetchSupabaseMarketplaceData, fetchAllCouponsFromSupabase, fetchMyStoreFollows, fetchMyWishlist, addToWishlistInSupabase } from '../services/supabaseRepository';
import { getSupabaseClient, getSupabaseProfile, isSupabaseConfigured, signOutSupabase, type SupabaseProfile } from '../lib/supabaseClient';
import { CURRENT_VERSION, localMarketplaceRepository, type BuyerAccountState } from '../services/marketplaceRepository';
import { DEFAULT_NOTIFICATION_PREFS, type AppNotification, type NotificationPrefs, AdminScreenId, AuditLogEntry, BuyerScreenId, CartItem, Category, ContentReport, ProblemReport, Coupon, GazaRegion, MerchantScreenId, Order, OrderComplaint, PaymentRecord, PlatformSettings, PlatformUser, Product, StaffActivityEntry, StaffMember, Store, StoreApplication, SubscriptionPlan, WorkspaceId } from '../types/marketplace';
import { reconcileCartWithProducts } from '../utils/marketplace';

export interface IntegrationStatus {
  supabaseConfigured: boolean;
  cloudflareR2Configured: boolean;
}

export function useMarketplaceCore() {

  // Initialize the portal from the URL so deep links (/admin, /merchant,
  // /seller) survive the first render before any effect runs.
  const [workspace, setWorkspace] = useState<WorkspaceId>(() => {
    if (typeof window === 'undefined') return 'buyer';
    const p = window.location.pathname;
    if (p.startsWith('/admin')) return 'admin';
    if (p.startsWith('/merchant') || p.startsWith('/seller')) return 'merchant';
    return 'buyer';
  });

  const [buyerScreen, setBuyerScreen] = useState<BuyerScreenId>('home');

  const [merchantScreen, setMerchantScreen] = useState<MerchantScreenId>('dashboard');

  const [adminScreen, setAdminScreen] = useState<AdminScreenId>('dashboard');

  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const [integrationsStatus, setIntegrationsStatus] = useState<IntegrationStatus>({
    supabaseConfigured: isSupabaseConfigured,
    cloudflareR2Configured: false,
  });


  const [selectedRegion, setSelectedRegion] = useState<GazaRegion | 'الكل'>('الكل');

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');

  const [selectedProductId, setSelectedProductId] = useState<string>('');

  const [selectedStoreId, setSelectedStoreId] = useState<string>('');

  const [checkoutStoreId, setCheckoutStoreId] = useState<string>('');

  const [activeOrderId, setActiveOrderId] = useState<string>('');

  const [initialSnap] = useState(() => localMarketplaceRepository.load());


  const [favorites, setFavorites] = useState<string[]>(initialSnap.favorites);

  const [followedStoreIds, setFollowedStoreIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('souqna_follows') || '[]') as string[];
    } catch {
      return [];
    }
  });

  const [compareIds, setCompareIds] = useState<string[]>([]);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [activeAdCampaigns, setActiveAdCampaigns] = useState<AdCampaignRow[]>([]);

  const [myReferralCode, setMyReferralCode] = useState<string | null>(null);

  const [myReferralCount, setMyReferralCount] = useState(0);

  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>({ ...DEFAULT_NOTIFICATION_PREFS });

  const [searchHistory, setSearchHistory] = useState<string[]>(initialSnap.searchHistory);

  const [cartsByStore, setCartsByStore] = useState<Record<string, CartItem[]>>(initialSnap.cartsByStore);

  const [buyerAccount, setBuyerAccount] = useState<BuyerAccountState>(initialSnap.buyerAccount);


  const [categories, setCategories] = useState<Category[]>(initialSnap.categories);

  const [stores, setStores] = useState<Store[]>(initialSnap.stores);

  const [products, setProducts] = useState<Product[]>(initialSnap.products);

  const [dataLoading, setDataLoading] = useState<boolean>(isSupabaseConfigured);

  const [orders, setOrders] = useState<Order[]>(initialSnap.orders);

  const [ratedOrderIds, setRatedOrderIds] = useState<string[]>(() => {
    try {
      return JSON.parse(window.localStorage.getItem('souqna.rated.orders') ?? '[]');
    } catch {
      return [];
    }
  });

  const [applications, setApplications] = useState<StoreApplication[]>(initialSnap.applications);

  const [selectedApplicationId, setSelectedApplicationId] = useState<string>('');

  const [activeMerchantStoreId, setActiveMerchantStoreId] = useState<string>('');

  const [plans, setPlans] = useState<SubscriptionPlan[]>(initialSnap.plans);

  const [staff, setStaff] = useState<StaffMember[]>(initialSnap.staff);

  const [staffActivity, setStaffActivity] = useState<StaffActivityEntry[]>(initialSnap.staffActivity);

  const [payments, setPayments] = useState<PaymentRecord[]>(initialSnap.payments);

  const [coupons, setCoupons] = useState<Coupon[]>(initialSnap.coupons);

  const [users, setUsers] = useState<PlatformUser[]>(initialSnap.users);

  const [reports, setReports] = useState<ContentReport[]>(initialSnap.reports);

  const [problemReports, setProblemReports] = useState<ProblemReport[]>([]);

  const [complaints, setComplaints] = useState<OrderComplaint[]>(initialSnap.complaints);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(initialSnap.auditLogs);

  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(initialSnap.platformSettings);

  const [adminAuthenticated, setAdminAuthenticated] = useState<boolean>(false);

  const [authProfile, setAuthProfile] = useState<SupabaseProfile | null>(null);

  const [authLoading, setAuthLoading] = useState(true);

  const [cartFeedbackCount, setCartFeedbackCount] = useState<number>(0);

  // Plain-language notes about cart lines changed to match live cloud data (price, stock, removed).
  const [cartNotices, setCartNotices] = useState<string[]>([]);

  const cartsRef = useRef(cartsByStore);

  cartsRef.current = cartsByStore;

  const lastCartCheckRef = useRef(0);

  const revalidateCart = (liveProducts: Product[]) => {
    lastCartCheckRef.current = Date.now();
    const result = reconcileCartWithProducts(cartsRef.current, liveProducts);
    if (!result.changed) return;
    setCartsByStore(result.carts);
    setCartNotices((prev) => Array.from(new Set([...prev, ...result.notices])));
  };

  const dismissCartNotices = () => setCartNotices([]);

  // Opening the cart or checkout re-reads live prices and stock (at most every 20 seconds).
  useEffect(() => {
    if (!isSupabaseConfigured || dataLoading) return;
    if (buyerScreen !== 'cart' && buyerScreen !== 'checkout') return;
    if (Date.now() - lastCartCheckRef.current < 20000) return;
    if (!Object.values(cartsRef.current).some((items) => items.length > 0)) return;
    lastCartCheckRef.current = Date.now();
    let active = true;
    void fetchSupabaseMarketplaceData().then((remote) => {
      if (!active || !remote) return;
      setProducts(remote.products);
      revalidateCart(remote.products);
    });
    return () => {
      active = false;
    };
  }, [buyerScreen, dataLoading]);

  const [toast, setToast] = useState<{ id: number; message: string; tone: 'success' | 'info' | 'danger' } | null>(null);


  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setAuthLoading(false);
      return;
    }
    let active = true;
    const syncAuth = async () => {
      const profile = await getSupabaseProfile();
      if (!active) return;
      setAuthProfile(profile);
      setAdminAuthenticated(Boolean(profile && ['platform_owner', 'platform_admin', 'admin'].includes(profile.role) && profile.status === 'active'));
      setAuthLoading(false);
    };
    void syncAuth();
    const { data } = client.auth.onAuthStateChange(() => {
      void syncAuth();
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);


  // Data visible to a signed-in user differs from the anonymous view (RLS), so
  // reload it when the session changes instead of waiting for a page refresh.
  const lastSessionUserRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (authLoading || !isSupabaseConfigured) return;
    const userId = authProfile?.id ?? null;
    if (userId === lastSessionUserRef.current) return;
    const isFirstSettle = lastSessionUserRef.current === null && userId === null;
    lastSessionUserRef.current = userId;
    if (isFirstSettle) return;
    let active = true;
    void fetchSupabaseMarketplaceData().then((remote) => {
      if (!active || !remote) return;
      setStores(remote.stores);
      setProducts(remote.products);
      revalidateCart(remote.products);
      setApplications(remote.applications);
      setPayments(remote.payments);
      setOrders((prev) => {
        const remoteNumbers = new Set(remote.orders.map((o) => o.orderNumber));
        const unsynced = prev.filter((o) => !remoteNumbers.has(o.orderNumber));
        return [...remote.orders, ...unsynced];
      });
      void refreshCoupons();
    });
    return () => {
      active = false;
    };
  }, [authProfile?.id, authLoading]);


  // Followed stores + wishlist sync with the account (guests stay browser-local).
  useEffect(() => {
    if (!authProfile?.id || !isSupabaseConfigured) return;
    let active = true;
    void (async () => {
      const [remoteFollows, remoteWishlist] = await Promise.all([fetchMyStoreFollows(), fetchMyWishlist()]);
      if (!active) return;
      if (remoteFollows) {
        setFollowedStoreIds((prev) => Array.from(new Set([...remoteFollows, ...prev])));
      }
      if (remoteWishlist) {
        setFavorites((prev) => {
          const localOnly = prev.filter((id) => !remoteWishlist.includes(id));
          // Carry guest favorites into the account.
          localOnly.forEach((id) => void addToWishlistInSupabase(id));
          return Array.from(new Set([...remoteWishlist, ...prev]));
        });
      }
    })();
    return () => {
      active = false;
    };
  }, [authProfile?.id]);


  // Persist guest follows locally.
  useEffect(() => {
    try {
      localStorage.setItem('souqna_follows', JSON.stringify(followedStoreIds));
    } catch {
      /* storage full or blocked */
    }
  }, [followedStoreIds]);


  // Admin-only data (users, reports, complaints, audit log) comes from the database.
  useEffect(() => {
    if (!adminAuthenticated || !isSupabaseConfigured) return;
    let active = true;
    void fetchSupabaseAdminData().then((admin) => {
      if (!active || !admin) return;
      setUsers(admin.users);
      setReports(admin.reports);
      setProblemReports(admin.problemReports);
      setComplaints(admin.complaints);
      setAuditLogs(admin.auditLogs);
      void refreshCoupons();
    });
    return () => {
      active = false;
    };
  }, [adminAuthenticated]);


  // Keep the buyer account mirror in sync with the real Supabase session:
  // a signed-in user is never a guest, and sign-out returns to guest mode.
  useEffect(() => {
    setBuyerAccount((prev) => {
      if (!authProfile) return prev.signedIn ? { ...prev, signedIn: false } : prev;
      return {
        ...prev,
        signedIn: true,
        name: authProfile.full_name || authProfile.email,
        phone: authProfile.phone || prev.phone,
      };
    });
  }, [authProfile]);


  const signOut = async () => {
    await signOutSupabase();
    setAuthProfile(null);
    setAdminAuthenticated(false);
    setAdminScreen('login');
    setMerchantScreen('auth');
    setWorkspace('buyer');
  };


  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);


  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.integrations) {
          setIntegrationsStatus({
            supabaseConfigured: Boolean(data.integrations.supabaseConfigured || isSupabaseConfigured),
            cloudflareR2Configured: Boolean(data.integrations.cloudflareR2Configured),
          });
        }
      })
      .catch(() => {
        // ignore health check error
      });

    if (isSupabaseConfigured) {
      fetchSupabaseMarketplaceData().then((remote) => {
        if (!active) return;
        setDataLoading(false);
        if (!remote) return;
        if (remote.categories.length > 0) setCategories(remote.categories);
        // Empty remote is authoritative for live data: a store/product/payment
        // deleted in the dashboard must disappear, not linger from localStorage.
        setStores(remote.stores);
        setProducts(remote.products);
        revalidateCart(remote.products);
        setApplications(remote.applications);
        setPayments(remote.payments);
        // Server orders first; keep any local order that never synced (offline).
        setOrders((prev) => {
          const remoteNumbers = new Set(remote.orders.map((o) => o.orderNumber));
          const unsynced = prev.filter((o) => !remoteNumbers.has(o.orderNumber));
          return [...remote.orders, ...unsynced];
        });
        if (remote.plans.length > 0) setPlans(remote.plans);
        if (remote.platformSettings) setPlatformSettings(remote.platformSettings);
      });
    }

    return () => {
      active = false;
    };
  }, []);


  useEffect(() => {
    localMarketplaceRepository.save({
      version: CURRENT_VERSION,
      categories,
      stores,
      products,
      orders,
      applications,
      plans,
      staff,
      staffActivity,
      payments,
      coupons,
      users,
      reports,
      complaints,
      auditLogs,
      platformSettings,
      cartsByStore,
      favorites,
      searchHistory,
      buyerAccount,
    });
  }, [
    categories,
    stores,
    products,
    orders,
    applications,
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
    cartsByStore,
    favorites,
    searchHistory,
    buyerAccount,
  ]);


  // Deep link support: /?product=<id> opens the product detail directly
  // (used by the product share button). Handled once data has loaded.
  const deepLinkHandled = React.useRef(false);

  const activatingPaymentsRef = React.useRef<Set<string>>(new Set());


  const refreshCoupons = async (): Promise<void> => {
    const fresh = await fetchAllCouponsFromSupabase();
    if (fresh) setCoupons(fresh);
  };

  return {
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
  };
}

export type MarketplaceCore = ReturnType<typeof useMarketplaceCore>;
