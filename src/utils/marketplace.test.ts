import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPlanMonths,
  countProductsInCategory,
  formatMaxProducts,
  formatRating,
  generateOrderNumber,
  planProductsFeature,
  paginate,
  PROBLEM_REPORT_STATUS_LABELS,
  PROBLEM_TYPE_OPTIONS,
  totalPages,
  yearlyPrice,
  yearlySaving,
} from './marketplace';
import {
  addToStoreCart,
  reconcileCartWithProducts,
  appendOrderTimeline,
  appendProductReview,
  nowStamp,
  addPlanMonth,
  localDateString,
  buildWhatsAppOrderMessage,
  calculateStoreCartTotals,
  canAddProductForPlan,
  filterAndSortProducts,
  updateStoreCartQuantity,
  validateStoreUsername,
} from './marketplace';
import { buildStoreAnalyticsSeries } from './analytics';
import type { CartItem, Order, Product, ProductVariant, Store } from '../types/marketplace';

const sampleStores: Store[] = [
  {
    id: 's1',
    name: 'متجر زيتون الرمال',
    username: 'Zaytoon_Gaza',
    ownerName: 'أحمد',
    email: 'a@example.com',
    phone: '0599000001',
    whatsapp: '970599000001',
    region: 'مدينة غزة',
    description: 'متجر مونة وزيت زيتون',
    coverImage: '',
    logoText: 'ز',
    verified: true,
    featured: true,
    status: 'approved',
    rating: 4.8,
    reviewCount: 12,
    workingHours: '9:00 - 19:00',
    plan: 'free',
    planStartDate: '2026-01-01',
    planEndDate: '2026-12-31',
    deliveryFees: { 'مدينة غزة': 10, 'شمال غزة': 15 },
    policies: 'استبدال خلال 3 أيام',
    orderNotificationsEnabled: true,
    views: 300,
    createdAt: '2026-01-01',
  },
  {
    id: 's2',
    name: 'ركن التقنية الحديثة',
    username: 'tech.corner',
    ownerName: 'سالم',
    email: 's@example.com',
    phone: '0599000002',
    whatsapp: '970599000002',
    region: 'خانيونس',
    description: 'متجر تقني',
    coverImage: '',
    logoText: 'ت',
    verified: false,
    featured: false,
    status: 'approved',
    rating: 4.3,
    reviewCount: 5,
    workingHours: '10:00 - 20:00',
    plan: 'business',
    planStartDate: '2026-01-01',
    planEndDate: '2026-12-31',
    deliveryFees: { 'خانيونس': 12 },
    policies: 'ضمان تشغيلي',
    orderNotificationsEnabled: true,
    views: 150,
    createdAt: '2026-01-02',
  },
];

test('validateStoreUsername enforces start letter, min length, allowed chars, and case-insensitive uniqueness', () => {
  assert.equal(validateStoreUsername('1abc', sampleStores).valid, false);
  assert.equal(validateStoreUsername('_abc', sampleStores).valid, false);
  assert.equal(validateStoreUsername('ab', sampleStores).valid, false);
  assert.equal(validateStoreUsername('gaza-shop', sampleStores).valid, false);
  assert.equal(validateStoreUsername('zaytoon_gaza', sampleStores).valid, false);
  assert.equal(validateStoreUsername('Gaza.Crafts_01', sampleStores).valid, true);
  assert.equal(
    validateStoreUsername('zaytoon_gaza', sampleStores, 's1').valid,
    true
  );
});

