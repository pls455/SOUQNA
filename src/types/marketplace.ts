export type WorkspaceId = 'buyer' | 'merchant' | 'admin';

export type BuyerScreenId =
  | 'home'
  | 'categories'
  | 'search'
  | 'product'
  | 'store'
  | 'cart'
  | 'checkout'
  | 'order-tracking'
  | 'account'
  | 'report-problem';

export type MerchantScreenId =
  | 'auth'
  | 'review-status'
  | 'payment-return'
  | 'dashboard'
  | 'products'
  | 'orders'
  | 'analytics'
  | 'reviews'
  | 'ads'
  | 'coupons'
  | 'subscriptions'
  | 'staff'
  | 'settings'
  | 'support';

export type AdminScreenId =
  | 'login'
  | 'dashboard'
  | 'store-applications'
  | 'application-details'
  | 'stores'
  | 'users'
  | 'products'
  | 'reports'
  | 'ads'
  | 'platform-reports'
  | 'orders-complaints'
  | 'categories'
  | 'plans'
  | 'payments-coupons'
  | 'settings'
  | 'audit-log';

export type SimulationState = 'normal' | 'loading' | 'empty' | 'error' | 'offline';

export type GazaRegion =
  | 'مدينة غزة'
  | 'شمال غزة'
  | 'المحافظة الوسطى'
  | 'خانيونس'
  | 'رفح';

export type PlanTier = 'free' | 'pro' | 'business' | 'ultra';

export type StoreStatus = 'pending' | 'approved' | 'suspended' | 'archived';

export type ApplicationStatus = 'pending' | 'approved' | 'rejected' | 'needs_info';

export type OrderStatus =
  | 'new'
  | 'accepted'
  | 'preparing'
  | 'out_for_delivery'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export interface Category {
  id: string;
  name: string;
  slug: string;
  iconName: string;
  productCount: number;
  active: boolean;
  sortOrder: number;
}

export interface Store {
  id: string;
  /** Supabase auth user id of the owner; undefined for seed/demo stores. */
  ownerId?: string;
  name: string;
  username: string;
  ownerName: string;
  email: string;
  phone: string;
  whatsapp: string;
  region: GazaRegion;
  description: string;
  coverImage: string;
  logoText: string;
  verified: boolean;
  featured: boolean;
  featuredHoursUsed?: number;
  status: StoreStatus;
  rating: number;
  reviewCount: number;
  /** Follower count (trigger-maintained from store_follows). */
  followersCount?: number;
  workingHours: string;
  plan: PlanTier;
  planStartDate: string;
  planEndDate: string;
  /** Billing period of the running subscription. */
  billingPeriod?: 'monthly' | 'yearly';
  /** Lower plan (or free) scheduled to start when the running period ends. */
  nextPlan?: PlanTier;
  deliveryFees: Partial<Record<GazaRegion, number | null>>;
  /** Minimum order subtotal the store accepts; undefined = no minimum. */
  minOrderAmount?: number | null;
  /** Free delivery at/above this pre-discount subtotal; undefined = never free. */
  freeDeliveryAbove?: number | null;
  policies: string;
  orderNotificationsEnabled: boolean;
  views: number;
  createdAt: string;
}

export interface ProductReview {
  id: string;
  author: string;
  rating: number;
  comment: string;
  date: string;
  images?: string[];
  merchantReply?: string;
  merchantReplyAt?: string;
}

export type NotificationType =
  | 'order_created'
  | 'order_status'
  | 'payment'
  | 'new_product'
  | 'new_offer'
  | 'price_drop'
  | string;

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPrefs {
  orderUpdates: boolean;
  newProducts: boolean;
  offers: boolean;
  priceDrops: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  orderUpdates: true,
  newProducts: true,
  offers: true,
  priceDrops: true,
};

export interface ProductVariant {
  id: string;
  color: string;
  size: string;
  /** Price override; undefined = the product price. */
  price?: number;
  stock: number;
  /** Alert threshold; undefined = the product threshold, else 3. */
  lowStockThreshold?: number;
}

export interface Product {
  id: string;
  storeId: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  /** Scheduled sale: while inside the window this is the selling price. */
  salePrice?: number | null;
  saleStartsAt?: string | null;
  saleEndsAt?: string | null;
  images: string[];
  sizes: string[];
  colors: string[];
  stock: number;
  /** Independent color x size rows. Empty = a plain product using `stock`. */
  variants: ProductVariant[];
  /** Color name -> image urls shown when the buyer picks that color. */
  colorImages?: Record<string, string[]>;
  lowStockThreshold?: number;
  available: boolean;
  archived: boolean;
  /** Hidden because the store's plan limit shrank; restored on renewal. Never deleted. */
  pausedByPlan?: boolean;
  views: number;
  rating: number;
  reviewCount: number;
  /** Units sold from completed orders (trigger-maintained). */
  soldCount?: number;
  createdAt: string;
  reviews: ProductReview[];
}

export interface CartItem {
  productId: string;
  storeId: string;
  name: string;
  price: number;
  image: string;
  quantity: number;
  selectedSize?: string;
  selectedColor?: string;
  /** Set when the product has variants; the database deducts this row's stock. */
  variantId?: string;
}

