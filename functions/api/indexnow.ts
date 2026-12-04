import { PagesContext, checkRateLimit, json } from '../_shared';
import { SITE, getAllProductIds, getAllStoresLite } from '../_seo';

// POST /api/indexnow { paths: ["/store/x", "/product/<uuid>"] }
// Called after a store/product is saved. Only public URLs that really exist are forwarded to
// Bing/Yandex (IndexNow). The key is public by design (served at /<key>.txt).
const KEY = '02f99faeff5fa407431e083f9ccd5d5a';

export const onRequestPost = async (ctx: PagesContext) => {
  const body = (await ctx.request.json().catch(() => ({}))) as { paths?: string[] };
  const wanted = (Array.isArray(body.paths) ? body.paths : []).slice(0, 20).map(String);
  if (!wanted.length) return json({ ok: false }, 400);
  if (!(await checkRateLimit(ctx, 'indexnow', 60, 3600))) return json({ ok: false, error: 'rate_limited' }, 429);
  const [stores, products] = await Promise.all([getAllStoresLite(ctx), getAllProductIds(ctx)]);
  const live = new Set<string>(['/', ...stores.map((s) => `/store/${s.username}`), ...products.map((p) => `/product/${p.id}`)]);
  const urlList = wanted.filter((p) => live.has(p)).map((p) => SITE + p);
  if (!urlList.length) return json({ ok: true, submitted: 0 });
  const res = await fetch('https://api.indexnow.org/IndexNow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: 'souqnaps.com', key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList }),
  }).catch(() => null);
  return json({ ok: !!res && res.status < 300, submitted: urlList.length, status: res?.status ?? 0 });
};
