import { SITE } from './_seo';

export const onRequestGet = () =>
  new Response(
    [
      '# SOUQNA: search engines and AI answer engines are welcome on public pages.',
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /seller',
      'Disallow: /merchant',
      'Disallow: /api/',
      'Disallow: /cart',
      'Disallow: /checkout',
      'Disallow: /track-order',
      '',
      ...['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'ClaudeBot', 'Claude-SearchBot', 'Applebot', 'CCBot'].flatMap((u) => [`User-agent: ${u}`, 'Allow: /', 'Disallow: /admin', 'Disallow: /seller', 'Disallow: /merchant', 'Disallow: /api/', '']),
      `Sitemap: ${SITE}/sitemap.xml`,
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } }
  );
