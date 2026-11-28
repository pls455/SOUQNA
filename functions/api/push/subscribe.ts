import { json, PagesContext, supabaseRest } from '../../_shared';

// POST /api/push/subscribe with the user's Supabase bearer token.
// Body: { endpoint, keys: { p256dh, auth } }. Deletes itself on DELETE.
export async function onRequestPost(ctx: PagesContext) {
  const authHeader = ctx.request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return json({ error: 'auth required' }, 401);

  let body: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  try {
    body = await ctx.request.json();
  } catch {
    return json({ error: 'invalid body' }, 400);
  }
  if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
    return json({ error: 'endpoint and keys required' }, 400);
  }
  try {
    const u = new URL(body.endpoint);
    if (u.protocol !== 'https:') return json({ error: 'https endpoint required' }, 400);
  } catch {
    return json({ error: 'invalid endpoint' }, 400);
  }

  // Resolve the caller's user id from their bearer token.
  const me = await supabaseRest(ctx, 'rpc/whoami', { method: 'POST', body: {} });
  let userId: string | null = null;
  if (me?.ok && typeof me.data === 'string') userId = me.data;
  if (!userId) {
    // Fallback: read own profile id via the bearer (RLS scopes it to the caller).
    const prof = await supabaseRest(ctx, 'profiles?select=id&limit=1');
    if (prof?.ok && Array.isArray(prof.data) && prof.data[0]?.id) userId = prof.data[0].id as string;
  }
  if (!userId) return json({ error: 'could not resolve user' }, 401);

  const res = await supabaseRest(ctx, 'push_subscriptions', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: { user_id: userId, endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth },
  });
  if (!res?.ok) return json({ error: 'save failed' }, 500);
  return json({ ok: true });
}

export async function onRequestDelete(ctx: PagesContext) {
  const authHeader = ctx.request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return json({ error: 'auth required' }, 401);
  let body: { endpoint?: string };
  try {
    body = await ctx.request.json();
  } catch {
    return json({ error: 'invalid body' }, 400);
  }
  if (!body.endpoint) return json({ error: 'endpoint required' }, 400);
  await supabaseRest(ctx, `push_subscriptions?endpoint=eq.${encodeURIComponent(body.endpoint)}`, { method: 'DELETE' });
  return json({ ok: true });
}
