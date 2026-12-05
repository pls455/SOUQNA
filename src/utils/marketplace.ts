import type {
  CartItem,
  GazaRegion,
  Order,
  OrderStatus,
  PlanTier,
  Product,
  ProductVariant,
  Store,
} from '../types/marketplace';

export const PLAN_LIMITS: Record<
  PlanTier,
  { maxProducts: number; maxImagesPerProduct: number; featuredHoursMonthly: number; allowsStaff: boolean; label: string }
> = {
  free: { maxProducts: 50, maxImagesPerProduct: 1, featuredHoursMonthly: 0, allowsStaff: false, label: 'المجانية (Free)' },
  pro: { maxProducts: 300, maxImagesPerProduct: 2, featuredHoursMonthly: 24, allowsStaff: false, label: 'الاحترافية (Pro)' },
  business: { maxProducts: 990, maxImagesPerProduct: 4, featuredHoursMonthly: 75, allowsStaff: true, label: 'الأعمال (Business)' },
  ultra: { maxProducts: 1000000, maxImagesPerProduct: 5, featuredHoursMonthly: 120, allowsStaff: true, label: 'الأعمال الفائقة (Ultra Business)' },
};

export interface UsernameValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

/**
 * Validates store username according to SOUQNA rules:
 * - Starts with an English letter [a-zA-Z]
 * - Minimum 3 characters
 * - Only English letters, digits, dot (.), and underscore (_)
 * - Case-insensitive uniqueness across existing stores
 */
export function validateStoreUsername(
  rawUsername: string,
  existingStores: Pick<Store, 'id' | 'username'>[],
  excludeStoreId?: string
): UsernameValidationResult {
  const trimmed = rawUsername.trim();
  const normalized = trimmed.toLowerCase();

  if (!trimmed) {
    return { valid: false, normalized, error: 'اسم المستخدم مطلوب.' };
  }
  if (!/^[a-zA-Z]/.test(trimmed)) {
    return {
      valid: false,
      normalized,
      error: 'يجب أن يبدأ اسم المستخدم بحرف إنجليزي.',
    };
  }
  if (trimmed.length < 3) {
    return {
      valid: false,
      normalized,
      error: 'يجب أن يتكون اسم المستخدم من 3 أحرف على الأقل.',
    };
  }
  if (!/^[a-zA-Z][a-zA-Z0-9._]*$/.test(trimmed)) {
    return {
      valid: false,
      normalized,
      error: 'يُسمح فقط بالأحرف الإنجليزية والأرقام والنقطة (.) والشرطة السفلية (_).',
    };
  }

  const isDuplicate = existingStores.some(
    (store) =>
      store.id !== excludeStoreId && store.username.trim().toLowerCase() === normalized
  );
  if (isDuplicate) {
    return {
      valid: false,
      normalized,
      error: 'اسم المستخدم مستخدم بالفعل لدى متجر آخر.',
    };
  }

  return { valid: true, normalized };
}

export function addToStoreCart(
  cartsByStore: Record<string, CartItem[]>,
  item: CartItem
): Record<string, CartItem[]> {
  const existingStoreItems = cartsByStore[item.storeId] ?? [];
  const matchIndex = existingStoreItems.findIndex(
    (entry) =>
      entry.productId === item.productId &&
      entry.selectedSize === item.selectedSize &&
      entry.selectedColor === item.selectedColor &&
      entry.variantId === item.variantId
  );

  if (matchIndex >= 0) {
    const updated = existingStoreItems.map((entry, idx) =>
      idx === matchIndex
        ? { ...entry, quantity: entry.quantity + item.quantity }
        : entry
    );
    return {
      ...cartsByStore,
      [item.storeId]: updated,
    };
  }

  return {
    ...cartsByStore,
    [item.storeId]: [...existingStoreItems, item],
  };
}

