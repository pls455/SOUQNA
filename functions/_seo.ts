// SEO / GEO rendering: real HTML for crawlers (search engines and AI answer engines
// that do not run JavaScript). The React app still takes over the same page on load.
import { PagesContext } from './_shared';

export const SITE = 'https://souqnaps.com';
const SITE_NAME = 'سوقنا';
const DEFAULT_DESC =
  'سوقنا منصة تجارة محلية في قطاع غزة: تسوّق من متاجر موثقة، واطلب مباشرة عبر واتساب، وأنشئ متجرك مجاناً.';
const DEFAULT_IMAGE = `${SITE}/pwa/icon-512.png`;

export type StoreRow = {
  id: string; name: string; username: string; description: string | null;
  region: string | null; cover_image_url: string | null; verified?: boolean;
  delivery_fees?: Record<string, number> | null;
};
export type ProductRow = {
  id: string; name: string; description: string | null; price: number; sale_price: number | null;
  images: string[] | null; store_id: string; category_id: string | null; stock: number | null;
};
export type CategoryRow = { id: string; name: string };

export function esc(v: unknown): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
export function trunc(v: string | null | undefined, n: number): string {
  const t = (v || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
}
function jsonLd(data: unknown): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

async function rest<T>(ctx: PagesContext, path: string): Promise<T[]> {
  const url = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = ctx.env.SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return [];
  try {
    const res = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    const rows = (await res.json()) as T[];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

const STORE_COLS = 'id,name,username,description,region,cover_image_url,verified,delivery_fees';
const PRODUCT_COLS = 'id,name,description,price,sale_price,images,store_id,category_id,stock';
const LIVE = 'archived=eq.false&available=eq.true&paused_by_plan=eq.false';

export const getStores = (ctx: PagesContext) =>
  rest<StoreRow>(ctx, `stores?status=eq.approved&select=${STORE_COLS}&order=created_at.asc&limit=1000`);
export const getStoreByUsername = async (ctx: PagesContext, u: string) =>
  (await rest<StoreRow>(ctx, `stores?username=ilike.${encodeURIComponent(u.replace(/[%*]/g, '').replace(/_/g, '\\_'))}&status=eq.approved&select=${STORE_COLS}&limit=1`))[0] || null;
export const getStoreProducts = (ctx: PagesContext, storeId: string) =>
  rest<ProductRow>(ctx, `products?store_id=eq.${storeId}&${LIVE}&select=${PRODUCT_COLS}&order=created_at.desc&limit=200`);
export const getLatestProducts = (ctx: PagesContext, limit = 24) =>
  rest<ProductRow>(ctx, `products?${LIVE}&select=${PRODUCT_COLS}&order=created_at.desc&limit=${limit}`);
export const getProduct = async (ctx: PagesContext, id: string) =>
  (await rest<ProductRow>(ctx, `products?id=eq.${id}&${LIVE}&select=${PRODUCT_COLS}&limit=1`))[0] || null;
export const getCategories = (ctx: PagesContext) => rest<CategoryRow>(ctx, 'categories?select=id,name&order=name.asc');
export const getAllProductIds = (ctx: PagesContext) =>
  rest<{ id: string; store_id: string; created_at: string }>(ctx, `products?${LIVE}&select=id,store_id,created_at&order=created_at.desc&limit=5000`);
export const getAllStoresLite = (ctx: PagesContext) =>
  rest<{ id: string; username: string; created_at: string }>(ctx, 'stores?status=eq.approved&select=id,username,created_at&limit=1000');

/**
 * Shipping details from the store's real per-region delivery fees (nothing invented):
 * one entry per region the store has a fee for. A store with no fees gets no shippingDetails.
 * Delivery time is not stored anywhere, so it is left out.
 */
export function shippingLd(store: StoreRow) {
  const fees = store.delivery_fees && typeof store.delivery_fees === 'object' ? Object.entries(store.delivery_fees) : [];
  const out = fees
    .filter(([region, fee]) => region && Number.isFinite(Number(fee)) && Number(fee) >= 0)
    .map(([region, fee]) => ({
      '@type': 'OfferShippingDetails',
      shippingRate: { '@type': 'MonetaryAmount', value: Number(fee).toFixed(2), currency: 'ILS' },
      shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'PS', addressRegion: region },
    }));
  return out.length ? { shippingDetails: out } : {};
}

/**
 * The site's terms say returns follow each store's own written policy, with no fixed window,
 * so the honest structured value is "unspecified" plus a link to those terms.
 */
export const RETURN_POLICY_LD = {
  hasMerchantReturnPolicy: {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'PS',
    returnPolicyCategory: 'https://schema.org/MerchantReturnUnspecified',
    merchantReturnLink: `${SITE}/terms`,
  },
};

const money = (n: number) => `${Number(n).toFixed(2).replace(/\.00$/, '')} ₪`;
export const priceOf = (p: ProductRow) => (p.sale_price != null && Number(p.sale_price) > 0 && Number(p.sale_price) < Number(p.price) ? Number(p.sale_price) : Number(p.price));

type Meta = { title: string; description: string; path: string; image?: string; type?: string; noindex?: boolean; ld?: unknown[]; body?: string };

/** Puts SEO tags in <head> and crawlable content inside #root (React replaces it on load). */
export function applyMeta(shell: string, m: Meta): string {
  const url = SITE + m.path;
  const image = m.image || DEFAULT_IMAGE;
  const tags = [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}" />`,
    `<meta name="robots" content="${m.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1'}" />`,
    m.noindex ? '' : `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="ar_AR" />`,
    `<meta property="og:type" content="${m.type || 'website'}" />`,
    `<meta property="og:title" content="${esc(m.title)}" />`,
    `<meta property="og:description" content="${esc(m.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(m.title)}" />`,
    `<meta name="twitter:description" content="${esc(m.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    ...(m.ld || []).map(jsonLd),
  ].filter(Boolean).join('\n    ');
  let html = shell
    .replace(/<title>[^<]*<\/title>/, '')
    .replace(/<meta\s+name="description"[\s\S]*?\/>\s*/, '')
    .replace(/<meta\s+property="og:[a-z_:]+"[\s\S]*?\/>\s*/g, '')
    .replace(/<meta\s+name="twitter:card"[^>]*>\s*/g, '');
  html = html.replace('</head>', `    ${tags}\n  </head>`);
  if (m.body) html = html.replace('<div id="root"></div>', `<div id="root"><div id="seo-static" style="position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0,0,0,0);clip-path:inset(50%);white-space:nowrap">${m.body}</div></div>`);
  return html;
}

const nav = `<nav aria-label="التنقل"><a href="/">الرئيسية</a> · <a href="/about">عن سوقنا</a> · <a href="/faq">أسئلة شائعة</a> · <a href="/seller">سجّل متجرك</a></nav>`;
const crumbs = (items: Array<[string, string]>) =>
  `<nav aria-label="مسار التنقل">${items.map(([n, p], i) => (i === items.length - 1 ? esc(n) : `<a href="${p}">${esc(n)}</a>`)).join(' &rsaquo; ')}</nav>`;
const crumbLd = (items: Array<[string, string]>) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + p })),
});
const productLinks = (ps: ProductRow[], stores: Map<string, StoreRow>) =>
  `<ul>${ps.map((p) => `<li><a href="/product/${p.id}">${esc(p.name)}</a> - ${money(priceOf(p))}${stores.get(p.store_id) ? ` - <a href="/store/${esc(stores.get(p.store_id)!.username)}">${esc(stores.get(p.store_id)!.name)}</a>` : ''}</li>`).join('')}</ul>`;

export const FAQ: Array<[string, string]> = [
  ['ما هي سوقنا؟', 'سوقنا منصة تجارة محلية في قطاع غزة تجمع متاجر موثقة في مكان واحد. يتصفح المشتري المنتجات ويطلب مباشرة من المتجر.'],
  ['كيف أطلب من متجر على سوقنا؟', 'اختر المنتج وأضفه إلى السلة وأكمل الطلب كضيف بدون تسجيل. يتواصل معك المتجر عبر واتساب لتأكيد الطلب والتوصيل.'],
  ['كيف يتم الدفع؟', 'الدفع والاتفاق على التوصيل يتمان مباشرة مع المتجر عبر واتساب. لا تأخذ سوقنا مبالغ الطلبات.'],
  ['كيف أفتح متجراً على سوقنا؟', 'ادخل بوابة التاجر وقدّم طلب متجر بالاسم والهاتف والمنطقة. بعد مراجعة الإدارة يظهر متجرك للمشترين. الباقة المجانية تسمح بـ 50 منتجاً.'],
  ['كم تكلفة الاشتراك للتجار؟', 'الباقة المجانية 0 شيكل، الاحترافية 15 شيكل شهرياً، الأعمال 29 شيكل شهرياً، الأعمال الفائقة 59 شيكل شهرياً. السنوي بخصم 17%.'],
  ['في أي مناطق تعمل سوقنا؟', 'مدينة غزة، شمال غزة، المحافظة الوسطى، خانيونس، ورفح.'],
];

export async function renderSeoPage(ctx: PagesContext, path: string, shell: string): Promise<Response | null> {
  const html = (body: string, status = 200, cache = 'public, max-age=0, s-maxage=300, must-revalidate') =>
    new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache, ...(status === 404 ? { 'X-Robots-Tag': 'noindex' } : {}) } });
  const p = path.replace(/\/+$/, '') || '/';

  if (p === '/') {
    const [stores, products, cats] = await Promise.all([getStores(ctx), getLatestProducts(ctx, 24), getCategories(ctx)]);
    const sm = new Map(stores.map((s) => [s.id, s]));
    const body = `<main><header><h1>سوقنا: منصة المتاجر المحلية في غزة</h1><p>${esc(DEFAULT_DESC)}</p>${nav}</header>
<section><h2>المتاجر</h2><ul>${stores.map((s) => `<li><a href="/store/${esc(s.username)}">${esc(s.name)}</a>${s.region ? ` - ${esc(s.region)}` : ''}</li>`).join('')}</ul></section>
<section><h2>أحدث المنتجات</h2>${productLinks(products, sm)}</section>
<section><h2>التصنيفات</h2><ul>${cats.map((c) => `<li>${esc(c.name)}</li>`).join('')}</ul></section></main>`;
    return html(applyMeta(shell, {
      title: 'سوقنا: تسوّق من متاجر غزة المحلية الموثقة', description: DEFAULT_DESC, path: '/', body,
      ld: [
        { '@context': 'https://schema.org', '@type': 'Organization', name: 'سوقنا', alternateName: 'SOUQNA', url: SITE, logo: `${SITE}/pwa/icon-512.png`, areaServed: { '@type': 'AdministrativeArea', name: 'قطاع غزة' } },
        { '@context': 'https://schema.org', '@type': 'WebSite', name: 'سوقنا', url: SITE, inLanguage: 'ar' },
      ],
    }));
  }

  let m = p.match(/^\/store\/([^/]+)$/);
  if (m) {
    const username = decodeURIComponent(m[1]).replace(/^@/, '');
    const store = await getStoreByUsername(ctx, username);
    if (!store) return html(applyMeta(shell, { title: 'المتجر غير موجود - سوقنا', description: DEFAULT_DESC, path: p, noindex: true }), 404);
    const products = await getStoreProducts(ctx, store.id);
    const sm = new Map([[store.id, store]]);
    const path2 = `/store/${store.username}`;
    const bc: Array<[string, string]> = [['الرئيسية', '/'], [store.name, path2]];
    const desc = trunc(store.description, 155) || `تسوّق من متجر ${store.name} على سوقنا${store.region ? ` في ${store.region}` : ''}.`;
    const body = `<main>${crumbs(bc)}<h1>${esc(store.name)}</h1>${store.region ? `<p>المنطقة: ${esc(store.region)}</p>` : ''}<p>${esc(store.description || '')}</p><h2>منتجات المتجر</h2>${productLinks(products, sm)}</main>`;
    return html(applyMeta(shell, {
      title: `${store.name} | متجر على سوقنا`, description: desc, path: path2, image: store.cover_image_url || undefined, body,
      ld: [
        { '@context': 'https://schema.org', '@type': 'Store', name: store.name, url: SITE + path2, description: desc, ...(store.cover_image_url ? { image: store.cover_image_url } : {}), ...(store.region ? { areaServed: store.region, address: { '@type': 'PostalAddress', addressRegion: store.region, addressCountry: 'PS' } } : {}) },
        crumbLd(bc),
      ],
    }));
  }

  m = p.match(/^\/product\/([0-9a-f-]{36})(?:\/[^/]*)?$/i);
  if (m) {
    const prod = await getProduct(ctx, m[1].toLowerCase());
    const store = prod ? (await getStores(ctx)).find((s) => s.id === prod.store_id) : undefined;
    if (!prod || !store) return html(applyMeta(shell, { title: 'المنتج غير موجود - سوقنا', description: DEFAULT_DESC, path: p, noindex: true }), 404);
    const path2 = `/product/${prod.id}`;
    const cats = await getCategories(ctx);
    const cat = cats.find((c) => c.id === prod.category_id);
    const bc: Array<[string, string]> = [['الرئيسية', '/'], [store.name, `/store/${store.username}`], [prod.name, path2]];
    const img = (prod.images || [])[0];
    const price = priceOf(prod);
    const desc = trunc(prod.description, 140) || `${prod.name} من متجر ${store.name} على سوقنا.`;
    const full = `${trunc(desc, 120)} السعر ${money(price)}.`;
    const body = `<main>${crumbs(bc)}<article><h1>${esc(prod.name)}</h1>${img ? `<img src="${esc(img)}" alt="${esc(prod.name)}" width="400" />` : ''}<p>السعر: ${money(price)}</p><p>${esc(prod.description || '')}</p><p>المتجر: <a href="/store/${esc(store.username)}">${esc(store.name)}</a>${cat ? ` | التصنيف: ${esc(cat.name)}` : ''}</p></article></main>`;
    return html(applyMeta(shell, {
      title: `${prod.name} - ${store.name} | سوقنا`, description: full, path: path2, image: img, type: 'product', body,
      ld: [
        { '@context': 'https://schema.org', '@type': 'Product', name: prod.name, description: desc, ...(img ? { image: (prod.images || []).slice(0, 4) } : {}), brand: { '@type': 'Brand', name: store.name },
          offers: { '@type': 'Offer', url: SITE + path2, priceCurrency: 'ILS', price: price.toFixed(2), availability: (prod.stock ?? 1) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', seller: { '@type': 'Organization', name: store.name }, ...shippingLd(store), ...RETURN_POLICY_LD } },
        crumbLd(bc),
      ],
    }));
  }

  if (p === '/about' || p === '/faq') {
    const isFaq = p === '/faq';
    const title = isFaq ? 'أسئلة شائعة عن سوقنا' : 'عن سوقنا';
    const body = isFaq
      ? `<h1>أسئلة شائعة</h1>${FAQ.map(([q, a]) => `<h2>${esc(q)}</h2><p>${esc(a)}</p>`).join('')}`
      : `<h1>عن سوقنا</h1><p>${esc(DEFAULT_DESC)}</p><p>هدفنا أن يجد أهل غزة المتاجر المحلية بسهولة، وأن يصل التاجر الصغير إلى زبائن أكثر بدون مصاريف إنشاء موقع. التسجيل مجاني، والطلب كضيف بدون حساب، والتواصل والدفع مباشرة مع المتجر عبر واتساب.</p><h2>الباقات للتجار</h2><ul><li>مجانية: 50 منتجاً</li><li>احترافية: 15 شيكل شهرياً، حتى 300 منتج</li><li>الأعمال: 29 شيكل شهرياً، حتى 990 منتجاً مع إدارة الموظفين</li><li>الأعمال الفائقة: 59 شيكل شهرياً، منتجات غير محدودة</li></ul>`;
    const doc = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body style="margin:0;background:#F6F4EE;color:#252A28;font-family:system-ui,Tahoma,sans-serif;line-height:1.9"><div id="root"><main style="max-width:720px;margin:0 auto;padding:24px 18px 60px">${nav}${body}<p><a href="/">ابدأ التسوق في سوقنا</a></p></main></div></body></html>`;
    return html(applyMeta(doc, {
      title: `${title} | سوقنا`, description: isFaq ? 'إجابات عن الطلب والدفع وفتح متجر والاشتراكات في سوقنا.' : DEFAULT_DESC, path: p,
      ld: isFaq ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] : [],
    }).replace('</head>', '</head>'));
  }

  // Private or session pages: usable by people, never indexed.
  if (/^\/(admin|seller|merchant|cart|checkout|track-order|search|categories|help|auth)(\/|$)/.test(p)) {
    return html(applyMeta(shell, { title: 'سوقنا', description: DEFAULT_DESC, path: p, noindex: true }), 200, 'public, max-age=0, must-revalidate');
  }
  // Unknown path: a real 404 (the app shell still loads so people land somewhere useful).
  return html(applyMeta(shell, { title: 'الصفحة غير موجودة - سوقنا', description: DEFAULT_DESC, path: p, noindex: true }), 404, 'public, max-age=0, must-revalidate');
}

export const urlset = (urls: Array<{ loc: string; lastmod?: string; freq?: string; prio?: string }>) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls
    .map((u) => `<url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}${u.freq ? `<changefreq>${u.freq}</changefreq>` : ''}${u.prio ? `<priority>${u.prio}</priority>` : ''}</url>`)
    .join('')}</urlset>`;
export const xmlResponse = (xml: string) =>
  new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=900' } });
