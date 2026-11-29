import { describe, expect, it } from 'vitest';
import {
  calculateStoreCartTotals,
  filterAndSortProducts,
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
