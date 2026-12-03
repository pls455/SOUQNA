import { PagesContext } from './_shared';
import { legalPage } from './_legal';

type StoreRow = { name?: string; username?: string; description?: string; region?: string; cover_image_url?: string };

function esc(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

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

  const storeMatch = path.match(/^\/store\/([^/]+)\/?$/);
  if (storeMatch) {
    const username = decodeURIComponent(storeMatch[1]).replace(/^@/, '');
    const store = await fetchStore(ctx, username);
    if (store) {
      const title = `${store.name || username} — سوقنا`;
      const desc = (store.description || `تسوّق من متجر ${store.name || username} على منصة سوقنا`).slice(0, 200);
      const image = store.cover_image_url || `${url.origin}/pwa/icon-512.png`;
      const tags = [
        `<meta property="og:title" content="${esc(title)}" />`,
        `<meta property="og:description" content="${esc(desc)}" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:url" content="${esc(url.origin + path)}" />`,
        `<meta property="og:image" content="${esc(image)}" />`,
        `<meta name="twitter:card" content="summary" />`,
        `<title>${esc(title)}</title>`,
      ].join('\n    ');
      html = html.replace(/<title>[^<]*<\/title>/, tags);
      // Drop the template's own generic OG tags so the store-specific ones win.
      // [^>] stays inside a single tag even when the tag spans lines.
      html = html.replace(/<meta[^>]*property="og:title"[^>]*>\s*\n?/g, (m) => (m.includes(esc(title)) ? m : ''));
      html = html.replace(/<meta[^>]*property="og:description"[^>]*>\s*\n?/g, (m) => (m.includes(esc(desc.slice(0, 20))) ? m : ''));
      html = html.replace(/<meta[^>]*name="twitter:card"[^>]*>\s*\n?/g, (m) => (m.includes('summary_large_image') ? '' : m));
    }
  }

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
    },
  });
};

async function fetchStore(ctx: PagesContext, username: string): Promise<StoreRow | null> {
  const supabaseUrl = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const anonKey = ctx.env.SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !anonKey) return null;
  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/stores?username=ilike.${encodeURIComponent(username)}&status=eq.approved&select=name,username,description,region,cover_image_url&limit=1`,
      { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` } }
    );
    const rows = (await res.json()) as StoreRow[];
    return Array.isArray(rows) && rows.length ? rows[0] : null;
  } catch {
    return null;
  }
}