export function updateStoreCartQuantity(
  cartsByStore: Record<string, CartItem[]>,
  storeId: string,
  productId: string,
  delta: number,
  selectedSize?: string,
  selectedColor?: string
): Record<string, CartItem[]> {
  const storeItems = cartsByStore[storeId] ?? [];
  const nextItems = storeItems
    .map((entry) => {
      if (
        entry.productId === productId &&
        entry.selectedSize === selectedSize &&
        entry.selectedColor === selectedColor
      ) {
        return { ...entry, quantity: entry.quantity + delta };
      }
      return entry;
    })
    .filter((entry) => entry.quantity > 0);

  if (nextItems.length === 0) {
    const { [storeId]: _, ...rest } = cartsByStore;
    return rest;
  }

  return {
    ...cartsByStore,
    [storeId]: nextItems,
  };
}

export function removeFromStoreCart(
  cartsByStore: Record<string, CartItem[]>,
  storeId: string,
  productId: string,
  selectedSize?: string,
  selectedColor?: string
): Record<string, CartItem[]> {
  const storeItems = cartsByStore[storeId] ?? [];
  const nextItems = storeItems.filter(
    (entry) =>
      !(
        entry.productId === productId &&
        entry.selectedSize === selectedSize &&
        entry.selectedColor === selectedColor
      )
  );

  if (nextItems.length === 0) {
    const { [storeId]: _, ...rest } = cartsByStore;
    return rest;
  }

  return {
    ...cartsByStore,
    [storeId]: nextItems,
  };
}

export interface StoreCartTotals {
  itemCount: number;
  subtotal: number;
  deliveryFee: number | null;
  total: number;
}

export function calculateStoreCartTotals(
  items: CartItem[],
  store: Pick<Store, 'deliveryFees' | 'freeDeliveryAbove'> | undefined,
  region: GazaRegion
): StoreCartTotals {
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const feeValue = store?.deliveryFees?.[region];
  let deliveryFee = typeof feeValue === 'number' ? feeValue : null;
  // Mirrors the database rule: free delivery is judged on the pre-discount
  // subtotal and only applies when the store set a fee for the region.
  if (deliveryFee !== null && store?.freeDeliveryAbove != null && subtotal >= store.freeDeliveryAbove) {
    deliveryFee = 0;
  }
  const total = subtotal + (deliveryFee ?? 0);

  return {
    itemCount,
    subtotal,
    deliveryFee,
    total,
  };
}

export function buildWhatsAppOrderMessage(params: {
  storeName: string;
  orderNumber?: string;
  customerName: string;
  customerPhone: string;
  region: GazaRegion;
  address: string;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number | null;
  total: number;
  notes?: string;
}): string {
  const lines: string[] = [];
  lines.push(`مرحباً ${params.storeName}، أود تأكيد الطلب التالي عبر سوقنا:`);
  if (params.orderNumber) {
    lines.push(`رقم الطلب: ${params.orderNumber}`);
  }
  lines.push('');
  lines.push('المنتجات:');
  for (const item of params.items) {
    const options = [item.selectedSize, item.selectedColor].filter(Boolean).join(' / ');
    const optSuffix = options ? ` (${options})` : '';
    lines.push(
      `- ${item.name}${optSuffix} × ${item.quantity} = ${item.price * item.quantity} ₪`
    );
  }
  lines.push('');
  lines.push(`المجموع الفرعي: ${params.subtotal} ₪`);
  lines.push(
    `التوصيل (${params.region}): ${
      params.deliveryFee !== null ? `${params.deliveryFee} ₪` : 'يُحدد بالتنسيق مع المتجر'
    }`
  );
  lines.push(`الإجمالي التقديري: ${params.total} ₪`);
  lines.push('');
  lines.push(`الاسم: ${params.customerName}`);
  lines.push(`الهاتف: ${params.customerPhone}`);
  lines.push(`العنوان: ${params.region} - ${params.address}`);
  if (params.notes?.trim()) {
    lines.push(`ملاحظات: ${params.notes.trim()}`);
  }
  return lines.join('\n');
}

export function buildWhatsAppProductMessage(params: {
  storeName: string;
  productName: string;
  price: number;
  selectedSize?: string;
  selectedColor?: string;
}): string {
  const opts = [params.selectedSize, params.selectedColor].filter(Boolean).join(' - ');
  return `مرحباً ${params.storeName}، أستفسر عن منتج "${params.productName}"${
    opts ? ` (${opts})` : ''
  } بسعر ${params.price} ₪ المعروض على منصة سوقنا.`;
}