export interface OrderTimelineEntry {
  status: OrderStatus;
  label: string;
  timestamp: string;
  note?: string;
  actor: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  storeId: string;
  storeName: string;
  customerName: string;
  customerPhone: string;
  region: GazaRegion;
  address: string;
  notes?: string;
  channel: 'platform' | 'whatsapp';
  isGuest: boolean;
  items: CartItem[];
  subtotal: number;
  /** Order-level saving (coupon or scheduled offer; never both). */
  discountAmount?: number;
  couponCode?: string;
  /** Points the buyer spent on this order (10 points = 1 ILS off the goods). */
  pointsUsed?: number;
  pointsDiscount?: number;
  deliveryFee: number | null;
  total: number;
  status: OrderStatus;
  internalNote?: string;
  timeline: OrderTimelineEntry[];
  createdAt: string;
}

export interface StoreApplication {
  id: string;
  applicantId?: string | null;
  storeName: string;
  username: string;
  ownerName: string;
  email: string;
  phone: string;
  whatsapp: string;
  region: GazaRegion;
  description: string;
  proofDocumentName: string;
  proofDocumentUrl?: string;
  logoUrl?: string;
  coverUrl?: string;
  proofSummary: string;
  status: ApplicationStatus;
  rejectionReason?: string;
  infoRequestNote?: string;
  submittedAt: string;
}

export interface StaffMember {
  id: string;
  storeId: string;
  userId?: string;
  name: string;
  email: string;
  role: string;
  permissions: {
    manageProducts: boolean;
    manageOrders: boolean;
    viewAnalytics: boolean;
  };
  active: boolean;
  lastActivity: string;
}

export interface StaffActivityEntry {
  id: string;
  staffName: string;
  action: string;
  timestamp: string;
}

export interface SubscriptionPlan {
  id: PlanTier;
  name: string;
  subtitle: string;
  monthlyPrice: number;
  maxProducts: number;
  featuredHoursMonthly?: number;
  features: string[];
}

export interface PaymentRecord {
  id: string;
  storeId: string;
  storeName: string;
  type: 'subscription' | 'service';
  description: string;
  amount: number;
  status: 'pending' | 'processing' | 'paid' | 'failed' | 'cancelled' | 'expired' | 'refunded';
  externalPaymentId?: string;
  activated?: boolean;
  planId?: PlanTier;
  inviteCodeId?: string;
  billingPeriod?: 'monthly' | 'yearly';
  paymentKind?: 'new' | 'renewal' | 'upgrade';
  baseAmount?: number;
  discountPercent?: number;
  discountSource?: 'invite_code' | 'invite_months' | 'referral_reward';
  date: string;
}

export interface Coupon {
  id: string;
  code: string;
  discountPercent: number;
  /** 'percent' uses discountPercent; 'fixed' uses discountValue. */
  discountType?: 'percent' | 'fixed';
  discountValue?: number;
  scope: string;
  /** Owning store (store-funded coupons); platform coupons have none. */
  storeId?: string;
  /** Scope 'product' -> product id; 'category' -> category id. */
  targetId?: string;
  usageCount: number;
  maxUsage: number;
  maxPerUser?: number;
  minOrderAmount?: number;
  startsAt?: string;
  active: boolean;
  expiresAt: string;
}

export interface PlatformUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'buyer' | 'merchant' | 'admin';
  region: GazaRegion;
  status: 'active' | 'blocked';
  ordersCount: number;
  joinedAt: string;
}

export interface ContentReport {
  id: string;
  targetType: 'product' | 'store' | 'review';
  targetId: string;
  targetName: string;
  reason: string;
  reporterLabel: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface OrderComplaint {
  id: string;
  orderNumber: string;
  storeName: string;
  customerName: string;
  subject: string;
  status: 'open' | 'investigating' | 'resolved';
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  details: string;
  severity: 'info' | 'warning' | 'danger';
  timestamp: string;
}

export interface PlatformSettings {
  platformName: string;
  supportedRegions: GazaRegion[];
  usernameMinLength: number;
  guestCheckoutEnabled: boolean;
  maintenanceMode: boolean;
  supportWhatsapp: string;
  buyerTermsSummary: string;
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryLabel: string;
  heroSecondaryLabel: string;
  heroImageUrl: string;
  subscriptionGraceDays: number;
  yearlyDiscountPercent: number;
  referralRewardPercent: number;
  referralMonthlyCap: number;
  /** Admin-set price (ILS) per ad credit. */
  adCreditPrice: number;
  /** Fixed ad prices (ILS), set by the admin. Undefined until the database has them. */
  adPriceProductDay?: number;
  adPriceProductWeek?: number;
  adPriceStoreWeek?: number;
  adPriceBannerWeek?: number;
  /** Buyer rewards (read only for now). */
  rewardSpendStep?: number;
  rewardPointsPerStep?: number;
  rewardPointsPerIls?: number;
  rewardReferralBonusPoints?: number;
}

export type ProblemTypeKey =
  | 'order'
  | 'payment'
  | 'product'
  | 'store'
  | 'delivery'
  | 'account'
  | 'technical'
  | 'other';

export type ProblemReportStatus = 'new' | 'in_progress' | 'answered' | 'resolved';

export interface ProblemReport {
  id: string;
  problemType: ProblemTypeKey;
  email: string;
  details: string;
  reporterName: string;
  source: 'buyer' | 'merchant';
  storeId: string | null;
  status: ProblemReportStatus;
  adminNote: string;
  replyText: string;
  repliedBy: string | null;
  repliedAt: string;
  createdAt: string;
}
