import { describe, expect, it } from 'vitest';
import {
  activeSalePrice,
  calculateStoreCartTotals,
  effectiveProductPrice,
  filterAndSortProducts,
  isDiscounted,
  normalizeArabic,
} from '../marketplace';
import type { CartItem, Product, Store } from '../../types/marketplace';

describe('normalizeArabic', () => {
  it('unifies hamza-on-alef variants', () => {
    expect(normalizeArabic('أحذية')).toBe(normalizeArabic('احذيه'));
    expect(normalizeArabic('إبراهيم')).toBe('ابراهيم');
    expect(normalizeArabic('آيات')).toBe('ايات');
  });
  it('maps taa marbuta and alef maqsura', () => {
    expect(normalizeArabic('قهوة')).toBe('قهوه');
    expect(normalizeArabic('فتى')).toBe('فتي');
  });
  it('strips diacritics and tatweel', () => {
    expect(normalizeArabic('مُنـتَج')).toBe('منتج');
  });
});

const store = (over: Partial<Store> = {}): Store =>
  ({
    id: 's1',
    name: 'متجر الاختبار',
    username: 'test',
    status: 'approved',
    region: 'مدينة غزة',
    rating: 4,
    reviewCount: 2,
    views: 10,
    deliveryFees: {},
    ...over,
  }) as unknown as Store;

const product = (over: Partial<Product> = {}): Product =>
  ({
    id: 'p1',
    storeId: 's1',
    categoryId: 'c1',
    name: 'أحذية رياضية',
    description: 'وصف',
    price: 50,
    images: [],
    sizes: [],
    colors: [],
    stock: 5,
    available: true,
    archived: false,
    views: 3,
    rating: 4,
    reviewCount: 1,
    createdAt: '2026-01-01',
    reviews: [],
    ...over,
  }) as Product;

describe('filterAndSortProducts', () => {
  const stores = [store()];
  const products = [
    product({ id: 'p1', price: 50, createdAt: '2026-01-01' }),
    product({ id: 'p2', price: 20, createdAt: '2026-01-03' }),
    product({ id: 'p3', price: 90, createdAt: '2026-01-02' }),
  ];

  it('matches queries with Arabic normalization', () => {
    const res = filterAndSortProducts(products, stores, { query: 'احذيه' });
    expect(res).toHaveLength(3);
  });

  it('applies price range filters', () => {
    const res = filterAndSortProducts(products, stores, { minPrice: 30, maxPrice: 80 });
    expect(res.map((p) => p.id)).toEqual(['p1']);
  });

  it('sorts by price ascending and descending', () => {
    const asc = filterAndSortProducts(products, stores, { sortBy: 'price_asc' });
    expect(asc.map((p) => p.price)).toEqual([20, 50, 90]);
    const desc = filterAndSortProducts(products, stores, { sortBy: 'price_desc' });
    expect(desc.map((p) => p.price)).toEqual([90, 50, 20]);
  });

  it('excludes archived products and unapproved stores', () => {
    const withArchived = [...products, product({ id: 'p4', archived: true })];
    expect(filterAndSortProducts(withArchived, stores, {})).toHaveLength(3);
    const suspended = [store({ status: 'suspended' })];
    expect(filterAndSortProducts(products, suspended, {})).toHaveLength(0);
  });
});

describe('calculateStoreCartTotals (order flow)', () => {
  const items: CartItem[] = [
    { productId: 'p1', storeId: 's1', name: 'أ', price: 50, image: '', quantity: 2 },
    { productId: 'p2', storeId: 's1', name: 'ب', price: 20, image: '', quantity: 1 },
  ];

  it('computes subtotal and item count', () => {
    const t = calculateStoreCartTotals(items, store(), 'مدينة غزة');
    expect(t.subtotal).toBe(120);
    expect(t.itemCount).toBe(3);
  });

  it('adds the region delivery fee when defined', () => {
    const withFee = store({ deliveryFees: { 'مدينة غزة': 10 } });
    const t = calculateStoreCartTotals(items, withFee, 'مدينة غزة');
    expect(t.deliveryFee).toBe(10);
    expect(t.total).toBe(130);
  });

  it('keeps total at subtotal when fee is unknown', () => {
    const t = calculateStoreCartTotals(items, store(), 'رفح' as never);
    expect(t.deliveryFee).toBeNull();
    expect(t.total).toBe(120);
  });
});