export function canAddProductForPlan(plan: PlanTier, activeAndArchivedCount: number): boolean {
  const limit = PLAN_LIMITS[plan].maxProducts;
  return activeAndArchivedCount < limit;
}

/**
 * Normalize Arabic text for search: unifies hamza forms, taa marbuta, alef
 * maqsura, strips diacritics and tatweel so "أحذيه" matches "احذية" etc.
 */
export function normalizeArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670]/g, '') // tashkeel + superscript alef
    .replace(/\u0640/g, '') // tatweel
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627') // hamza-on-alef variants -> alef
    .replace(/\u0629/g, '\u0647') // taa marbuta -> haa
    .replace(/\u0649/g, '\u064A') // alef maqsura -> yaa
    .replace(/\u0624/g, '\u0648') // hamza-on-waw -> waw
    .replace(/\u0626/g, '\u064A'); // hamza-on-yaa -> yaa
}

export type ProductSortOption = 'newest' | 'price_asc' | 'price_desc' | 'rating' | 'views' | 'best_selling';

export interface ProductFilterCriteria {
  query?: string;
  categoryId?: string;
  region?: GazaRegion | 'الكل';
  storeId?: string;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: ProductSortOption;
  /** Any of these colors (product colors or variant colors). */
  colors?: string[];
  /** Any of these sizes. */
  sizes?: string[];
  inStockOnly?: boolean;
  /** Paid (sponsored) products are listed first; the chosen sort still orders within each group. */
  isSponsored?: (product: Product) => boolean;
  /** With isSponsored: seed for fair rotation among sponsored products (omit to keep the chosen sort). */
  adSeed?: string;
  minRating?: number;
  /** Only products with a real discount (live sale price or a higher compare-at price). */
  discountedOnly?: boolean;
}

/** True when the buyer pays less than the shown reference price (sale window or compare-at price). */
export function isDiscounted(product: Pick<Product, 'price' | 'compareAtPrice' | 'salePrice' | 'saleStartsAt' | 'saleEndsAt'>, now: Date = new Date()): boolean {
  const live = activeSalePrice(product, now);
  if (live != null && live < product.price) return true;
  return product.compareAtPrice != null && product.compareAtPrice > product.price;
}

