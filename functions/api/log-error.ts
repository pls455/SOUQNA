import { checkRateLimit, json, PagesContext, supabaseRest } from '../_shared';

/**
 * Receives client-side runtime errors and stores them in error_logs.
 * No auth required (write-only table), rate-limited per IP.
 */
export const onRequestPost = async (ctx: PagesContext) => {
  const ip = ctx.request.headers.get('CF-Connecting-IP') || 'unknown';
  if (!(await checkRateLimit(ctx, `logerr:${ip}`, 10, 60))) {
    return json({ ok: false, error: 'rate_limited' }, 429);
  }
  let body: { message?: string; stack?: string; url?: string; userAgent?: string } = {};
  try {
    body = await ctx.request.json();
  } catch {
    return json({ ok: false, error: 'invalid_body' }, 400);
  }
  const message = (body.message || '').slice(0, 500);
  if (!message) return json({ ok: false, error: 'missing_message' }, 400);
  // Anonymous inserts on error_logs are revoked (audit fix Dec 2026): write
  // with the service role when configured; otherwise the caller's token
  // applies (RLS then requires an authenticated user).
  const res = await supabaseRest(ctx, 'error_logs', {
    method: 'POST',
    serviceRole: true,
    body: {
      message,
      stack: (body.stack || '').slice(0, 4000) || null,
      url: (body.url || '').slice(0, 500) || null,
      user_agent: (body.userAgent || ctx.request.headers.get('User-Agent') || '').slice(0, 300),
      source: 'client',
    },
  });
  return json({ ok: Boolean(res?.ok) }, res?.ok ? 200 : 502);
};