describe('scheduled sale offers (Phase 3)', () => {
  const base = { price: 100 };
  const now = new Date('2026-12-03T12:00:00Z');

  it('applies the sale price inside the window', () => {
    const p = { ...base, salePrice: 80, saleStartsAt: '2026-12-01T00:00:00Z', saleEndsAt: '2026-12-10T00:00:00Z' };
    expect(activeSalePrice(p, now)).toBe(80);
    expect(effectiveProductPrice(p, now)).toBe(80);
  });

  it('ignores a sale that has not started or already ended', () => {
    const future = { ...base, salePrice: 50, saleStartsAt: '2026-12-05T00:00:00Z' };
    const past = { ...base, salePrice: 50, saleEndsAt: '2026-12-01T00:00:00Z' };
    expect(activeSalePrice(future, now)).toBeUndefined();
    expect(activeSalePrice(past, now)).toBeUndefined();
    expect(effectiveProductPrice(future, now)).toBe(100);
    expect(effectiveProductPrice(past, now)).toBe(100);
  });

  it('an open-ended sale (no dates) is active immediately', () => {
    expect(activeSalePrice({ ...base, salePrice: 70 }, now)).toBe(70);
  });

  it('falls back to the base price without a sale', () => {
    const plain = { ...base, salePrice: undefined };
    expect(activeSalePrice(plain, now)).toBeUndefined();
    expect(effectiveProductPrice(plain, now)).toBe(100);
  });

  it('grants free delivery at the threshold and not below it', () => {
    const s = store({ deliveryFees: { 'مدينة غزة': 10 }, freeDeliveryAbove: 100 });
    const over = calculateStoreCartTotals(
      [{ productId: 'p1', storeId: 's1', name: 'أ', price: 100, image: '', quantity: 1 }],
      s,
      'مدينة غزة'
    );
    expect(over.deliveryFee).toBe(0);
    expect(over.total).toBe(100);
    const under = calculateStoreCartTotals(
      [{ productId: 'p1', storeId: 's1', name: 'أ', price: 90, image: '', quantity: 1 }],
      s,
      'مدينة غزة'
    );
    expect(under.deliveryFee).toBe(10);
  });

  it('never turns an unset region fee into free delivery', () => {
    const s = store({ deliveryFees: {}, freeDeliveryAbove: 100 });
    const t = calculateStoreCartTotals(
      [{ productId: 'p1', storeId: 's1', name: 'أ', price: 150, image: '', quantity: 1 }],
      s,
      'مدينة غزة'
    );
    expect(t.deliveryFee).toBeNull();
  });
});

describe('discovery filters and best_selling sort (Phase 6)', () => {
  const stores = [store()];
  const products = [
    product({ id: 'p1', colors: ['أحمر'], sizes: ['M'], stock: 3, rating: 4.5, soldCount: 40 }),
    product({ id: 'p2', colors: ['أزرق'], sizes: ['L'], stock: 0, rating: 3.5, soldCount: 5 }),
    product({
      id: 'p3',
      colors: [],
      sizes: [],
      stock: 0,
      rating: 4.9,
      soldCount: 20,
      variants: [{ id: 'v1', color: 'أسود', size: 'XL', stock: 2, price: 60 }],
    }),
  ] as Product[];

  it('filters by color from product colors or variant colors', () => {
    expect(filterAndSortProducts(products, stores, { colors: ['أحمر'] }).map((p) => p.id)).toEqual(['p1']);
    expect(filterAndSortProducts(products, stores, { colors: ['أسود'] }).map((p) => p.id)).toEqual(['p3']);
  });

  it('filters by size from product sizes or variant sizes', () => {
    expect(filterAndSortProducts(products, stores, { sizes: ['XL'] }).map((p) => p.id)).toEqual(['p3']);
    expect(filterAndSortProducts(products, stores, { sizes: ['M'] }).map((p) => p.id)).toEqual(['p1']);
  });

  it('inStockOnly keeps products with own or variant stock', () => {
    const res = filterAndSortProducts(products, stores, { inStockOnly: true });
    expect(res.map((p) => p.id).sort()).toEqual(['p1', 'p3']);
  });

  it('minRating filters below the threshold', () => {
    expect(filterAndSortProducts(products, stores, { minRating: 4 }).map((p) => p.id).sort()).toEqual([
      'p1',
      'p3',
    ]);
  });

  it('sorts by best_selling using soldCount descending', () => {
    const res = filterAndSortProducts(products, stores, { sortBy: 'best_selling' });
    expect(res.map((p) => p.id)).toEqual(['p1', 'p3', 'p2']);
  });

  it('combines multiple criteria', () => {
    const res = filterAndSortProducts(products, stores, {
      inStockOnly: true,
      minRating: 4.5,
      sortBy: 'best_selling',
    });
    expect(res.map((p) => p.id)).toEqual(['p1', 'p3']);
  });
});

describe('discounted filter', () => {
  const stores = [store()];
  const list = [
    product({ id: 'd1', price: 50, compareAtPrice: 80 }),
    product({ id: 'd2', price: 50, salePrice: 40, saleStartsAt: null, saleEndsAt: null }),
    product({ id: 'n1', price: 50 }),
    product({ id: 'n2', price: 50, compareAtPrice: 50 }),
  ];
  it('counts only real discounts', () => {
    expect(list.map((p) => isDiscounted(p))).toEqual([true, true, false, false]);
    const ids = filterAndSortProducts(list, stores, { discountedOnly: true }).map((p) => p.id).sort();
    expect(ids).toEqual(['d1', 'd2']);
  });
});
