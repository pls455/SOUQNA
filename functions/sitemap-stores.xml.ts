import { PagesContext } from './_shared';
import { SITE, getAllStoresLite, urlset, xmlResponse } from './_seo';

export const onRequestGet = async (ctx: PagesContext) =>
  xmlResponse(urlset((await getAllStoresLite(ctx)).map((s) => ({ loc: `${SITE}/store/${s.username}`, lastmod: new Date(s.created_at).toISOString(), freq: 'weekly', prio: '0.8' }))));
