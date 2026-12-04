import { PagesContext } from './_shared';
import { legalPage } from './_legal';
import { renderSeoPage } from './_seo';


/**
 * Catch-all: SPA fallback + share-preview injection.
 * - /store/<username>: serves the app shell with store-specific OG/Twitter
 *   meta so WhatsApp/Telegram link previews show the store, then the SPA
 *   opens that storefront on load.
 * - any other extension-less non-API path: serves the app shell (client
 *   routing handles /admin, /merchant, ...).
 * - everything else (assets, sw.js, manifest): straight to static assets.
 */
export const onRequestGet = async (ctx: PagesContext) => {
  const url = new URL(ctx.request.url);
  const path = url.pathname;
  const assets = (ctx.env as { ASSETS?: { fetch: (req: Request) => Promise<Response> } }).ASSETS;
  if (!assets) return new Response('Not found', { status: 404 });

  const isFile = /\.[a-zA-Z0-9]{1,12}$/.test(path);
  if (isFile || path.startsWith('/api/')) return assets.fetch(ctx.request);

  const legal = legalPage(path);
  if (legal) {
    return new Response(legal, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
    });
  }

  // Pages canonicalizes /index.html to / with a 308, so fetch the root.
  const shellRes = await assets.fetch(new Request(new URL('/', url.origin).toString(), ctx.request));
  let html = await shellRes.text();

  const seo = await renderSeoPage(ctx, path, html);
  if (seo) return seo;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
    },
  });
};

