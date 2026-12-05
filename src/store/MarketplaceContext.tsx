import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  attributeReferralInSupabase,
  ensureMyReferralCodeFromSupabase,
  fetchActiveAdCampaignsFromSupabase,
  fetchMyReferralCountFromSupabase,
  recordAdEventInSupabase,
  type AdCampaignRow,
  fetchMyNotificationPrefsFromSupabase,
  fetchMyNotificationsFromSupabase,
  markNotificationReadInSupabase,
  replyToReviewInSupabase,
  reportReviewToSupabase,
  upsertMyNotificationPrefsInSupabase,
} from '../services/supabaseRepository';
import {
  getSupabaseClient,
  getSupabaseProfile,
  inviteStoreStaff,
  isSupabaseConfigured,
  signOutSupabase,
  type SupabaseProfile,
} from '../lib/supabaseClient';
import {
  CURRENT_VERSION,
  localMarketplaceRepository,
  type BuyerAccountState,
} from '../services/marketplaceRepository';
import {
  deleteCategoryFromSupabase,
  deleteProductFromSupabase,
  fetchSupabaseAdminData,
  fetchSupabaseMarketplaceData,
  fetchTeamData,
  removeStaffFromSupabase,
  updateStaffInSupabase,
  updateComplaintStatusInSupabase,
  updateProfileStatusInSupabase,
  updateProblemReportInSupabase,
  updateReportStatusInSupabase,
  writeAuditLogToSupabase,
  fetchVariantsForProductsFromSupabase,
  insertCategoryToSupabase,
  updateCategoryInSupabase,
  insertProductToSupabase,
  insertStoreFromApplicationToSupabase,
  updateProductInSupabase,
  updateStoreApplicationStatusInSupabase,
  updateStoreRowInSupabase,
  persistOrderToSupabase,
  orderFailureMessage,
  updateStoreSettingsInSupabase,
  submitStoreRatingToSupabase,
  submitProductReviewToSupabase,
  updateOrderStatusInSupabase,
  cancelOrderByBuyerInSupabase,
  persistPlatformSettingsToSupabase,
  persistPlanToSupabase,
  persistStoreApplicationToSupabase,
  recordVisitInSupabase,
  deleteCouponFromSupabase,
  fetchAllCouponsFromSupabase,
  insertCouponToSupabase,
  updateCouponInSupabase,
  fetchMyStoreFollows,
  followStoreInSupabase,
  unfollowStoreInSupabase,
  fetchMyWishlist,
  addToWishlistInSupabase,
  removeFromWishlistInSupabase,
} from '../services/supabaseRepository';
import {
  DEFAULT_NOTIFICATION_PREFS,
  type AppNotification,
  type NotificationPrefs,
} from '../types/marketplace';
import type {
  AdminScreenId,
  AuditLogEntry,
  BuyerScreenId,
  CartItem,
  Category,
  ContentReport,
  ProblemReport,
  Coupon,
  GazaRegion,
  MerchantScreenId,
  Order,
  OrderComplaint,
  OrderStatus,
  PaymentRecord,
  PlanTier,
  PlatformSettings,
  PlatformUser,
  Product,
  StaffActivityEntry,
  StaffMember,
  Store,
  StoreApplication,
  StoreStatus,
  SubscriptionPlan,
  WorkspaceId,
} from '../types/marketplace';
import {
  addToStoreCart,
  appendOrderTimeline,
  addPlanMonth,
  addPlanMonths,
  localDateString,
  nowStamp,
  removeFromStoreCart,
  updateStoreCartQuantity,
  generateOrderNumber,
  planProductsFeature,
  reconcileCartWithProducts,
} from '../utils/marketplace';
import { requestManualPlanPayment, schedulePlanChange as schedulePlanChangeRpc } from '../services/paymentService';

interface IntegrationStatus {
  supabaseConfigured: boolean;
  cloudflareR2Configured: boolean;
}

interface MarketplaceContextValue {
  // Workspace & navigation
  workspace: WorkspaceId;
  setWorkspace: (w: WorkspaceId) => void;
  buyerScreen: BuyerScreenId;
  setBuyerScreen: (s: BuyerScreenId) => void;
  merchantScreen: MerchantScreenId;
  setMerchantScreen: (s: MerchantScreenId) => void;
  adminScreen: AdminScreenId;
  setAdminScreen: (s: AdminScreenId) => void;
  isOffline: boolean;
  integrationsStatus: IntegrationStatus;

  // Buyer selections
  selectedRegion: GazaRegion | 'الكل';
  setSelectedRegion: (r: GazaRegion | 'الكل') => void;
  selectedCategoryId: string;
  setSelectedCategoryId: (id: string) => void;
  selectedProductId: string;
  openProduct: (productId: string) => void;
  selectedStoreId: string;
  openStore: (storeId: string) => void;
  checkoutStoreId: string;
  startCheckoutForStore: (storeId: string) => void;
  activeOrderId: string;
  openOrderTracking: (orderId: string) => void;
  favorites: string[];
  toggleFavorite: (productId: string) => void;
  followedStoreIds: string[];
  toggleFollowStore: (storeId: string) => void;
  compareIds: string[];
  toggleCompare: (productId: string) => void;
  clearCompare: () => void;
  searchHistory: string[];
  addSearchHistory: (term: string) => void;
  clearSearchHistory: () => void;
  cartsByStore: Record<string, CartItem[]>;
  cartFeedbackCount: number;
  cartNotices: string[];
  dismissCartNotices: () => void;
  addToCart: (item: CartItem) => void;
  updateCartQty: (
    storeId: string,
    productId: string,
    delta: number,
    selectedSize?: string,
    selectedColor?: string
  ) => void;
  removeCartItem: (
    storeId: string,
    productId: string,
    selectedSize?: string,
    selectedColor?: string
  ) => void;
  buyerAccount: BuyerAccountState;
  toggleBuyerSignIn: (name?: string, phone?: string) => void;
  addBuyerAddress: (region: GazaRegion, address: string) => void;
  removeBuyerAddress: (id: string) => void;

  // Shared platform data
  categories: Category[];
  stores: Store[];
  products: Product[];
  orders: Order[];
  applications: StoreApplication[];
  selectedApplicationId: string;
  setSelectedApplicationId: (id: string) => void;
  activeMerchantStoreId: string;
  setActiveMerchantStoreId: (id: string) => void;
  plans: SubscriptionPlan[];
  staff: StaffMember[];
  staffActivity: StaffActivityEntry[];
  payments: PaymentRecord[];
  coupons: Coupon[];
  users: PlatformUser[];
  reports: ContentReport[];
  problemReports: ProblemReport[];
  complaints: OrderComplaint[];
  auditLogs: AuditLogEntry[];
  platformSettings: PlatformSettings;
  adminAuthenticated: boolean;
  setAdminAuthenticated: (v: boolean) => void;
  authProfile: SupabaseProfile | null;
  authLoading: boolean;
  dataLoading: boolean;
  signOut: () => Promise<void>;

  // Toast feedback
  toast: { id: number; message: string; tone: 'success' | 'info' | 'danger' } | null;
  showToast: (message: string, tone?: 'success' | 'info' | 'danger') => void;
  resetDemoData: () => void;

  // Live actions across Buyer / Merchant / Admin
  placeOrder: (payload: {
    storeId: string;
    customerName: string;
    customerPhone: string;
    region: GazaRegion;
    address: string;
    notes?: string;
    channel: 'platform' | 'whatsapp';
    deliveryFee: number | null;
    subtotal: number;
    total: number;
    /** Validated at checkout; the database re-validates and prices it. */
    couponCode?: string;
  }) => Order;

