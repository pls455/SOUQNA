import { json, PagesContext } from '../../_shared';

// GET /api/push/vapid-key -> { key } for clients to subscribe.
export async function onRequestGet(ctx: PagesContext) {
  const key = ctx.env.VAPID_PUBLIC_KEY?.trim();
  if (!key) return json({ error: 'push not configured' }, 503);
  return json({ key });
}
