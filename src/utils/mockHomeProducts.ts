import type { Product } from '../types/marketplace';

/**
 * Client-side demo products for previewing home sliders. Never written to the database and
 * only enabled on Cloudflare preview hosts (*.pages.dev); the live domain never shows them.
 * Add ?mock=0 to a preview URL to see the real data only.
 */
export function mockHomeEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  if (!host.endsWith('.pages.dev')) return false;
  return new URLSearchParams(window.location.search).get('mock') !== '0';
}

const COLORS = ['#153D35', '#D5A64A', '#B54747', '#3F6C8F', '#7A5C99', '#4E8F5B', '#C9783A', '#5C6B73'];

function art(label: string, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#F6F4EE"/></linearGradient></defs><rect width="400" height="400" fill="url(#g)"/><text x="200" y="215" font-size="34" text-anchor="middle" fill="#ffffff" font-family="sans-serif">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const NAMES = ['منتج ١','منتج ٢','منتج ٣','منتج ٤','منتج ٥','منتج ٦','منتج ٧','منتج ٨','منتج ٩','منتج ١٠','عطر ورد طبيعي', 'صابون زيت الزيتون', 'حقيبة جلد يدوية', 'مزهرية خزف', 'كريم شيا للجسم', 'سماعات لاسلكية', 'شمعة معطرة', 'مطرز تراثي', 'زيت أرغان', 'محفظة جلد', 'كوب سيراميك', 'سوار فضة', 'منتج ١١','منتج ١٢'];

export function buildMockHomeProducts(): Product[] {
  const now = Date.now();
  return NAMES.map((name, i) => {
    const price = 20 + ((i * 17) % 80);
    const discounted = i % 2 === 0;
    return {
      id: `mock-${i}`,
      storeId: 'mock-store',
      categoryId: 'cat-mock',
      name: `${name} (تجريبي)`,
      description: 'منتج تجريبي للمعاينة فقط',
      price,
      compareAtPrice: discounted ? Math.round(price * 1.35) : undefined,
      images: [art(`تجريبي ${i + 1}`, COLORS[i % COLORS.length])],
      sizes: [],
      colors: [],
      stock: 10,
      variants: [],
      available: true,
      archived: false,
      views: 400 - i * 23,
      rating: 4 + (i % 2) * 0.5,
      reviewCount: 3 + i,
      soldCount: 60 - i * 4,
      createdAt: new Date(now - i * 86_400_000).toISOString(),
      reviews: [],
    } as Product;
  });
}