export function filterAndSortProducts(
  products: Product[],
  stores: Store[],
  criteria: ProductFilterCriteria
): Product[] {
  const storeMap = new Map(stores.map((s) => [s.id, s]));
  const normalizedQuery = criteria.query?.trim() ? normalizeArabic(criteria.query.trim()) : '';

  const filtered = products.filter((product) => {
    if (product.archived || product.pausedByPlan) return false;
    const store = storeMap.get(product.storeId);
    if (!store || store.status !== 'approved') return false;

    if (criteria.categoryId && criteria.categoryId !== 'all' && product.categoryId !== criteria.categoryId) {
      return false;
    }
    if (criteria.storeId && product.storeId !== criteria.storeId) {
      return false;
    }
    if (criteria.region && criteria.region !== 'الكل' && store.region !== criteria.region) {
      return false;
    }
    if (typeof criteria.minPrice === 'number' && product.price < criteria.minPrice) {
      return false;
    }
    if (typeof criteria.maxPrice === 'number' && product.price > criteria.maxPrice) {
      return false;
    }
    if (normalizedQuery) {
      const hay = normalizeArabic(`${product.name} ${product.description} ${store.name}`);
      if (!hay.includes(normalizedQuery)) return false;
    }
    if (criteria.colors?.length) {
      const productColors = new Set([...(product.colors ?? []), ...(product.variants ?? []).map((v) => v.color)]);
      if (!criteria.colors.some((c) => productColors.has(c))) return false;
    }
    if (criteria.sizes?.length) {
      const productSizes = new Set([...(product.sizes ?? []), ...(product.variants ?? []).map((v) => v.size)]);
      if (!criteria.sizes.some((sz) => productSizes.has(sz))) return false;
    }
    if (criteria.discountedOnly && !isDiscounted(product)) return false;
    if (criteria.inStockOnly) {
      const inStock = product.stock > 0 || (product.variants ?? []).some((v) => v.stock > 0);
      if (!inStock) return false;
    }
    if (typeof criteria.minRating === 'number' && product.rating < criteria.minRating) {
      return false;
    }
    return true;
  });

  const sortBy = criteria.sortBy ?? 'newest';
  const isSp = criteria.isSponsored;
  return [...filtered].sort((a, b) => {
    if (isSp) {
      const d = Number(isSp(b)) - Number(isSp(a));
      if (d !== 0) return d;
      if (criteria.adSeed && isSp(a)) return adRotationKey(criteria.adSeed, a.id) - adRotationKey(criteria.adSeed, b.id);
    }
    switch (sortBy) {
      case 'price_asc':
        return a.price - b.price;
      case 'price_desc':
        return b.price - a.price;
      case 'rating':
        return b.rating - a.rating;
      case 'views':
        return b.views - a.views;
      case 'best_selling':
        return (b.soldCount ?? 0) - (a.soldCount ?? 0);
      case 'newest':
      default:
        return b.createdAt.localeCompare(a.createdAt);
    }
  });
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; tone: 'info' | 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  new: { label: 'طلب جديد', tone: 'info' },
  accepted: { label: 'مقبول', tone: 'success' },
  preparing: { label: 'قيد التجهيز', tone: 'warning' },
  out_for_delivery: { label: 'خرج للتوصيل', tone: 'info' },
  completed: { label: 'مكتمل', tone: 'success' },
  rejected: { label: 'مرفوض', tone: 'danger' },
  cancelled: { label: 'ملغي', tone: 'neutral' },
};


const DATE_TIME_FMT = new Intl.DateTimeFormat('ar', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Real localized date-time stamp for log/timeline entries (replaces the old "الآن" placeholder). */
export function nowStamp(date: Date = new Date()): string {
  return DATE_TIME_FMT.format(date);
}

export function getNextOrderStatuses(current: OrderStatus): OrderStatus[] {
  switch (current) {
    case 'new':
      return ['accepted', 'rejected'];
    case 'accepted':
      return ['preparing', 'cancelled'];
    case 'preparing':
      return ['out_for_delivery', 'cancelled'];
    case 'out_for_delivery':
      return ['completed'];
    default:
      return [];
  }
}

export function appendOrderTimeline(
  order: Order,
  nextStatus: OrderStatus,
  actor: string,
  note?: string,
  timestamp = nowStamp()
): Order {
  const label = ORDER_STATUS_META[nextStatus].label;
  return {
    ...order,
    status: nextStatus,
    timeline: [
      ...order.timeline,
      {
        status: nextStatus,
        label,
        timestamp,
        note,
        actor,
      },
    ],
  };
}

export function appendProductReview(
  product: Product,
  review: { author: string; rating: number; comment: string; date?: string }
): Product {
  const clampedRating = Math.min(5, Math.max(1, Math.round(review.rating)));
  const nextReviews = [
    {
      id: `rev-${Date.now()}`,
      author: review.author.trim() || 'مشتري',
      rating: clampedRating,
      comment: review.comment.trim(),
      date: review.date || nowStamp(),
    },
    ...product.reviews,
  ];
  const prevTotalScore = product.rating * product.reviewCount;
  const nextCount = product.reviewCount + 1;
  const nextAverage = Number(((prevTotalScore + clampedRating) / nextCount).toFixed(1));

  return {
    ...product,
    rating: nextAverage,
    reviewCount: nextCount,
    reviews: nextReviews,
  };
}

/** Local (Palestine) calendar date as YYYY-MM-DD, matching SQL local_today(). */
export function localDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hebron' }).format(date);
}

/** Same day next month, clamped to month end (Jan 31 -> Feb 28). Matches SQL add_plan_month(). */
export function addPlanMonths(ymd: string, months: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1)); // first day of the target month
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return first.toISOString().slice(0, 10);
}

