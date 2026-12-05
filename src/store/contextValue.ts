import { type AdCampaignRow } from '../services/supabaseRepository';
import { type SupabaseProfile } from '../lib/supabaseClient';
import { type BuyerAccountState } from '../services/marketplaceRepository';
import { type AppNotification, type NotificationPrefs, AdminScreenId, AuditLogEntry, BuyerScreenId, CartItem, Category, ContentReport, ProblemReport, Coupon, GazaRegion, MerchantScreenId, Order, OrderComplaint, OrderStatus, PaymentRecord, PlanTier, PlatformSettings, PlatformUser, Product, StaffActivityEntry, StaffMember, Store, StoreApplication, StoreStatus, SubscriptionPlan, WorkspaceId } from '../types/marketplace';
import { type IntegrationStatus } from './useMarketplaceCore';

export interface MarketplaceContextValue {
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