test('per-store cart isolates items by storeId and computes totals cleanly', () => {
  const itemA: CartItem = {
    productId: 'p1',
    storeId: 's1',
    name: 'زيت زيتون',
    price: 45,
    image: '',
    quantity: 2,
  };
  const itemB: CartItem = {
    productId: 'p2',
    storeId: 's2',
    name: 'سماعة',
    price: 120,
    image: '',
    quantity: 1,
  };

  let carts = addToStoreCart({}, itemA);
  carts = addToStoreCart(carts, itemB);
  carts = addToStoreCart(carts, { ...itemA, quantity: 1 });

  assert.equal(Object.keys(carts).length, 2);
  assert.equal(carts['s1'][0].quantity, 3);
  assert.equal(carts['s2'][0].quantity, 1);

  const s1Totals = calculateStoreCartTotals(carts['s1'], sampleStores[0], 'مدينة غزة');
  assert.equal(s1Totals.subtotal, 135);
  assert.equal(s1Totals.deliveryFee, 10);
  assert.equal(s1Totals.total, 145);

  const s1OtherRegion = calculateStoreCartTotals(carts['s1'], sampleStores[0], 'رفح');
  assert.equal(s1OtherRegion.deliveryFee, null);
  assert.equal(s1OtherRegion.total, 135);

  carts = updateStoreCartQuantity(carts, 's2', 'p2', -1);
  assert.equal(carts['s2'], undefined);
});