export function addPlanMonth(ymd: string): string {
  return addPlanMonths(ymd, 1);
}

/** Yearly price = 12 x monthly x (100 - discount) / 100, rounded to 2 decimals. Matches the server. */
export function yearlyPrice(monthlyPrice: number, discountPercent: number): number {
  const pct = Math.min(90, Math.max(0, discountPercent));
  return Math.round(monthlyPrice * 12 * (100 - pct)) / 100;
}

/** What a yearly subscriber saves versus paying monthly for 12 months. */
export function yearlySaving(monthlyPrice: number, discountPercent: number): number {
  return Math.round((monthlyPrice * 12 - yearlyPrice(monthlyPrice, discountPercent)) * 100) / 100;
}

/** Plans at or above this product limit are shown as unlimited (legacy 999 and the 1,000,000 Ultra value). */
export const UNLIMITED_PRODUCTS_FROM = 999;

export function isUnlimitedProducts(maxProducts: number): boolean {
  return maxProducts >= UNLIMITED_PRODUCTS_FROM;
}

/** Product limit as text: a number, or "غير محدود" for unlimited plans. */
export function formatMaxProducts(maxProducts: number): string {
  return isUnlimitedProducts(maxProducts) ? 'غير محدود' : String(maxProducts);
}

/** Rating text: "جديد" until there is at least one review, so an empty store never shows a fake 5.0. */
export function formatRating(rating: number, reviewCount: number): string {
  return reviewCount > 0 ? rating.toFixed(1) : 'جديد';
}

/** Live product count per category (non-archived products), instead of the stale DB counter. */
export function countProductsInCategory(
  products: Array<Pick<Product, 'categoryId' | 'archived'>>,
  categoryId: string
): number {
  return products.filter((p) => p.categoryId === categoryId && !p.archived).length;
}

export function totalPages(itemCount: number, pageSize: number): number {
  return Math.max(1, Math.ceil(itemCount / pageSize));
}

export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
  const safePage = Math.min(Math.max(1, page), totalPages(items.length, pageSize));
  return items.slice((safePage - 1) * pageSize, safePage * pageSize);
}

export const PROBLEM_TYPE_OPTIONS: { id: import('../types/marketplace').ProblemTypeKey; label: string }[] = [
  { id: 'order', label: 'مشكلة في طلب' },
  { id: 'payment', label: 'مشكلة في الدفع' },
  { id: 'product', label: 'مشكلة في منتج' },
  { id: 'store', label: 'مشكلة في متجر' },
  { id: 'delivery', label: 'مشكلة في التوصيل' },
  { id: 'account', label: 'مشكلة في الحساب' },
  { id: 'technical', label: 'مشكلة تقنية في التطبيق' },
  { id: 'other', label: 'أخرى' },
];

export const PROBLEM_REPORT_STATUS_LABELS: Record<import('../types/marketplace').ProblemReportStatus, string> = {
  new: 'جديد',
  in_progress: 'قيد المعالجة',
  answered: 'تم الرد',
  resolved: 'تم الحل',
};

export function generateOrderNumber(random: () => number = Math.random): string {
  return `#SG-${Math.floor(100000 + random() * 900000)}`;
}

export function planProductsFeature(maxProducts: number): string {
  return maxProducts >= 1000000 ? 'منتجات غير محدودة' : `حتى ${maxProducts} منتجاً`;
}

/**
 * Palestinian mobile numbers only (059 / 056, 10 digits). Accepts spaces, dashes,
 * +970 / 00970 / 970 prefixes. Returns the local form 05xxxxxxxx, or null when invalid.
 */
export function normalizePalestinePhone(input: string): string | null {
  let d = input.replace(/[\s\-().]/g, '');
  // Arabic-Indic digits
  d = d.replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660));
  d = d.replace(/^\+/, '').replace(/^00/, '');
  if (d.startsWith('970')) d = '0' + d.slice(3);
  else if (/^5[69]\d{7}$/.test(d)) d = '0' + d;
  return /^05[69]\d{7}$/.test(d) ? d : null;
}

