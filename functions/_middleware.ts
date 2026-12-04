import { PagesContext } from './_shared';

/** www.souqnaps.com -> souqnaps.com (301, path and query kept). */
export const onRequest = async (ctx: PagesContext & { next: () => Promise<Response> }) => {
  const url = new URL(ctx.request.url);
  if (url.hostname === 'www.souqnaps.com') {
    url.hostname = 'souqnaps.com';
    return Response.redirect(url.toString(), 301);
  }
  return ctx.next();
};