  submitStoreApplication: (app: Omit<StoreApplication, 'id' | 'status' | 'submittedAt'>, applicantId?: string | null) => StoreApplication;
  reviewStoreApplication: (
    appId: string,
    decision: 'approved' | 'rejected' | 'needs_info',
    options?: { reason?: string; verifyStore?: boolean }
  ) => Promise<void>;
  updateStoreStatus: (storeId: string, status: StoreStatus, reason: string) => void;
  toggleStoreVerification: (storeId: string) => void;
  toggleStoreFeatured: (storeId: string) => Promise<void>;
  updateStoreSettings: (storeId: string, patch: Partial<Store>) => void;

  addProduct: (product: Omit<Product, 'id' | 'views' | 'rating' | 'reviewCount' | 'createdAt' | 'reviews'>) => Product;
  updateProduct: (productId: string, patch: Partial<Product>) => void;
  duplicateProduct: (productId: string) => void;
  deleteProduct: (productId: string) => void;
  addProductReview: (
    productId: string,
    review: { author: string; rating: number; comment: string; images?: string[] }
  ) => Promise<{ ok: boolean; error?: string }>;
  replyToReview: (productId: string, reviewId: string, reply: string) => Promise<boolean>;
  reportReview: (reviewId: string, targetName: string, reason: string) => Promise<boolean>;
  notifications: AppNotification[];
  unreadNotificationCount: number;
  markNotificationRead: (notificationId: string) => void;
  refreshNotifications: () => Promise<void>;
  notificationPrefs: NotificationPrefs;
  setNotificationPref: (key: keyof NotificationPrefs, value: boolean) => void;
  /** Active ad campaigns (public). Used for the "إعلان ممول" badge. */
  activeAdCampaigns: AdCampaignRow[];
  recordAdEvent: (campaignId: string, kind: 'impression' | 'click') => void;
  myReferralCode: string | null;
  myReferralCount: number;
  submitStoreRating: (
    orderId: string,
    rating: number,
    comment: string
  ) => Promise<{ ok: boolean; error?: string }>;
  ratedOrderIds: string[];

  updateOrderStatus: (orderId: string, nextStatus: OrderStatus, actor: string, note?: string) => void;
  cancelOrderAsBuyer: (orderId: string) => Promise<boolean>;
  updateOrderInternalNote: (orderId: string, note: string) => void;

  upgradeStorePlan: (storeId: string, tier: PlanTier) => void;
  requestPlanUpgrade: (storeId: string, tier: PlanTier, inviteCode?: string, billingPeriod?: 'monthly' | 'yearly') => Promise<{ paymentId: string; amount: number; kind: 'new' | 'renewal' | 'upgrade'; billingPeriod: 'monthly' | 'yearly' } | null>;
  schedulePlanChange: (storeId: string, tier: PlanTier | null) => Promise<boolean>;
  adminActivatePlanPayment: (paymentId: string) => Promise<void>;
  /** Admin: grant a plan to a store directly (free never expires; paid gets `months` from today). */
  adminGrantStorePlan: (storeId: string, plan: PlanTier, months: number) => Promise<boolean>;
  updatePlan: (planId: PlanTier, patch: Partial<SubscriptionPlan>) => void;
  /** Invites a staff member (server sends the email) and reloads the team. Returns an error message or null. */
  inviteStaff: (member: Omit<StaffMember, 'id' | 'lastActivity' | 'userId' | 'active'>) => Promise<string | null>;
  toggleStaffActive: (staffId: string) => void;
  updateStaffPermissions: (staffId: string, permissions: StaffMember['permissions']) => void;
  removeStaff: (staffId: string) => void;