/** International form for wa.me links, e.g. 970599123456. */
export function whatsappDigits(phone: string): string {
  const local = normalizePalestinePhone(phone);
  if (local) return '970' + local.slice(1);
  return phone.replace(/\D/g, '');
}

// ---- Product variants (Phase 2) ----

/** The variant matching a color/size pick, tolerating empty sides. */
export function findVariant(
  product: Pick<Product, 'variants'>,
  color: string,
  size: string
): ProductVariant | undefined {
  return product.variants.find((v) => v.color === color && v.size === size);
}

/** Price the buyer pays for a variant: its override, else the product price. */
export function effectiveVariantPrice(
  product: Pick<Product, 'price'>,
  variant: ProductVariant
): number {
  return variant.price ?? product.price;
}

/** Distinct non-empty colors across variants, in first-seen order. */
export function variantColors(product: Pick<Product, 'variants'>): string[] {
  const seen: string[] = [];
  for (const v of product.variants) {
    if (v.color && !seen.includes(v.color)) seen.push(v.color);
  }
  return seen;
}

/** Distinct non-empty sizes offered for a color ('' color = every variant). */
export function variantSizesForColor(product: Pick<Product, 'variants'>, color: string): string[] {
  const seen: string[] = [];
  for (const v of product.variants) {
    if (v.size && (color === '' || v.color === color) && !seen.includes(v.size)) seen.push(v.size);
  }
  return seen;
}

/**
 * Stock that backs the current pick. A product with variants has no single
 * stock number: with color+size chosen it is that variant's stock, otherwise
 * the sum (used for badges before the buyer finishes choosing).
 */
export function displayStock(
  product: Pick<Product, 'variants' | 'stock'>,
  color = '',
  size = ''
): number {
  if (product.variants.length === 0) return product.stock;
  const match = findVariant(product, color, size);
  if (match) return match.stock;
  return product.variants.reduce((n, v) => n + v.stock, 0);
}

/** Images to show for a color pick: its dedicated set when defined, else the product gallery. */
export function imagesForColor(
  product: Pick<Product, 'images' | 'colorImages'>,
  color: string
): string[] {
  const byColor = color ? product.colorImages?.[color] : undefined;
  return byColor && byColor.length > 0 ? byColor : product.images;
}

/** The stock level at or below which the merchant is alerted (matches the DB default). */
export function effectiveLowStockThreshold(
  product: Pick<Product, 'lowStockThreshold'>,
  variant?: Pick<ProductVariant, 'lowStockThreshold'>
): number {
  return variant?.lowStockThreshold ?? product.lowStockThreshold ?? 3;
}

/** True when a product is at/below its alert line (variant-aware). */
export function isLowStock(product: Pick<Product, 'variants' | 'stock' | 'lowStockThreshold'>): boolean {
  if (product.variants.length === 0) {
    return product.stock <= effectiveLowStockThreshold(product);
  }
  return product.variants.some((v) => v.stock <= effectiveLowStockThreshold(product, v));
}

// ---- Scheduled sale offers (Phase 3) ----

/** The live sale price when now is inside the window, else undefined. */
export function activeSalePrice(
  product: Pick<Product, 'salePrice' | 'saleStartsAt' | 'saleEndsAt'>,
  now: Date = new Date()
): number | undefined {
  if (product.salePrice == null || product.salePrice < 0) return undefined;
  if (product.saleStartsAt && now < new Date(product.saleStartsAt)) return undefined;
  if (product.saleEndsAt && now > new Date(product.saleEndsAt)) return undefined;
  return product.salePrice;
}

/** Selling price of a plain product today (sale-aware). Variant overrides win over this. */
export function effectiveProductPrice(
  product: Pick<Product, 'price' | 'salePrice' | 'saleStartsAt' | 'saleEndsAt'>,
  now: Date = new Date()
): number {
  return activeSalePrice(product, now) ?? product.price;
}


// ---- Cart re-validation against live data ----

export interface CartRevalidationResult {
  carts: Record<string, CartItem[]>;
  notices: string[];
  changed: boolean;
}