test('buildWhatsAppOrderMessage includes items, currency, and address', () => {
  const msg = buildWhatsAppOrderMessage({
    storeName: 'متجر زيتون الرمال',
    orderNumber: '#SG-1048',
    customerName: 'خالد',
    customerPhone: '0599123456',
    region: 'مدينة غزة',
    address: 'الرمال - قرب مفترق السرايا',
    items: [
      {
        productId: 'p1',
        storeId: 's1',
        name: 'زيت زيتون بكر',
        price: 50,
        image: '',
        quantity: 2,
        selectedSize: '1 لتر',
      },
    ],
    subtotal: 100,
    deliveryFee: 10,
    total: 110,
  });

  assert.match(msg, /#SG-1048/);
  assert.match(msg, /زيت زيتون بكر \(1 لتر\) × 2 = 100 ₪/);
  assert.match(msg, /الإجمالي التقديري: 110 ₪/);
});

test('plan product cap and product filtering work accurately', () => {
  assert.equal(canAddProductForPlan('free', 49), true);
  assert.equal(canAddProductForPlan('free', 50), false);
  assert.equal(canAddProductForPlan('business', 989), true);
  assert.equal(canAddProductForPlan('business', 990), false);
  assert.equal(canAddProductForPlan('ultra', 100000), true);

  const products: Product[] = [
    {
      id: 'p1',
      storeId: 's1',
      categoryId: 'c1',
      name: 'زيت زيتون فاخر',
      description: 'عصرة أولى',
      price: 60,
      images: [],
      sizes: [],
      colors: [],
      stock: 10,
      available: true,
      archived: false,
      views: 40,
      rating: 4.9,
      reviewCount: 4,
      createdAt: '2026-11-20',
      reviews: [],
      variants: [],
    },
    {
      id: 'p2',
      storeId: 's2',
      categoryId: 'c2',
      name: 'سماعة لاسلكية',
      description: 'صوت نقي',
      price: 150,
      images: [],
      sizes: [],
      colors: [],
      stock: 5,
      available: true,
      archived: false,
      views: 95,
      rating: 4.5,
      reviewCount: 2,
      createdAt: '2026-11-25',
      reviews: [],
      variants: [],
    },
  ];

  const byRegion = filterAndSortProducts(products, sampleStores, {
    region: 'مدينة غزة',
    sortBy: 'views',
  });
  assert.equal(byRegion.length, 1);
  assert.equal(byRegion[0].id, 'p1');
});

test('appendOrderTimeline records status transition cleanly', () => {
  const baseOrder: Order = {
    id: 'o1',
    orderNumber: '#SG-1001',
    storeId: 's1',
    storeName: 'متجر زيتون الرمال',
    customerName: 'منى',
    customerPhone: '0599111222',
    region: 'مدينة غزة',
    address: 'تل الهوا',
    channel: 'platform',
    isGuest: true,
    items: [],
    subtotal: 50,
    deliveryFee: 10,
    total: 60,
    status: 'new',
    timeline: [{ status: 'new', label: 'طلب جديد', timestamp: '10:00', actor: 'المشتري' }],
    createdAt: '2026-11-27',
  };

  const updated = appendOrderTimeline(baseOrder, 'accepted', 'التاجر', 'تم تأكيد التوفر', '10:15');
  assert.equal(updated.status, 'accepted');
  assert.equal(updated.timeline.length, 2);
  assert.equal(updated.timeline[1].label, 'مقبول');
});

test('appendProductReview recalculates average rating and review count', () => {
  const product: Product = {
    id: 'p1',
    storeId: 's1',
    categoryId: 'c1',
    name: 'زيت زيتون',
    description: 'وصف',
    price: 50,
    images: [],
    sizes: [],
    colors: [],
    stock: 5,
    available: true,
    archived: false,
    views: 10,
    rating: 4.0,
    reviewCount: 1,
    createdAt: '2026-11-01',
    reviews: [],
    variants: [],
  };

  const reviewed = appendProductReview(product, {
    author: 'أحمد',
    rating: 5,
    comment: 'ممتاز جداً',
    date: '2026-11-27',
  });
  assert.equal(reviewed.reviewCount, 2);
  assert.equal(reviewed.rating, 4.5);
  assert.equal(reviewed.reviews[0].author, 'أحمد');
});

test('buildStoreAnalyticsSeries produces weekly (7d) and monthly (6m) real order datasets', () => {
  const weekly = buildStoreAnalyticsSeries({
    orders: [],
    products: [],
    period: 'week',
  });
  assert.equal(weekly.series.length, 7);
  // No orders means honest zeros, never fabricated traffic.
  assert.ok(weekly.series.every((d) => d.sales === 0 && d.orders === 0));

  const monthly = buildStoreAnalyticsSeries({
    orders: [],
    products: [],
    period: 'month',
  });
  assert.equal(monthly.series.length, 6);
  assert.equal(monthly.totalSales, 0);
  assert.equal(monthly.totalOrders, 0);

  const withOrder = buildStoreAnalyticsSeries({
    orders: [
      {
        id: 'o1',
        orderNumber: '#SG-1',
        storeId: 's1',
        storeName: 'متجر',
        customerName: 'مشتري',
        customerPhone: '0599',
        region: 'مدينة غزة',
        address: 'شارع',
        channel: 'platform',
        isGuest: true,
        items: [],
        subtotal: 50,
        deliveryFee: 10,
        total: 60,
        status: 'completed',
        timeline: [],
        createdAt: new Date().toISOString(),
      },
    ],
    products: [],
    period: 'week',
  });
  assert.equal(withOrder.totalSales, 60);
  assert.equal(withOrder.totalOrders, 1);
  assert.equal(withOrder.series[6].sales, 60);
});

test('nowStamp returns a real date-time stamp, never the placeholder', () => {
  const stamp = nowStamp(new Date('2026-11-29T10:30:00'));
  assert.notEqual(stamp, 'الآن');
  assert.match(stamp, /2026/);
  assert.match(stamp, /10:30/);
});

test('appendOrderTimeline defaults to a real timestamp', () => {
  const baseOrder: Order = {
    id: 'o1',
    orderNumber: '#SG-1001',
    storeId: 's1',
    storeName: 'متجر',
    customerName: 'ضيف',
    customerPhone: '0599000000',
    region: 'مدينة غزة',
    address: 'الرمال',
    channel: 'platform',
    isGuest: true,
    items: [],
    subtotal: 10,
    deliveryFee: 0,
    total: 10,
    status: 'new',
    timeline: [],
    createdAt: '2026-11-29',
  };
  const updated = appendOrderTimeline(baseOrder, 'accepted', 'التاجر');
  assert.notEqual(updated.timeline[0].timestamp, 'الآن');
  assert.ok(updated.timeline[0].timestamp.length > 5);
});

test('addPlanMonth is one calendar month, clamped to month end', () => {
  assert.equal(addPlanMonth('2026-11-29'), '2026-12-29');
  assert.equal(addPlanMonth('2027-01-31'), '2027-02-28');
  assert.equal(addPlanMonth('2028-01-31'), '2028-02-29');
  assert.equal(addPlanMonth('2026-12-15'), '2027-01-15');
});

test('localDateString uses Palestine time, not UTC', () => {
  // 22:30 UTC on Nov 29 is already Nov 30 in Palestine (UTC+2)
  assert.equal(localDateString(new Date('2026-11-29T22:30:00Z')), '2026-11-30');
});

test('yearly price applies the discount to 12 months', () => {
  assert.equal(yearlyPrice(15, 17), 149.4);
  assert.equal(yearlyPrice(25, 17), 249);
  assert.equal(yearlyPrice(100, 17), 996);
  assert.equal(yearlySaving(15, 17), 30.6);
  assert.equal(yearlyPrice(10, 200), 12);
});

test('addPlanMonths clamps to month end and handles yearly', () => {
  assert.equal(addPlanMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addPlanMonths('2024-02-29', 12), '2025-02-28');
  assert.equal(addPlanMonths('2026-11-29', 12), '2027-11-29');
  assert.equal(addPlanMonths('2026-12-15', 1), '2027-01-15');
});

test('formatMaxProducts shows unlimited for the Ultra limit', () => {
  assert.equal(formatMaxProducts(1000000), 'غير محدود');
  assert.equal(formatMaxProducts(999), 'غير محدود');
  assert.equal(formatMaxProducts(75), '75');
});

test('formatRating shows "جديد" until a review exists', () => {
  assert.equal(formatRating(5, 0), 'جديد');
  assert.equal(formatRating(4.25, 3), '4.3');
});

test('countProductsInCategory ignores archived products and other categories', () => {
  const products = [
    { categoryId: 'a', archived: false },
    { categoryId: 'a', archived: true },
    { categoryId: 'b', archived: false },
  ];
  assert.equal(countProductsInCategory(products, 'a'), 1);
  assert.equal(countProductsInCategory(products, 'c'), 0);
});

test('totalPages and paginate follow the real item count', () => {
  assert.equal(totalPages(0, 10), 1);
  assert.equal(totalPages(2, 10), 1);
  assert.equal(totalPages(21, 10), 3);
  const items = Array.from({ length: 12 }, (_, i) => i);
  assert.deepEqual(paginate(items, 2, 10), [10, 11]);
  assert.deepEqual(paginate(items, 9, 10), [10, 11]);
});

test('problem report types are unique and include other', () => {
  const ids = PROBLEM_TYPE_OPTIONS.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('other'));
  assert.ok(ids.length >= 5);
  assert.ok(PROBLEM_TYPE_OPTIONS.every((t) => t.label.trim().length > 0));
  assert.deepEqual(Object.keys(PROBLEM_REPORT_STATUS_LABELS).sort(), ['answered', 'in_progress', 'new', 'resolved']);
});

