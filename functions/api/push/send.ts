import { json, PagesContext, supabaseRest } from '../../_shared';
import { sendWebPush } from './_webpush';

// POST /api/push/send - server-to-server only (Authorization: Bearer PUSH_SEND_SECRET).
// Body: { user_id, title, body, data }. Fans out to all of the user's subscriptions.
export async function onRequestPost(ctx: PagesContext) {
  const secret = ctx.env.PUSH_SEND_SECRET?.trim();
  if (!secret) return json({ error: 'push not configured' }, 503);
  const authHeader = ctx.request.headers.get('Authorization') || '';
  if (authHeader !== `Bearer ${secret}`) return json({ error: 'forbidden' }, 403);

  let body: { user_id?: string; title?: string; body?: string; data?: unknown };
  try {
    body = await ctx.request.json();
  } catch {
    return json({ error: 'invalid body' }, 400);
  }
  if (!body.user_id || !body.title) return json({ error: 'user_id and title required' }, 400);

  const res = await supabaseRest(ctx, 'rpc/get_push_subscriptions', {
    method: 'POST',
    body: { p_secret: secret, p_user_id: body.user_id },
  });
  if (!res?.ok || !Array.isArray(res.data)) return json({ error: 'lookup failed' }, 500);

  const subs = res.data as Array<{ endpoint: string; p256dh: string; auth: string }>;
  const payload = JSON.stringify({
    title: body.title,
    body: body.body || '',
    data: body.data || {},
  });

  let sent = 0;
  const stale: string[] = [];
  for (const sub of subs) {
    try {
      const status = await sendWebPush(ctx, sub.endpoint, { p256dh: sub.p256dh, auth: sub.auth }, payload);
      if (status === 404 || status === 410) stale.push(sub.endpoint);
      else if (status >= 200 && status < 300) sent++;
    } catch {
      // best-effort per subscription
    }
  }
  for (const endpoint of stale) {
    await supabaseRest(ctx, 'rpc/delete_push_subscription', {
      method: 'POST',
      body: { p_secret: secret, p_endpoint: endpoint },
    });
  }
  return json({ ok: true, sent, removed: stale.length });
}