/**
 * Compares saved cart lines with the live product list. Prices and names follow the cloud, quantities
 * are clamped to real stock, and lines for products that are gone, hidden, or sold out are removed with
 * a plain-language notice. Returns the same object when nothing changed.
 */
export function reconcileCartWithProducts(
  carts: Record<string, CartItem[]>,
  products: Product[],
  now: Date = new Date()
): CartRevalidationResult {
  const notices: string[] = [];
  // An empty live list is never a reason to wipe a cart (failed or partial load).
  if (products.length === 0) return { carts, notices, changed: false };
  const byId = new Map(products.map((p) => [p.id, p]));
  const next: Record<string, CartItem[]> = {};
  let changed = false;

  for (const [storeId, items] of Object.entries(carts)) {
    const kept: CartItem[] = [];
    for (const item of items) {
      const product = byId.get(item.productId);
      if (!product || product.archived || !product.available || product.pausedByPlan) {
        notices.push(`"${item.name}" لم يعد متاحاً وتم حذفه من السلة.`);
        changed = true;
        continue;
      }
      const variant = item.variantId ? product.variants.find((v) => v.id === item.variantId) : undefined;
      if (item.variantId && !variant) {
        notices.push(`خيارات "${item.name}" تغيّرت، احذفه وأضفه من جديد.`);
        kept.push(item);
        continue;
      }
      const livePrice = variant ? effectiveVariantPrice(product, variant) : effectiveProductPrice(product, now);
      const stock = variant ? variant.stock : product.stock;
      if (stock <= 0) {
        notices.push(`"${item.name}" نفدت كميته وتم حذفه من السلة.`);
        changed = true;
        continue;
      }
      let line = item;
      if (line.quantity > stock) {
        notices.push(`المتوفر ${stock} فقط من "${item.name}"، عُدّلت الكمية.`);
        line = { ...line, quantity: stock };
        changed = true;
      }
      if (line.price !== livePrice) {
        notices.push(`تغيّر سعر "${item.name}" من ${item.price} إلى ${livePrice} ₪.`);
        line = { ...line, price: livePrice };
        changed = true;
      }
      if (line.name !== product.name) {
        line = { ...line, name: product.name };
        changed = true;
      }
      kept.push(line);
    }
    if (kept.length > 0) next[storeId] = kept;
  }
  return changed ? { carts: next, notices, changed } : { carts, notices, changed: false };
}

/**
 * Fair ad rotation: every browser session draws one random seed (kept for the whole session so the
 * page does not reshuffle while the buyer browses). Sponsored items are ordered by a hash of
 * seed + id, so no merchant always wins and each gets turns across sessions.
 */
export function sessionAdSeed(): string {
  const KEY = 'souqna_ad_seed';
  try {
    const old = window.sessionStorage.getItem(KEY);
    if (old) return old;
    const s = Math.random().toString(36).slice(2, 10);
    window.sessionStorage.setItem(KEY, s);
    return s;
  } catch {
    return 'static';
  }
}

export function adRotationKey(seed: string, id: string): number {
  let h = 2166136261;
  const str = `${seed}:${id}`;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/** Picks up to `limit` sponsored items, one per store per round, in seeded random order. */
export function pickFeaturedRotation<T extends { id: string; storeId: string }>(items: T[], seed: string, limit: number): T[] {
  const byStore = new Map<string, T[]>();
  for (const it of items) byStore.set(it.storeId, [...(byStore.get(it.storeId) ?? []), it]);
  const groups = [...byStore.entries()]
    .sort((a, b) => adRotationKey(seed, a[0]) - adRotationKey(seed, b[0]))
    .map(([, list]) => [...list].sort((a, b) => adRotationKey(seed, a.id) - adRotationKey(seed, b.id)));
  const out: T[] = [];
  for (let round = 0; out.length < limit; round += 1) {
    let added = false;
    for (const g of groups) {
      if (g[round] && out.length < limit) {
        out.push(g[round]);
        added = true;
      }
    }
    if (!added) break;
  }
  return out;
}
