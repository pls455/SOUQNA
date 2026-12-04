import { PagesContext } from './_shared';
import { SITE, getAllProductIds, urlset, xmlResponse } from './_seo';

export const onRequestGet = async (ctx: PagesContext) =>
  xmlResponse(urlset((await getAllProductIds(ctx)).map((p) => ({ loc: `${SITE}/product/${p.id}`, lastmod: new Date(p.created_at).toISOString(), freq: 'weekly', prio: '0.6' }))));