test('generateOrderNumber gives a 6-digit #SG number and differs between calls', () => {
  assert.match(generateOrderNumber(() => 0), /^#SG-100000$/);
  assert.match(generateOrderNumber(() => 0.999999), /^#SG-\d{6}$/);
  const set = new Set(Array.from({ length: 50 }, () => generateOrderNumber()));
  assert.ok(set.size > 45);
});

test('planProductsFeature is built from the number', () => {
  assert.equal(planProductsFeature(50), 'حتى 50 منتجاً');
  assert.equal(planProductsFeature(1000000), 'منتجات غير محدودة');
});

test('normalizePalestinePhone accepts local and international mobile forms only', async () => {
  const { normalizePalestinePhone, whatsappDigits } = await import('./marketplace.ts');
  assert.equal(normalizePalestinePhone('0599123456'), '0599123456');
  assert.equal(normalizePalestinePhone('059 912-3456'), '0599123456');
  assert.equal(normalizePalestinePhone('+970599123456'), '0599123456');
  assert.equal(normalizePalestinePhone('00970569123456'), '0569123456');
  assert.equal(normalizePalestinePhone('٠٥٩٩١٢٣٤٥٦'), '0599123456');
  assert.equal(normalizePalestinePhone('123'), null);
  assert.equal(normalizePalestinePhone('0509123456'), null);
  assert.equal(normalizePalestinePhone('059912345'), null);
  assert.equal(whatsappDigits('0599123456'), '970599123456');
});

// ---- Phase 2: product variants ----
import {
  displayStock,
  effectiveLowStockThreshold,
  effectiveVariantPrice,
  findVariant,
  imagesForColor,
  isLowStock,
  variantColors,
  variantSizesForColor,
} from './marketplace';

const v = (over: Partial<ProductVariant>): ProductVariant => ({
  id: over.id ?? `v-${Math.random()}`,
  color: over.color ?? '',
  size: over.size ?? '',
  price: over.price,
  stock: over.stock ?? 0,
  lowStockThreshold: over.lowStockThreshold,
});

const baseProduct = (over: Partial<Product>): Product => ({
  id: 'p1',
  storeId: 's1',
  categoryId: 'c1',
  name: 'منتج',
  description: '',
  price: 50,
  images: ['a.jpg', 'b.jpg'],
  sizes: [],
  colors: [],
  stock: 7,
  available: true,
  archived: false,
  variants: [],
  views: 0,
  rating: 5,
  reviewCount: 0,
  createdAt: '',
  reviews: [],
  ...over,
});

test('findVariant matches exact color+size', () => {
  const variants = [v({ id: 'v1', color: 'أحمر', size: 'M', stock: 2 }), v({ id: 'v2', color: 'أحمر', size: 'L', stock: 0 })];
  assert.equal(findVariant({ variants }, 'أحمر', 'M')?.id, 'v1');
  assert.equal(findVariant({ variants }, 'أحمر', 'XL'), undefined);
});

test('effectiveVariantPrice falls back to the product price', () => {
  const p = baseProduct({ price: 50 });
  assert.equal(effectiveVariantPrice(p, v({ price: 55 })), 55);
  assert.equal(effectiveVariantPrice(p, v({})), 50);
});

test('variantColors and variantSizesForColor keep first-seen order and skip empties', () => {
  const variants = [v({ color: 'أحمر', size: 'M' }), v({ color: 'أخضر', size: 'M' }), v({ color: 'أحمر', size: 'L' })];
  assert.deepEqual(variantColors({ variants }), ['أحمر', 'أخضر']);
  assert.deepEqual(variantSizesForColor({ variants }, 'أحمر'), ['M', 'L']);
  assert.deepEqual(variantSizesForColor({ variants }, 'أخضر'), ['M']);
});

test('displayStock sums variants until a full pick, plain products use stock', () => {
  const p = baseProduct({ stock: 7, variants: [v({ color: 'أحمر', size: 'M', stock: 2 }), v({ color: 'أحمر', size: 'L', stock: 5 })] });
  assert.equal(displayStock(p), 7);
  assert.equal(displayStock(p, 'أحمر', 'L'), 5);
  assert.equal(displayStock(baseProduct({ stock: 3 })), 3);
});

test('imagesForColor prefers the color set, falls back to the gallery', () => {
  const p = baseProduct({ images: ['a.jpg'], colorImages: { 'أحمر': ['red1.jpg', 'red2.jpg'] } });
  assert.deepEqual(imagesForColor(p, 'أحمر'), ['red1.jpg', 'red2.jpg']);
  assert.deepEqual(imagesForColor(p, 'أخضر'), ['a.jpg']);
  assert.deepEqual(imagesForColor(p, ''), ['a.jpg']);
});

test('low stock threshold: variant wins, then product, then 3', () => {
  assert.equal(effectiveLowStockThreshold({}, v({ lowStockThreshold: 5 })), 5);
  assert.equal(effectiveLowStockThreshold({ lowStockThreshold: 2 }, v({})), 2);
  assert.equal(effectiveLowStockThreshold({}), 3);
});

test('isLowStock is variant-aware', () => {
  assert.equal(isLowStock(baseProduct({ stock: 2 })), true);
  assert.equal(isLowStock(baseProduct({ stock: 4 })), false);
  assert.equal(
    isLowStock(baseProduct({ stock: 99, variants: [v({ color: 'أ', size: 'M', stock: 10 }), v({ color: 'أ', size: 'L', stock: 1 })] })),
    true
  );
});

test('reconcileCartWithProducts follows live price, stock and availability', () => {
  const base = {
    id: 'p1', storeId: 's1', categoryId: 'c', name: 'A', description: '', price: 40, images: [], sizes: [], colors: [],
    stock: 5, variants: [], available: true, archived: false, views: 0, rating: 0, reviewCount: 0, createdAt: '', reviews: [],
  } as never;
  const line = { productId: 'p1', storeId: 's1', name: 'A', price: 50, image: '', quantity: 9 };
  const r = reconcileCartWithProducts({ s1: [line] }, [base]);
  assert.equal(r.changed, true);
  assert.equal(r.carts.s1[0].price, 40);
  assert.equal(r.carts.s1[0].quantity, 5);
  assert.equal(r.notices.length, 2);
  // unchanged cart returns the same object
  const same = reconcileCartWithProducts({ s1: [{ ...line, price: 40, quantity: 2 }] }, [base]);
  assert.equal(same.changed, false);
  // gone / sold out / hidden lines are removed
  const gone = reconcileCartWithProducts({ s1: [line] }, [{ ...(base as object), id: 'other' } as never]);
  assert.deepEqual(gone.carts, {});
  const out = reconcileCartWithProducts({ s1: [line] }, [{ ...(base as object), stock: 0 } as never]);
  assert.deepEqual(out.carts, {});
  // an empty live list never wipes a cart
  const empty = reconcileCartWithProducts({ s1: [line] }, []);
  assert.equal(empty.changed, false);
  assert.equal(empty.carts.s1.length, 1);
});

test('sponsored products are listed first, chosen sort still applies inside each group', () => {
  const mk = (id: string, price: number, createdAt: string) => baseProduct({ id, price, createdAt, storeId: 's1' });
  const list = [mk('a', 10, '2026-01-01'), mk('b', 30, '2026-01-02'), mk('c', 20, '2026-01-03'), mk('d', 40, '2026-01-04')];
  const sponsored = new Set(['a', 'c']);
  const out = filterAndSortProducts(list, sampleStores, { sortBy: 'price_desc', isSponsored: (p) => sponsored.has(p.id) });
  assert.deepEqual(out.map((p) => p.id), ['c', 'a', 'd', 'b']);
  const none = filterAndSortProducts(list, sampleStores, { sortBy: 'price_desc' });
  assert.deepEqual(none.map((p) => p.id), ['d', 'b', 'c', 'a']);
});

test('ad rotation is fair: featured picks one per store per round and varies with the seed', async () => {
  const { pickFeaturedRotation, adRotationKey } = await import('./marketplace');
  const items = [
    { id: 'a1', storeId: 'A' }, { id: 'a2', storeId: 'A' }, { id: 'a3', storeId: 'A' }, { id: 'a4', storeId: 'A' },
    { id: 'b1', storeId: 'B' }, { id: 'c1', storeId: 'C' },
  ];
  const pick = pickFeaturedRotation(items, 'seed1', 4);
  assert.equal(pick.length, 4);
  assert.deepEqual(new Set(pick.slice(0, 3).map((i) => i.storeId)), new Set(['A', 'B', 'C']));
  assert.deepEqual(pickFeaturedRotation(items, 'seed1', 4), pick);
  const firsts = new Set<string>();
  for (let i = 0; i < 40; i += 1) firsts.add(pickFeaturedRotation(items, `s${i}`, 1)[0].storeId);
  assert.ok(firsts.size >= 2);
  assert.equal(adRotationKey('x', 'y'), adRotationKey('x', 'y'));
});