  addCategory: (name: string) => void;
  renameCategory: (catId: string, name: string) => void;
  toggleCategoryActive: (catId: string) => void;
  deleteCategory: (catId: string) => void;
  moveCategory: (catId: string, direction: 'up' | 'down') => void;
  toggleCouponActive: (couponId: string) => void;
  addCoupon: (code: string, discountPercent: number, scope: string) => void;
  saveStoreCoupon: (
    storeId: string,
    coupon: Omit<Coupon, 'id' | 'usageCount' | 'storeId'> & { id?: string }
  ) => Promise<boolean>;
  deleteStoreCoupon: (couponId: string) => Promise<boolean>;
  refreshCoupons: () => Promise<void>;
  resolveReport: (reportId: string, status: 'resolved' | 'dismissed') => void;
  replyProblemReport: (reportId: string, replyText: string) => void;
  resolveProblemReport: (reportId: string, status: ProblemReport['status'], adminNote?: string) => void;
  updateComplaintStatus: (complaintId: string, status: OrderComplaint['status']) => void;
  toggleUserStatus: (userId: string) => void;
  updatePlatformSettings: (patch: Partial<PlatformSettings>) => Promise<void>;
}

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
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

  const showToast = (message: string, tone: 'success' | 'info' | 'danger' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3200);
  };

  const pushAudit = (
    action: string,
    target: string,
    details: string,
    severity: AuditLogEntry['severity'] = 'info'
  ) => {
    if (isSupabaseConfigured && adminAuthenticated) {
      void writeAuditLogToSupabase(action, target, details, severity);
    }
    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        actor: authProfile?.full_name || authProfile?.email || 'مدير المنصة',
        action,
        target,
        details,
        severity,
        timestamp: nowStamp(),
      },
      ...prev,
    ]);
  };

  // Deep link support: /?product=<id> opens the product detail directly
  // (used by the product share button). Handled once data has loaded.
  const deepLinkHandled = React.useRef(false);
  const activatingPaymentsRef = React.useRef<Set<string>>(new Set());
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

  const openProduct = (productId: string) => {
    setSelectedProductId(productId);
    recordVisitInSupabase('product', productId);
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('souqna_recently_viewed');
        const ids: string[] = raw ? (JSON.parse(raw) as string[]) : [];
        const next = [productId, ...ids.filter((id) => id !== productId)].slice(0, 12);
        window.localStorage.setItem('souqna_recently_viewed', JSON.stringify(next));
      } catch {
        /* ignore storage errors */
      }
    }
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, views: p.views + 1 } : p))
    );
    setBuyerScreen('product');
  };

  const openStore = (storeId: string) => {
    setSelectedStoreId(storeId);
    recordVisitInSupabase('store', storeId);
    setStores((prev) =>
      prev.map((s) => (s.id === storeId ? { ...s, views: s.views + 1 } : s))
    );
    setBuyerScreen('store');
    const username = stores.find((s) => s.id === storeId)?.username;
    if (username && typeof window !== 'undefined' && window.location.pathname !== `/store/${username}`) {
      window.history.pushState({}, '', `/store/${username}`);
    }
  };

  const startCheckoutForStore = (storeId: string) => {
    setCheckoutStoreId(storeId);
    setBuyerScreen('checkout');
  };

  const openOrderTracking = (orderId: string) => {
    setActiveOrderId(orderId);
    setBuyerScreen('order-tracking');
  };

  const toggleFavorite = (productId: string) => {
    const wasFavorite = favorites.includes(productId);
    if (authProfile?.id) {
      void (wasFavorite ? removeFromWishlistInSupabase(productId) : addToWishlistInSupabase(productId));
    }
    setFavorites((prev) => {
      const exists = prev.includes(productId);
      showToast(exists ? 'تمت الإزالة من المفضلة' : 'تمت الإضافة إلى المفضلة', 'info');
      return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
    });
  };

  const toggleFollowStore = (storeId: string) => {
    const wasFollowing = followedStoreIds.includes(storeId);
    setFollowedStoreIds((prev) =>
      wasFollowing ? prev.filter((id) => id !== storeId) : [...prev, storeId]
    );
    setStores((prev) =>
      prev.map((st) =>
        st.id === storeId
          ? { ...st, followersCount: Math.max(0, (st.followersCount ?? 0) + (wasFollowing ? -1 : 1)) }
          : st
      )
    );
    showToast(wasFollowing ? 'ألغيت متابعة المتجر' : 'أصبحت تتابع هذا المتجر', 'info');
    if (authProfile?.id) {
      void (wasFollowing ? unfollowStoreInSupabase(storeId) : followStoreInSupabase(storeId));
    }
  };

  const toggleCompare = (productId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 3) {
        showToast('يمكن مقارنة 3 منتجات كحد أقصى', 'info');
        return prev;
      }
      return [...prev, productId];
    });
  };

  const clearCompare = () => setCompareIds([]);

  const addSearchHistory = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setSearchHistory((prev) => [clean, ...prev.filter((t) => t !== clean)].slice(0, 6));
  };

  const clearSearchHistory = () => setSearchHistory([]);

  // Display-side guard only: the database refuses orders above the real stock.
  const stockLimitFor = (storeId: string, productId: string, extra: number): number | null => {
    const product = products.find((p) => p.id === productId);
    if (!product) return null;
    const inCart = (cartsByStore[storeId] ?? [])
      .filter((i) => i.productId === productId)
      .reduce((sum, i) => sum + i.quantity, 0);
    return inCart + extra > product.stock ? Math.max(0, product.stock - inCart) : null;
  };

  const addToCart = (item: CartItem) => {
    const room = stockLimitFor(item.storeId, item.productId, item.quantity);
    if (room !== null) {
      showToast(room > 0 ? `المتوفر ${room} قطعة فقط من هذا المنتج` : 'وصلت للكمية المتوفرة من هذا المنتج', 'info');
      return;
    }
    setCartsByStore((prev) => addToStoreCart(prev, item));
    setCartFeedbackCount((c) => c + 1);
    showToast(`تمت إضافة "${item.name}" إلى سلة المتجر`, 'success');
  };

  const updateCartQty = (
    storeId: string,
    productId: string,
    delta: number,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    if (delta > 0 && stockLimitFor(storeId, productId, delta) !== null) {
      showToast('وصلت للكمية المتوفرة من هذا المنتج', 'info');
      return;
    }
    setCartsByStore((prev) =>
      updateStoreCartQuantity(prev, storeId, productId, delta, selectedSize, selectedColor)
    );
  };

  const removeCartItem = (
    storeId: string,
    productId: string,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    setCartsByStore((prev) =>
      removeFromStoreCart(prev, storeId, productId, selectedSize, selectedColor)
    );
    showToast('تم حذف المنتج من السلة', 'info');
  };

  const toggleBuyerSignIn = (name?: string, phone?: string) => {
    setBuyerAccount((prev) => ({
      ...prev,
      signedIn: !prev.signedIn,
      name: name ?? (prev.signedIn ? 'زائر كريم' : 'مستخدم سوقنا'),
      phone: phone ?? prev.phone,
    }));
  };

  const addBuyerAddress = (region: GazaRegion, address: string) => {
    if (!address.trim()) return;
    setBuyerAccount((prev) => ({
      ...prev,
      addresses: [
        ...prev.addresses,
        { id: `addr-${Date.now()}`, region, address: address.trim() },
      ],
    }));
    showToast('تم حفظ العنوان الجديد', 'success');
  };

  const removeBuyerAddress = (id: string) => {
    setBuyerAccount((prev) => ({
      ...prev,
      addresses: prev.addresses.filter((a) => a.id !== id),
    }));
    showToast('تم حذف العنوان', 'info');
  };

  const resetDemoData = () => {
    const fresh = localMarketplaceRepository.reset();
    setCategories(fresh.categories);
    setStores(fresh.stores);
    setProducts(fresh.products);
    setOrders(fresh.orders);
    setApplications(fresh.applications);
    setPlans(fresh.plans);
    setStaff(fresh.staff);
    setStaffActivity(fresh.staffActivity);
    setPayments(fresh.payments);
    setCoupons(fresh.coupons);
    setUsers(fresh.users);
    setReports(fresh.reports);
    setComplaints(fresh.complaints);
    setAuditLogs(fresh.auditLogs);
    setPlatformSettings(fresh.platformSettings);
    setCartsByStore(fresh.cartsByStore);
    setFavorites(fresh.favorites);
    setSearchHistory(fresh.searchHistory);
    setBuyerAccount(fresh.buyerAccount);
    showToast('تمت إعادة تهيئة البيانات الافتراضية', 'info');
  };

  const placeOrder: MarketplaceContextValue['placeOrder'] = (payload) => {
    const store = stores.find((s) => s.id === payload.storeId);
    const items = cartsByStore[payload.storeId] ?? [];
    // Random number (not derived from the orders this device can see, which made
    // different guests generate the same number). A rare clash is retried below.
    const newNumber = generateOrderNumber();
    const newOrder: Order = {
      id: `ord-${crypto.randomUUID()}`,
      orderNumber: newNumber,
      storeId: payload.storeId,
      storeName: store?.name ?? 'متجر',
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      region: payload.region,
      address: payload.address,
      notes: payload.notes,
      channel: payload.channel,
      couponCode: payload.couponCode,
      isGuest: !authProfile,
      placedHere: true,
      items,
      subtotal: payload.subtotal,
      deliveryFee: payload.deliveryFee,
      total: payload.total,
      status: 'new',
      timeline: [
        {
          status: 'new',
          label: 'طلب جديد',
          timestamp: nowStamp(),
          note:
            payload.channel === 'whatsapp'
              ? 'تم إرسال الطلب عبر واتساب'
              : 'تم إرسال الطلب عبر منصة سوقنا',
          actor: buyerAccount.signedIn ? buyerAccount.name : 'المشتري (ضيف)',
        },
      ],
      createdAt: new Date().toISOString(),
    };

    setOrders((prev) => [newOrder, ...prev]);
    void (async () => {
      let current = newOrder;
      let failure: { reason?: string; productName?: string } = {};
      // One request id for every retry of this checkout, so it can never be saved twice.
      const requestId = crypto.randomUUID();
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const result = await persistOrderToSupabase(current, authProfile?.id ?? null, requestId);
        if (result.ok) {
          // Keep the on-screen stock in step with the database deduction.
          setProducts((prev) =>
            prev.map((p) => {
              const sold = items.filter((i) => i.productId === p.id).reduce((n, i) => n + i.quantity, 0);
              if (!sold) return p;
              if (p.variants.length > 0) {
                return {
                  ...p,
                  variants: p.variants.map((v) => {
                    const vSold = items
                      .filter((i) => i.productId === p.id && i.variantId === v.id)
                      .reduce((n, i) => n + i.quantity, 0);
                    return vSold ? { ...v, stock: Math.max(0, v.stock - vSold) } : v;
                  }),
                };
              }
              return { ...p, stock: Math.max(0, p.stock - sold) };
            })
          );
          return;
        }
        failure = result;
        if (!result.duplicate) break;
        const previous = current;
        current = { ...current, orderNumber: generateOrderNumber() };
        setOrders((prev) => prev.map((o) => (o.id === previous.id ? current : o)));
      }
      if (!isSupabaseConfigured) return;
      // Never leave the customer believing an unsaved order went through.
      setOrders((prev) => prev.filter((o) => o.id !== newOrder.id));
      setCartsByStore((prev) => ({ ...prev, [payload.storeId]: items }));
      setBuyerScreen('checkout');
      showToast(orderFailureMessage(failure), 'danger');
    })();
    setCartsByStore((prev) => {
      const { [payload.storeId]: _, ...rest } = prev;
      return rest;
    });
    setActiveOrderId(newOrder.id);
    setBuyerScreen('order-tracking');
    showToast(`تم تأكيد طلبك بنجاح (${newOrder.orderNumber})`, 'success');
    return newOrder;
  };

  const submitStoreApplication: MarketplaceContextValue['submitStoreApplication'] = (app, applicantId) => {
    const created: StoreApplication = {
      ...app,
      id: `app-${Date.now()}`,
      status: 'pending',
      submittedAt: nowStamp(),
    };
    setApplications((prev) => [created, ...prev]);
    setSelectedApplicationId(created.id);
    // The database creates the merchant's pending store with the application.
    // Reload so the merchant can enter their dashboard right away.
    void persistStoreApplicationToSupabase(created, applicantId ?? authProfile?.id ?? null).then(async (ok) => {
      if (!ok) return;
      const remote = await fetchSupabaseMarketplaceData();
      if (!remote) return;
      setStores(remote.stores);
      setProducts(remote.products);
      setApplications(remote.applications);
    });
    showToast('تم إرسال طلب إنشاء المتجر للمراجعة الإدارية', 'success');
    return created;
  };

  const reviewStoreApplication: MarketplaceContextValue['reviewStoreApplication'] = async (
    appId,
    decision,
    options
  ) => {
    const targetApp = applications.find((a) => a.id === appId);
    if (!targetApp) return;

    setApplications((prev) =>
      prev.map((a) =>
        a.id === appId
          ? {
              ...a,
              status: decision,
              rejectionReason: decision === 'rejected' ? options?.reason : a.rejectionReason,
              infoRequestNote: decision === 'needs_info' ? options?.reason : a.infoRequestNote,
            }
          : a
      )
    );
    await updateStoreApplicationStatusInSupabase(appId, decision, options?.reason);
    // Email the applicant about the decision (best effort, never blocks the admin).
    if (isSupabaseConfigured) {
      void (async () => {
        try {
          const { data } = (await getSupabaseClient()?.auth.getSession()) || { data: null };
          const token = data?.session?.access_token;
          if (!token) return;
          await fetch('/api/application-decision', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ applicationId: appId }),
          });
        } catch {
          /* email is best effort */
        }
      })();
    }

    if (decision === 'approved') {
      const existing = stores.find(
        (s) => s.username.toLowerCase() === targetApp.username.toLowerCase()
      );
      if (existing && existing.status === 'pending') {
        // The store was created pending when the merchant applied; approving
        // the application publishes it (and applies the verified badge choice).
        const verified = Boolean(options?.verifyStore);
        const okUpdate = await updateStoreRowInSupabase(existing.id, { status: 'approved', verified });
        if (isSupabaseConfigured && !okUpdate) {
          showToast('تعذر اعتماد المتجر في قاعدة البيانات — حاول مرة أخرى', 'danger');
          return;
        }
        setStores((prev) =>
          prev.map((s) => (s.id === existing.id ? { ...s, status: 'approved', verified } : s))
        );
      }
      if (!existing) {
        const start = localDateString();
        const end = addPlanMonth(start);
        const newStore: Store = {
          id: `store-${Date.now()}`,
          name: targetApp.storeName,
          username: targetApp.username,
          ownerName: targetApp.ownerName,
          email: targetApp.email,
          phone: targetApp.phone,
          whatsapp: targetApp.whatsapp,
          region: targetApp.region,
          description: targetApp.description,
          coverImage: targetApp.coverUrl || '',
          logoText: targetApp.storeName.trim().slice(0, 1) || 'م',
          verified: Boolean(options?.verifyStore),
          featured: false,
          status: 'approved',
          rating: 0,
          reviewCount: 0,
          workingHours: 'السبت - الخميس: 9:00 صباحاً - 6:00 مساءً',
          plan: 'free',
          planStartDate: start,
          planEndDate: end,
          deliveryFees: { [targetApp.region]: 10 },
          policies: 'الدفع بالتنسيق المباشر مع المتجر عند الاستلام.',
          orderNotificationsEnabled: true,
          views: 0,
          createdAt: new Date().toISOString(),
        };
        const remoteId = await insertStoreFromApplicationToSupabase(
          targetApp,
          newStore.verified
        );
        if (isSupabaseConfigured && !remoteId) {
          showToast('تعذر حفظ المتجر في قاعدة البيانات — حاول مرة أخرى', 'danger');
          return;
        }
        setStores((prev) => [{ ...newStore, id: remoteId || newStore.id }, ...prev]);
      }
      pushAudit(
        'اعتماد طلب إنشاء متجر',
        `${targetApp.storeName} (@${targetApp.username})`,
        options?.verifyStore ? 'تم الاعتماد مع منح شارة التوثيق.' : 'تم الاعتماد كمتجر غير موثق مبدئياً.',
        'info'
      );
      showToast(`تم اعتماد متجر "${targetApp.storeName}" بنجاح`, 'success');
    } else if (decision === 'rejected') {
      const pendingStore = stores.find(
        (s) => s.username.toLowerCase() === targetApp.username.toLowerCase() && s.status === 'pending'
      );
      if (pendingStore) {
        await updateStoreRowInSupabase(pendingStore.id, { status: 'archived' });
        setStores((prev) => prev.map((s) => (s.id === pendingStore.id ? { ...s, status: 'archived' } : s)));
      }
      pushAudit(
        'رفض طلب إنشاء متجر',
        `${targetApp.storeName} (@${targetApp.username})`,
        options?.reason || 'بيانات غير مكتملة',
        'danger'
      );
      showToast('تم رفض الطلب وتسجيل السبب', 'danger');
    } else {
      pushAudit(
        'طلب استكمال بيانات متجر',
        `${targetApp.storeName} (@${targetApp.username})`,
        options?.reason || 'مستندات إضافية مطلوبة',
        'warning'
      );
      showToast('تم إرسال طلب استكمال البيانات للتاجر', 'info');
    }
  };

  const updateStoreStatus = (storeId: string, status: StoreStatus, reason: string) => {
    const target = stores.find((s) => s.id === storeId);
    setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, status } : s)));
    void updateStoreRowInSupabase(storeId, { status });
    if (target) {
      const actionMap: Record<StoreStatus, string> = {
        pending: 'إعادة المتجر لقيد المراجعة',
        approved: 'إعادة تفعيل متجر',
        suspended: 'إيقاف متجر',
        archived: 'أرشفة متجر',
      };
      pushAudit(
        actionMap[status],
        `${target.name} (@${target.username})`,
        reason,
        status === 'approved' ? 'info' : 'danger'
      );
    }
    showToast('تم تحديث حالة المتجر بنجاح', status === 'approved' ? 'success' : 'danger');
  };

  const toggleStoreVerification = (storeId: string) => {
    const target = stores.find((s) => s.id === storeId);
    if (!target) return;
    const next = !target.verified;
    setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, verified: next } : s)));
    void updateStoreRowInSupabase(storeId, { verified: next });
    pushAudit(
      next ? 'توثيق متجر' : 'إلغاء توثيق متجر',
      `${target.name} (@${target.username})`,
      next ? 'منح شارة التوثيق الرسمية' : 'إزالة شارة التوثيق',
      next ? 'info' : 'warning'
    );
    showToast(next ? 'تم توثيق المتجر' : 'تم إلغاء توثيق المتجر', 'info');
  };

  const updateStoreSettings = (storeId: string, patch: Partial<Store>) => {
    void (async () => {
      const result = await updateStoreSettingsInSupabase(storeId, patch);
      if (isSupabaseConfigured && !result.ok) {
        showToast(
          result.duplicateUsername ? 'اسم المستخدم مستخدم من متجر آخر، اختر اسماً مختلفاً' : 'تعذر حفظ الإعدادات، حاول مرة أخرى',
          'danger'
        );
        return;
      }
      setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, ...patch } : s)));
      showToast('تم حفظ إعدادات المتجر', 'success');
    })();
  };

  const addProduct: MarketplaceContextValue['addProduct'] = (product) => {
    const created: Product = {
      ...product,
      id: `prod-${crypto.randomUUID()}`,
      views: 0,
      rating: 0,
      reviewCount: 0,
      createdAt: new Date().toISOString(),
      reviews: [],
    };
    void insertProductToSupabase(created).then(async (remoteId) => {
      if (remoteId) {
        let realVariants = created.variants;
        if (created.variants.length > 0) {
          // Swap the optimistic variant ids for the database ids, or orders against them fail.
          const fetched = await fetchVariantsForProductsFromSupabase([remoteId]);
          realVariants = fetched?.get(remoteId) ?? created.variants;
        }
        setProducts((prev) =>
          prev.map((p) => (p.id === created.id ? { ...p, id: remoteId, variants: realVariants } : p))
        );
      } else if (isSupabaseConfigured) {
        // Roll the optimistic insert back: a product that only exists locally
        // disappears on reload and the merchant would never know why.
        setProducts((prev) => prev.filter((p) => p.id !== created.id));
        showToast('تعذر حفظ المنتج في قاعدة البيانات — حاول مرة أخرى', 'danger');
      }
    });
    setProducts((prev) => [created, ...prev]);
    showToast(`تمت إضافة المنتج "${created.name}"`, 'success');
    return created;
  };

  const updateProduct = (productId: string, patch: Partial<Product>) => {
    setProducts((prev) => prev.map((p) => (p.id === productId ? { ...p, ...patch } : p)));
    void (async () => {
      const ok = await updateProductInSupabase(productId, patch);
      if (ok && patch.variants !== undefined) {
        // Same id swap as addProduct: upserted variants come back with database ids.
        const fetched = await fetchVariantsForProductsFromSupabase([productId]);
        const realVariants = fetched?.get(productId);
        if (realVariants) {
          setProducts((prev) =>
            prev.map((p) => (p.id === productId ? { ...p, variants: realVariants } : p))
          );
        }
      }
    })();
    showToast('تم تحديث بيانات المنتج', 'success');
  };

  const duplicateProduct = (productId: string) => {
    const original = products.find((p) => p.id === productId);
    if (!original) return;
    const copy: Product = {
      ...original,
      id: `prod-${crypto.randomUUID()}`,
      name: `${original.name} (نسخة)`,
      views: 0,
      createdAt: new Date().toISOString(),
    };
    void insertProductToSupabase(copy).then((remoteId) => {
      if (remoteId) {
        setProducts((prev) => prev.map((p) => (p.id === copy.id ? { ...p, id: remoteId } : p)));
      }
    });
    setProducts((prev) => [copy, ...prev]);
    showToast('تم نسخ المنتج بنجاح', 'success');
  };

  const deleteProduct = (productId: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    void deleteProductFromSupabase(productId);
    showToast('تم حذف المنتج', 'danger');
  };

  const updateOrderStatus = (
    orderId: string,
    nextStatus: OrderStatus,
    actor: string,
    note?: string
  ) => {
    const target = orders.find((o) => o.id === orderId);
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? appendOrderTimeline(o, nextStatus, actor, note, nowStamp()) : o
      )
    );
    if (target) {
      const updated = appendOrderTimeline(target, nextStatus, actor, note, nowStamp());
      void updateOrderStatusInSupabase(target.orderNumber, nextStatus, updated.timeline);
    }
    showToast('تم تحديث حالة الطلب وتسجيلها في التسلسل الزمني', 'success');
  };

  // Customer cancel: saved on the server first (it checks order number + phone and that the
  // order is still new); the screen only shows "cancelled" once the server accepted it.
  const cancelOrderAsBuyer = async (orderId: string): Promise<boolean> => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return false;
    const stamp = nowStamp();
    const res = await cancelOrderByBuyerInSupabase(target.orderNumber, target.customerPhone || '', stamp);
    if (!res.ok) {
      showToast(
        res.error === 'not_new'
          ? 'لا يمكن إلغاء الطلب لأن المتجر بدأ التعامل معه. تواصل مع المتجر.'
          : 'تعذر إلغاء الطلب. حاول مرة أخرى أو تواصل مع المتجر.',
        'danger'
      );
      return false;
    }
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? appendOrderTimeline(o, 'cancelled', 'المشتري', 'تم إلغاء الطلب من المشتري قبل التجهيز', stamp) : o
      )
    );
    showToast('تم إلغاء الطلب', 'success');
    return true;
  };

  const updateOrderInternalNote = (orderId: string, note: string) => {
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, internalNote: note } : o)));
    showToast('تم حفظ الملاحظة الداخلية', 'info');
  };

  const upgradeStorePlan = async (storeId: string, tier: PlanTier) => {
    const store = stores.find((s) => s.id === storeId);
    const planObj = plans.find((p) => p.id === tier);
    if (!store || !planObj) return;
    if (tier === 'free') {
      setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, plan: tier } : s)));
      showToast('تم تحويل المتجر إلى الخطة المجانية', 'info');
      return;
    }
    // Payments are WhatsApp only: the paid-plan flow lives on the subscriptions screen
    // (requestPlanUpgrade), so this entry point never starts an online payment.
    showToast('اختر الباقة من صفحة الاشتراكات وأكمل الدفع عبر واتساب', 'info');
  };

  // Manual (WhatsApp) plan payment: creates a pending payment and leaves
  // activation to the admin after payment is coordinated over WhatsApp.
  const requestPlanUpgrade: MarketplaceContextValue['requestPlanUpgrade'] = async (storeId, tier, inviteCode, billingPeriod = 'monthly') => {
    const store = stores.find((s) => s.id === storeId);
    const planObj = plans.find((p) => p.id === tier);
    if (!store || !planObj) return null;
    if (tier === 'free') return null;
    try {
      const res = await requestManualPlanPayment(storeId, tier, inviteCode, billingPeriod);
      const kind = res.kind || 'new';
      const period = res.billingPeriod || billingPeriod;
      setPayments((prev) => [
        {
          id: res.paymentId,
          storeId,
          storeName: store.name,
          type: 'subscription',
          description: `${kind === 'upgrade' ? 'ترقية إلى' : 'طلب اشتراك'} ${planObj.name} ${period === 'yearly' ? 'سنوي' : 'شهري'} عبر واتساب`,
          amount: res.amount,
          status: 'pending',
          activated: false,
          planId: tier,
          billingPeriod: period,
          paymentKind: kind,
          baseAmount: res.baseAmount,
          discountPercent: res.discountPercent,
          discountSource: res.discountSource,
          date: new Date().toISOString().slice(0, 10),
        },
        ...prev,
      ]);
      return { paymentId: res.paymentId, amount: res.amount, kind, billingPeriod: period };
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر تسجيل طلب الدفع', 'danger');
      return null;
    }
  };

  // Lower plan (or free) takes effect when the running period ends; no refund.
  const schedulePlanChange: MarketplaceContextValue['schedulePlanChange'] = async (storeId, tier) => {
    const result = await schedulePlanChangeRpc(storeId, tier);
    if (!result.ok) {
      showToast('تعذر جدولة تغيير الباقة. حاول مجدداً.', 'danger');
      return false;
    }
    setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, nextPlan: tier ?? undefined } : s)));
    showToast(tier ? 'تمت جدولة التغيير عند نهاية الاشتراك الحالي' : 'أُلغي التغيير المجدول', 'success');
    return true;
  };

  // Admin: mark a subscription payment paid and activate the store's plan.
  const adminActivatePlanPayment: MarketplaceContextValue['adminActivatePlanPayment'] = async (paymentId) => {
    const payment = payments.find((p) => p.id === paymentId);
    if (!payment || payment.status === 'paid') return;
    // A double tap must not extend the subscription twice.
    if (activatingPaymentsRef.current.has(paymentId)) return;
    activatingPaymentsRef.current.add(paymentId);
    try {
    let activatedDates: { plan_start_date: string; plan_end_date: string } | null = null;
    let planId = payment.planId
      || (/subscription (pro|business|ultra)/i.exec(payment.description)?.[1] as PlanTier | undefined);
    const client = getSupabaseClient();
    if (client && isSupabaseConfigured) {
      // One server call activates the plan, consumes the discount (invite code,
      // invite months or referral reward), marks the payment paid and grants the
      // inviter's reward. Nothing is half-applied if any step fails.
      const { data: dates, error: activateError } = await client.rpc('admin_activate_payment', {
        p_payment_id: paymentId,
      });
      if (activateError) {
        showToast(`تعذر تفعيل الدفعة: ${activateError.message}`, 'danger');
        return;
      }
      activatedDates = (dates as { plan_start_date?: string; plan_end_date?: string } | null)?.plan_start_date
        ? (dates as { plan_start_date: string; plan_end_date: string })
        : null;
    }
    setPayments((prev) =>
      prev.map((p) => (p.id === paymentId ? { ...p, status: 'paid', activated: true } : p))
    );
    if (planId) {
      const start = activatedDates?.plan_start_date || localDateString();
      const end = activatedDates?.plan_end_date || addPlanMonth(start);
      setStores((prev) =>
        prev.map((s) =>
          s.id === payment.storeId
            ? {
                ...s,
                plan: planId,
                planStartDate: start,
                planEndDate: end,
                ...(payment.paymentKind === 'upgrade' ? {} : { billingPeriod: payment.billingPeriod || 'monthly' }),
                nextPlan: undefined,
              }
            : s
        )
      );
      // Re-fetch products so paused/restored state reflects the server.
      void fetchSupabaseMarketplaceData().then((remote) => {
        if (remote) setProducts(remote.products);
      });
    }
    pushAudit('تفعيل اشتراك يدوي', payment.storeName, `خطة ${planId || 'غير محددة'} · ${payment.amount} ₪`, 'info');
    showToast('تم تفعيل الاشتراك للمتجر بنجاح', 'success');
    } finally {
      activatingPaymentsRef.current.delete(paymentId);
    }
  };

  const adminGrantStorePlan: MarketplaceContextValue['adminGrantStorePlan'] = async (storeId, plan, months) => {
    const target = stores.find((st) => st.id === storeId);
    if (!target) return false;
    const client = getSupabaseClient();
    let start = localDateString();
    let end = addPlanMonths(start, plan === 'free' ? 1 : months);
    if (client && isSupabaseConfigured) {
      const { data, error } = await client.rpc('admin_grant_store_plan', {
        p_store_id: storeId,
        p_plan: plan,
        p_months: plan === 'free' ? 1 : months,
      });
      if (error) {
        showToast(`تعذر منح الباقة: ${error.message}`, 'danger');
        return false;
      }
      const d = data as { plan_start_date?: string; plan_end_date?: string } | null;
      if (d?.plan_start_date) start = d.plan_start_date;
      if (d?.plan_end_date) end = d.plan_end_date;
    }
    setStores((prev) =>
      prev.map((st) =>
        st.id === storeId
          ? { ...st, plan, planStartDate: start, planEndDate: end, billingPeriod: 'monthly', nextPlan: undefined }
          : st
      )
    );
    void fetchSupabaseMarketplaceData().then((remote) => {
      if (remote) setProducts(remote.products);
    });
    pushAudit(
      'منح باقة للمتجر',
      `${target.name} (@${target.username})`,
      plan === 'free' ? 'الباقة المجانية (بدون انتهاء)' : `خطة ${plan} لمدة ${months} شهر حتى ${end}`,
      'info'
    );
    showToast('تم منح الباقة للمتجر', 'success');
    return true;
  };

  const reloadTeam = async () => {
    const team = await fetchTeamData();
    if (!team) return;
    setStaff(team.staff);
    setStaffActivity(team.activity);
  };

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

  const inviteStaff: MarketplaceContextValue['inviteStaff'] = async (member) => {
    if (!isSupabaseConfigured) {
      setStaff((prev) => [{ ...member, id: `stf-${Date.now()}`, active: true, lastActivity: 'أُضيف الآن' }, ...prev]);
      return null;
    }
    const res = await inviteStoreStaff({
      storeId: member.storeId,
      name: member.name,
      email: member.email,
      role: member.role,
      permissions: member.permissions,
    });
    if (!res.ok) return res.error || 'تعذر إرسال الدعوة.';
    await reloadTeam();
    showToast(`تم إرسال دعوة إلى ${member.name}`, 'success');
    return null;
  };

  const toggleStaffActive = (staffId: string) => {
    const current = staff.find((m) => m.id === staffId);
    if (!current) return;
    const next = !current.active;
    setStaff((prev) => prev.map((m) => (m.id === staffId ? { ...m, active: next } : m)));
    if (!isSupabaseConfigured) return;
    void updateStaffInSupabase(staffId, { active: next }).then((ok) => {
      if (!ok) {
        setStaff((prev) => prev.map((m) => (m.id === staffId ? { ...m, active: current.active } : m)));
        showToast('تعذر تحديث حالة الموظف', 'danger');
        return;
      }
      showToast('تم تحديث حالة وصول الموظف', 'info');
      void reloadTeam();
    });
  };

  const updateStaffPermissions: MarketplaceContextValue['updateStaffPermissions'] = (staffId, permissions) => {
    const current = staff.find((m) => m.id === staffId);
    if (!current) return;
    setStaff((prev) => prev.map((m) => (m.id === staffId ? { ...m, permissions } : m)));
    if (!isSupabaseConfigured) return;
    void updateStaffInSupabase(staffId, { permissions }).then((ok) => {
      if (!ok) {
        setStaff((prev) => prev.map((m) => (m.id === staffId ? { ...m, permissions: current.permissions } : m)));
        showToast('تعذر حفظ الصلاحيات', 'danger');
        return;
      }
      showToast('تم حفظ الصلاحيات', 'success');
      void reloadTeam();
    });
  };

  const removeStaff = (staffId: string) => {
    const current = staff.find((m) => m.id === staffId);
    if (!current) return;
    if (!isSupabaseConfigured) {
      setStaff((prev) => prev.filter((m) => m.id !== staffId));
      return;
    }
    void removeStaffFromSupabase(staffId).then((ok) => {
      if (!ok) {
        showToast('تعذر حذف الموظف', 'danger');
        return;
      }
      setStaff((prev) => prev.filter((m) => m.id !== staffId));
      showToast('تم حذف الموظف', 'info');
      void reloadTeam();
    });
  };

  const addCategory = (name: string) => {
    if (!name.trim()) return;
    const trimmed = name.trim();
    const tempId = `cat-${Date.now()}`;
    const sortOrder = categories.length + 1;
    setCategories((prev) => [
      ...prev,
      {
        id: tempId,
        name: trimmed,
        slug: `cat-${sortOrder}`,
        iconName: 'Tag',
        productCount: 0,
        active: true,
        sortOrder,
      },
    ]);
    void (async () => {
      const realId = await insertCategoryToSupabase({
        name: trimmed,
        slug: `cat-${Date.now()}`,
        iconName: 'Tag',
        active: true,
        sortOrder,
      });
      if (realId) {
        setCategories((prev) => prev.map((c) => (c.id === tempId ? { ...c, id: realId } : c)));
      } else if (isSupabaseConfigured) {
        setCategories((prev) => prev.filter((c) => c.id !== tempId));
        showToast('تعذر حفظ التصنيف في قاعدة البيانات', 'danger');
        return;
      }
    })();
    pushAudit('إضافة تصنيف', trimmed, 'تصنيف جديد في المنصة', 'info');
    showToast('تمت إضافة التصنيف', 'success');
  };

  const deleteCategory = (catId: string) => {
    const target = categories.find((c) => c.id === catId);
    if (!target) return;
    const affected = products.filter((p) => p.categoryId === catId).length;
    setCategories((prev) => prev.filter((c) => c.id !== catId));
    // Products keep their rows; the FK sets their category_id to null.
    setProducts((prev) =>
      prev.map((p) => (p.categoryId === catId ? { ...p, categoryId: '' } : p))
    );
    void deleteCategoryFromSupabase(catId).then((ok) => {
      if (isSupabaseConfigured && !ok) {
        showToast('حُذف محلياً فقط — تعذر الحذف من قاعدة البيانات', 'danger');
      }
    });
    pushAudit(
      'حذف تصنيف',
      target.name,
      affected > 0 ? `${affected} منتج أصبح بلا تصنيف` : 'لا منتجات مرتبطة',
      'warning'
    );
    showToast('تم حذف التصنيف', 'success');
  };

  const moveCategory = (catId: string, direction: 'up' | 'down') => {
    const ordered = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = ordered.findIndex((c) => c.id === catId);
    const swapWith = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapWith < 0 || swapWith >= ordered.length) return;
    const a = ordered[idx];
    const b = ordered[swapWith];
    setCategories((prev) =>
      prev.map((c) =>
        c.id === a.id ? { ...c, sortOrder: b.sortOrder } : c.id === b.id ? { ...c, sortOrder: a.sortOrder } : c
      )
    );
    void updateCategoryInSupabase(a.id, { sortOrder: b.sortOrder });
    void updateCategoryInSupabase(b.id, { sortOrder: a.sortOrder });
  };

  const toggleCategoryActive = (catId: string) => {
    const target = categories.find((c) => c.id === catId);
    setCategories((prev) =>
      prev.map((c) => (c.id === catId ? { ...c, active: !c.active } : c))
    );
    if (target) {
      void updateCategoryInSupabase(catId, { active: !target.active }).then((ok) => {
        if (isSupabaseConfigured && !ok) {
          showToast('حُفظ محلياً فقط — تعذر تحديث قاعدة البيانات', 'danger');
        }
      });
    }
  };

  const toggleCouponActive = (couponId: string) => {
    const target = coupons.find((c) => c.id === couponId);
    setCoupons((prev) =>
      prev.map((c) => (c.id === couponId ? { ...c, active: !c.active } : c))
    );
    if (target) {
      void updateCouponInSupabase(couponId, { active: !target.active });
    }
  };

  const addCoupon = (code: string, discountPercent: number, scope: string) => {
    if (!code.trim()) return;
    const draft: Omit<Coupon, 'id' | 'usageCount'> = {
      code: code.trim().toUpperCase(),
      discountPercent,
      scope,
      maxUsage: 50,
      active: true,
      expiresAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    };
    void (async () => {
      const id = await insertCouponToSupabase(draft);
      if (!id) {
        showToast('تعذر حفظ الكوبون في قاعدة البيانات', 'danger');
        return;
      }
      setCoupons((prev) => [{ ...draft, id, usageCount: 0 }, ...prev]);
      pushAudit('إنشاء كوبون', draft.code, `خصم ${discountPercent}%`, 'info');
      showToast('تم إنشاء الكوبون بنجاح', 'success');
    })();
  };

  const saveStoreCoupon = async (
    storeId: string,
    coupon: Omit<Coupon, 'id' | 'usageCount' | 'storeId'> & { id?: string }
  ): Promise<boolean> => {
    const full: Omit<Coupon, 'id' | 'usageCount'> = { ...coupon, storeId };
    if (coupon.id) {
      const ok = await updateCouponInSupabase(coupon.id, full);
      if (ok) {
        setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? { ...c, ...full, id: coupon.id! } : c)));
      }
      return ok;
    }
    const id = await insertCouponToSupabase(full);
    if (!id) return false;
    setCoupons((prev) => [{ ...full, id, usageCount: 0 }, ...prev]);
    return true;
  };

  const deleteStoreCoupon = async (couponId: string): Promise<boolean> => {
    const ok = await deleteCouponFromSupabase(couponId);
    if (ok) setCoupons((prev) => prev.filter((c) => c.id !== couponId));
    return ok;
  };

  const refreshCoupons = async (): Promise<void> => {
    const fresh = await fetchAllCouponsFromSupabase();
    if (fresh) setCoupons(fresh);
  };

  const resolveReport = (reportId: string, status: 'resolved' | 'dismissed') => {
    setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status } : r)));
    if (isSupabaseConfigured) {
      void updateReportStatusInSupabase(reportId, status).then((ok) => {
        if (!ok) showToast('تعذر حفظ حالة البلاغ في قاعدة البيانات', 'danger');
      });
    }
    pushAudit('معالجة بلاغ', reportId, status === 'resolved' ? 'تمت المعالجة' : 'تم حفظ البلاغ', 'info');
    showToast('تم تحديث حالة البلاغ', 'success');
  };

  const replyProblemReport = (reportId: string, replyText: string) => {
    setProblemReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, status: 'answered', replyText } : r))
    );
    if (isSupabaseConfigured) {
      void updateProblemReportInSupabase(reportId, { status: 'answered', replyText }).then((ok) => {
        if (!ok) showToast('تعذر حفظ الرد في قاعدة البيانات', 'danger');
        else showToast('تم حفظ الرد للسجل', 'success');
      });
    } else {
      showToast('تم حفظ الرد للسجل', 'success');
    }
    pushAudit('تسجيل رد على بلاغ مشكلة', reportId, replyText.slice(0, 80), 'info');
  };

  const resolveProblemReport = (reportId: string, status: ProblemReport['status'], adminNote?: string) => {
    setProblemReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, status, adminNote: adminNote ?? r.adminNote } : r))
    );
    if (isSupabaseConfigured) {
      void updateProblemReportInSupabase(reportId, { status, adminNote }).then((ok) => {
        if (!ok) showToast('تعذر حفظ حالة البلاغ في قاعدة البيانات', 'danger');
      });
    }
    pushAudit('معالجة بلاغ مشكلة', reportId, status, 'info');
    showToast('تم تحديث حالة البلاغ', 'success');
  };

  const updateComplaintStatus = (complaintId: string, status: OrderComplaint['status']) => {
    setComplaints((prev) =>
      prev.map((c) => (c.id === complaintId ? { ...c, status } : c))
    );
    if (isSupabaseConfigured) {
      void updateComplaintStatusInSupabase(complaintId, status).then((ok) => {
        if (!ok) showToast('تعذر حفظ حالة الشكوى في قاعدة البيانات', 'danger');
      });
    }
    showToast('تم تحديث حالة الشكوى', 'success');
  };

  const toggleUserStatus = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (target && isSupabaseConfigured) {
      const next = target.status === 'active' ? 'blocked' : 'active';
      void updateProfileStatusInSupabase(userId, next).then((ok) => {
        if (!ok) showToast('تعذر حفظ حالة المستخدم في قاعدة البيانات', 'danger');
      });
      pushAudit(next === 'blocked' ? 'حظر مستخدم' : 'فك حظر مستخدم', target.email || target.name, '', 'warning');
    }
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId ? { ...u, status: u.status === 'active' ? 'blocked' : 'active' } : u
      )
    );
    showToast('تم تحديث حالة المستخدم', 'info');
  };

  // Monthly featured-hours quota (Business/Ultra) is enforced server-side by
  // set_store_featured; hours accrue while featured and reset each month.
  const toggleStoreFeatured = async (storeId: string) => {
    const target = stores.find((s) => s.id === storeId);
    if (!target) return;
    const next = !target.featured;
    const client = getSupabaseClient();
    if (client && isSupabaseConfigured) {
      const { data, error } = await client.rpc('set_store_featured', {
        p_store_id: storeId,
        p_featured: next,
      });
      const result = data as { ok?: boolean; reason?: string; used_hours?: number } | null;
      if (error || !result?.ok) {
        showToast(result?.reason || 'تعذر تحديث إبراز المتجر', 'danger');
        return;
      }
      setStores((prev) =>
        prev.map((s) =>
          s.id === storeId
            ? { ...s, featured: next, featuredHoursUsed: Number(result.used_hours ?? s.featuredHoursUsed ?? 0) }
            : s
        )
      );
    } else {
      setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, featured: next } : s)));
    }
    showToast(next ? 'تم إبراز المتجر في الواجهة الرئيسية' : 'تم إلغاء إبراز المتجر', 'success');
  };

  const submitStoreRating = async (
    orderId: string,
    rating: number,
    comment: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, error: 'order_not_found' };
    const res = await submitStoreRatingToSupabase(orderId, rating, comment, order.customerPhone);
    if (res.ok || res.error === 'already_rated') {
      const next = Array.from(new Set([...ratedOrderIds, orderId]));
      setRatedOrderIds(next);
      try {
        window.localStorage.setItem('souqna.rated.orders', JSON.stringify(next));
      } catch {
        // storage full/blocked — rating is still saved server-side
      }
    }
    if (res.ok && typeof res.rating === 'number' && typeof res.reviewCount === 'number') {
      setStores((prev) =>
        prev.map((st) =>
          st.id === order.storeId ? { ...st, rating: res.rating!, reviewCount: res.reviewCount! } : st
        )
      );
      showToast('شكراً لك، تم تسجيل تقييمك للمتجر', 'success');
    }
    return { ok: res.ok, error: res.error };
  };

  // Reviews are verified: the buyer needs a completed order containing the
  // product, and each order+product can be reviewed once (enforced by RPC).
  const addProductReview = async (
    productId: string,
    review: { author: string; rating: number; comment: string; images?: string[] }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!review.comment.trim()) return { ok: false, error: 'empty_comment' };
    const eligible = orders.filter(
      (o) => o.status === 'completed' && o.items.some((i) => i.productId === productId)
    );
    let sawAlreadyReviewed = false;
    for (const o of eligible) {
      const res = await submitProductReviewToSupabase(
        o.id,
        productId,
        review.rating,
        review.comment,
        review.author,
        o.customerPhone,
        review.images
      );
      if (res.ok) {
        setProducts((prev) =>
          prev.map((p) =>
            p.id === productId
              ? {
                  ...p,
                  rating: typeof res.rating === 'number' ? res.rating : p.rating,
                  reviewCount: typeof res.reviewCount === 'number' ? res.reviewCount : p.reviewCount,
                  reviews: [
                    {
                      id: `rev-${Date.now()}`,
                      author: review.author.trim() || o.customerName || 'مشتري من سوقنا',
                      rating: review.rating,
                      comment: review.comment.trim(),
                      date: new Date().toISOString().slice(0, 10),
                      images: review.images ?? [],
                    },
                    ...p.reviews,
                  ],
                }
              : p
          )
        );
        showToast('شكراً لك، تمت إضافة تقييمك للمنتج', 'success');
        return { ok: true };
      }
      if (res.error === 'already_reviewed') {
        sawAlreadyReviewed = true;
        continue;
      }
      return { ok: false, error: res.error };
    }
    return {
      ok: false,
      error: sawAlreadyReviewed ? 'already_reviewed' : 'no_completed_order',
    };
  };

  const replyToReview = async (productId: string, reviewId: string, reply: string): Promise<boolean> => {
    const ok = await replyToReviewInSupabase(reviewId, reply);
    if (!ok) {
      showToast('تعذر حفظ الرد — تأكد من الاتصال', 'danger');
      return false;
    }
    const stamp = reply.trim() ? new Date().toISOString() : undefined;
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId
          ? {
              ...p,
              reviews: p.reviews.map((r) =>
                r.id === reviewId
                  ? { ...r, merchantReply: reply.trim() || undefined, merchantReplyAt: stamp }
                  : r
              ),
            }
          : p
      )
    );
    showToast(reply.trim() ? 'تم نشر ردك على المراجعة' : 'تم حذف الرد', 'success');
    return true;
  };

  const reportReview = async (reviewId: string, targetName: string, reason: string): Promise<boolean> => {
    const reporter = buyerAccount.signedIn ? buyerAccount.name || 'مشتري مسجل' : 'زائر';
    const ok = await reportReviewToSupabase(reviewId, targetName, reason, reporter);
    showToast(ok ? 'وصل بلاغك للإدارة، شكراً لك' : 'تعذر إرسال البلاغ — حاول لاحقاً', ok ? 'success' : 'danger');
    return ok;
  };

  const refreshNotifications = useCallback(async () => {
    if (!buyerAccount.signedIn) {
      setNotifications([]);
      return;
    }
    const rows = await fetchMyNotificationsFromSupabase();
    if (rows) setNotifications(rows);
  }, [buyerAccount.signedIn]);

  useEffect(() => {
    void refreshNotifications();
  }, [refreshNotifications]);

  // Active ad campaigns drive the public "إعلان ممول" badge.
  useEffect(() => {
    void fetchActiveAdCampaignsFromSupabase().then((rows) => {
      if (rows) setActiveAdCampaigns(rows);
    });
  }, []);

  // Ad event recording, deduped per session per campaign+kind.
  const recordAdEvent = useCallback((campaignId: string, kind: 'impression' | 'click') => {
    try {
      const key = `souqna_ad_ev_${kind}_${campaignId}`;
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, '1');
    } catch {
      /* ignore storage errors */
    }
    void recordAdEventInSupabase(campaignId, kind);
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

  const markNotificationRead = (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, readAt: new Date().toISOString() } : n))
    );
    void markNotificationReadInSupabase(notificationId);
  };

  useEffect(() => {
    if (!buyerAccount.signedIn) {
      setNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS });
      return;
    }
    void fetchMyNotificationPrefsFromSupabase().then((prefs) => {
      if (prefs) setNotificationPrefs(prefs);
    });
  }, [buyerAccount.signedIn]);

  const setNotificationPref = (key: keyof NotificationPrefs, value: boolean) => {
    setNotificationPrefs((prev) => {
      const next = { ...prev, [key]: value };
      void upsertMyNotificationPrefsInSupabase(next).then((ok) => {
        if (!ok) showToast('حُفظ محلياً فقط — تعذر حفظ التفضيلات في قاعدة البيانات', 'danger');
      });
      return next;
    });
  };

  const updatePlan = async (planId: PlanTier, patch: Partial<SubscriptionPlan>) => {
    const next = plans.find((p) => p.id === planId);
    if (!next) return;
    const merged = { ...next, ...patch };
    if (patch.maxProducts !== undefined && patch.maxProducts !== next.maxProducts && merged.features.length > 0) {
      merged.features = [planProductsFeature(patch.maxProducts), ...merged.features.slice(1)];
    }
    setPlans((prev) => prev.map((pl) => (pl.id === planId ? merged : pl)));
    const persisted = await persistPlanToSupabase(merged);
    if (isSupabaseConfigured && !persisted) {
      showToast('حُفظ محلياً فقط — تعذر حفظ الباقة في قاعدة البيانات', 'danger');
      return;
    }
    pushAudit('تحديث باقة اشتراك', planId, 'تم تعديل تفاصيل الباقة وحدودها', 'info');
    showToast('تم تحديث تفاصيل الباقة', 'success');
  };

  const renameCategoryPersist = (catId: string, name: string) => {
    void updateCategoryInSupabase(catId, { name }).then((ok) => {
      if (isSupabaseConfigured && !ok) {
        showToast('حُفظ محلياً فقط — تعذر تحديث قاعدة البيانات', 'danger');
      }
    });
  };

  const renameCategory = (catId: string, name: string) => {
    if (!name.trim()) return;
    const trimmed = name.trim();
    setCategories((prev) =>
      prev.map((c) => (c.id === catId ? { ...c, name: trimmed } : c))
    );
    renameCategoryPersist(catId, trimmed);
    showToast('تم تعديل اسم التصنيف', 'success');
  };

  const updatePlatformSettings = async (patch: Partial<PlatformSettings>) => {
    const next = { ...platformSettings, ...patch };
    setPlatformSettings(next);
    const persisted = await persistPlatformSettingsToSupabase(next);
    if (isSupabaseConfigured && !persisted) {
      showToast('حُفظت الإعدادات محلياً فقط — تعذر الحفظ في قاعدة البيانات', 'danger');
      return;
    }
    pushAudit('تحديث إعدادات المنصة', 'الإعدادات العامة', 'تعديل إعدادات التشغيل والمناطق', 'info');
    showToast('تم حفظ إعدادات المنصة', 'success');
  };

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
