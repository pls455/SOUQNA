import type {
  AuditLogEntry,
  Category,
  ContentReport,
  Coupon,
  GazaRegion,
  Order,
  OrderComplaint,
  PaymentRecord,
  PlatformSettings,
  PlatformUser,
  Product,
  StaffActivityEntry,
  StaffMember,
  Store,
  StoreApplication,
  SubscriptionPlan,
} from '../types/marketplace';

export const GAZA_REGIONS: GazaRegion[] = [
  'مدينة غزة',
  'شمال غزة',
  'المحافظة الوسطى',
  'خانيونس',
  'رفح',
];

// Platform taxonomy (configuration, not demo content). Counts are zero until
// real products exist in Supabase.
export const INITIAL_CATEGORIES: Category[] = [
  { id: 'cat-food', name: 'المنتجات الغذائية والمونة', slug: 'food', iconName: 'Utensils', productCount: 0, active: true, sortOrder: 1 },
  { id: 'cat-crafts', name: 'الحرف والخزف اليدوي', slug: 'crafts', iconName: 'Palette', productCount: 0, active: true, sortOrder: 2 },
  { id: 'cat-fashion', name: 'الحقائب والجلديات', slug: 'leather', iconName: 'ShoppingBag', productCount: 0, active: true, sortOrder: 3 },
  { id: 'cat-tech', name: 'الإلكترونيات والملحقات', slug: 'tech', iconName: 'Headphones', productCount: 0, active: true, sortOrder: 4 },
  { id: 'cat-home', name: 'مستلزمات المنزل', slug: 'home', iconName: 'Home', productCount: 0, active: true, sortOrder: 5 },
  { id: 'cat-care', name: 'العناية الطبيعية', slug: 'care', iconName: 'Sparkles', productCount: 0, active: true, sortOrder: 6 },
];

// No demo content: the marketplace starts empty and fills from Supabase.
export const INITIAL_STORES: Store[] = [];
export const INITIAL_PRODUCTS: Product[] = [];
export const INITIAL_ORDERS: Order[] = [];
export const INITIAL_APPLICATIONS: StoreApplication[] = [];

// Plan fallback matching the rows seeded in Supabase; used only until the
// live subscription_plans load.
export const INITIAL_PLANS: SubscriptionPlan[] = [
  {
    id: 'free',
    name: 'المجانية (Free)',
    subtitle: 'للمشاريع الناشئة والمتاجر الصغيرة',
    monthlyPrice: 0,
    maxProducts: 50,
    features: ['حتى 50 منتجاً نشطاً', 'صفحة متجر مستقلة ورابط Username', 'إدارة المنتجات والطلبات وإحصائيات أساسية'],
  },
  {
    id: 'pro',
    name: 'الاحترافية (Pro)',
    subtitle: 'للمتاجر النشطة التي تنمو باستمرار',
    monthlyPrice: 19,
    maxProducts: 300,
    features: ['حتى 300 منتج', 'إحصائيات متقدمة وتقارير', 'تخصيص واجهة المتجر وجدولة العروض وشارة Pro'],
  },
  {
    id: 'business',
    name: 'الأعمال (Business)',
    subtitle: 'للمتاجر الكبيرة وفرق العمل',
    monthlyPrice: 39,
    maxProducts: 999,
    features: ['منتجات غير محدودة', 'إدارة الموظفين والصلاحيات وسجل النشاط', 'دعم وإبراز المتجر في الواجهة'],
  },
];

export const INITIAL_STAFF: StaffMember[] = [];
export const INITIAL_STAFF_ACTIVITY: StaffActivityEntry[] = [];
export const INITIAL_PAYMENTS: PaymentRecord[] = [];
export const INITIAL_COUPONS: Coupon[] = [];
export const INITIAL_USERS: PlatformUser[] = [];
export const INITIAL_REPORTS: ContentReport[] = [];
export const INITIAL_COMPLAINTS: OrderComplaint[] = [];
export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [];

export const INITIAL_PLATFORM_SETTINGS: PlatformSettings = {
  platformName: 'سوقنا',
  supportedRegions: GAZA_REGIONS,
  usernameMinLength: 3,
  guestCheckoutEnabled: true,
  maintenanceMode: false,
  supportWhatsapp: '970599000000',
  buyerTermsSummary: 'سوقنا منصة وسيطة تجمع المتاجر المحلية، ويتم الدفع والتوصيل بالتنسيق المباشر مع المتجر.',
};
