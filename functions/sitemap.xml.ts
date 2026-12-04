import { SITE, xmlResponse } from './_seo';

// Sitemap index: separate child sitemaps for pages, stores and products.
export const onRequestGet = () => {
  const now = new Date().toISOString();
  return xmlResponse(
    `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['pages', 'stores', 'products']
      .map((n) => `<sitemap><loc>${SITE}/sitemap-${n}.xml</loc><lastmod>${now}</lastmod></sitemap>`)
      .join('')}</sitemapindex>`
  );
};
