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
  { id: 'a0000000-0000-4000-8000-000000000001', name: 'المنتجات الغذائية والمونة', slug: 'food', iconName: 'Utensils', productCount: 0, active: true, sortOrder: 1 },
  { id: 'a0000000-0000-4000-8000-000000000002', name: 'الحرف والخزف اليدوي', slug: 'crafts', iconName: 'Palette', productCount: 0, active: true, sortOrder: 2 },
  { id: 'a0000000-0000-4000-8000-000000000003', name: 'الحقائب والجلديات', slug: 'leather', iconName: 'ShoppingBag', productCount: 0, active: true, sortOrder: 3 },
  { id: 'a0000000-0000-4000-8000-000000000004', name: 'الإلكترونيات والملحقات', slug: 'tech', iconName: 'Headphones', productCount: 0, active: true, sortOrder: 4 },
  { id: 'a0000000-0000-4000-8000-000000000005', name: 'مستلزمات المنزل', slug: 'home', iconName: 'Home', productCount: 0, active: true, sortOrder: 5 },
  { id: 'a0000000-0000-4000-8000-000000000006', name: 'العناية الطبيعية', slug: 'care', iconName: 'Sparkles', productCount: 0, active: true, sortOrder: 6 },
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
    subtitle: 'للبداية والتجربة',
    monthlyPrice: 0,
    maxProducts: 50,
    featuredHoursMonthly: 0,
    features: ['حتى 50 منتجاً نشطاً', 'صورة واحدة لكل منتج', 'صفحة متجر مستقلة ورابط Username', 'إدارة المنتجات والطلبات وإحصائيات أساسية'],
  },
  {
    id: 'pro',
    name: 'الاحترافية (Pro)',
    subtitle: 'للمتاجر النشطة التي تنمو باستمرار',
    monthlyPrice: 15,
    maxProducts: 300,
    featuredHoursMonthly: 24,
    features: ['حتى 300 منتجاً', 'صورتان لكل منتج', 'إحصائيات متقدمة وتقارير', 'تخصيص واجهة المتجر وجدولة العروض وشارة Pro', 'إبراز المتجر في الواجهة حتى 24 ساعة شهرياً'],
  },
  {
    id: 'business',
    name: 'الأعمال (Business)',
    subtitle: 'للمتاجر الكبيرة وفرق العمل',
    monthlyPrice: 29,
    maxProducts: 990,
    featuredHoursMonthly: 75,
    features: ['حتى 990 منتجاً', 'حتى 4 صور لكل منتج', 'إدارة الموظفين والصلاحيات وسجل النشاط', 'إبراز المتجر في الواجهة حتى 75 ساعة شهرياً'],
  },
  {
    id: 'ultra',
    name: 'الأعمال الفائقة (Ultra Business)',
    subtitle: 'للمتاجر الكبرى بلا حدود',
    monthlyPrice: 59,
    maxProducts: 1000000,
    featuredHoursMonthly: 120,
    features: ['منتجات غير محدودة', 'حتى 5 صور لكل منتج', 'جميع مزايا Business', 'إبراز المتجر في الواجهة حتى 120 ساعة شهرياً'],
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
  heroBadge: 'منصة التجارة المحلية في قطاع غزة',
  heroTitle: 'تسوّق مباشرة من متاجر غزة الموثقة بكل ثقة وسهولة',
  heroSubtitle: 'اكتشف المنتجات المحلية والمونة والحرف اليدوية، وأتمم طلبك مباشرة كضيف أو عبر واتساب دون تعقيد.',
  heroPrimaryLabel: 'تصفح كافة المنتجات',
  heroSecondaryLabel: 'البحث حسب المنطقة',
  heroImageUrl: '',
  subscriptionGraceDays: 3,
  yearlyDiscountPercent: 17,
  referralRewardPercent: 20,
  referralMonthlyCap: 5,
  adCreditPrice: 1,
};
