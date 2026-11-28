import { json, PagesContext, supabaseRest } from '../../_shared';

async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

type PayunitEvent = {
  type?: string;
  data?: {
    external_ref?: string;
    invoice_id?: string;
    status?: string;
    amount?: string;
    payment?: { reference?: string };
  };
};

/**
 * Payunit webhook receiver.
 * Verifies Payunit-Signature (HMAC-SHA256 of "<timestamp>.<raw body>" with
 * the whsec_ secret) and a 300s timestamp tolerance, dedupes by event id,
 * and activates the plan only on invoice.paid through the guarded RPC.
 * Always answers quickly; Payunit retries up to 8 times on non-2xx.
 */
export const onRequestPost = async (ctx: PagesContext) => {
  const secret = ctx.env.KARAM_PAY_WEBHOOK_SECRET?.trim();
  if (!secret) return json({ ok: false, error: 'webhook not configured' }, 503);

  const eventId = ctx.request.headers.get('Payunit-Event-Id')?.trim() || '';
  const timestamp = ctx.request.headers.get('Payunit-Timestamp')?.trim() || '';
  const signatureHeader = ctx.request.headers.get('Payunit-Signature')?.trim() || '';
  if (!eventId || !timestamp || !signatureHeader) return json({ ok: false, error: 'missing headers' }, 400);

  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) {
    return json({ ok: false, error: 'stale timestamp' }, 401);
  }

  const rawBody = await ctx.request.text();
  const expectedHex = await hmacSha256Hex(secret, `${timestamp}.${rawBody}`);
  const presented = /^v1=([0-9a-fA-F]{64})$/.exec(signatureHeader)?.[1]?.toLowerCase() || '';
  if (!presented || !timingSafeEqual(presented, expectedHex)) {
    return json({ ok: false, error: 'bad signature' }, 401);
  }

  const event = JSON.parse(rawBody || '{}') as PayunitEvent;
  if (event.type !== 'invoice.paid') {
    // Verified but not actionable for us; acknowledge so retries stop.
    return json({ ok: true, ignored: event.type || 'unknown' });
  }

  const paymentId = event.data?.external_ref?.trim() || '';
  if (!paymentId) return json({ ok: false, error: 'missing external_ref' }, 400);

  const activationSecret = ctx.env.PAYUNIT_ACTIVATION_SECRET?.trim();
  if (!activationSecret) return json({ ok: false, error: 'activation not configured' }, 503);

  const result = await supabaseRest(ctx, 'rpc/payunit_activate_invoice_paid', {
    method: 'POST',
    body: {
      p_secret: activationSecret,
      p_event_id: eventId,
      p_payment_id: paymentId,
      p_reference: event.data?.payment?.reference || null,
    },
  });
  if (!result || !result.ok) {
    // 5xx so Payunit retries; the RPC is idempotent by event id.
    return json({ ok: false, error: 'activation failed' }, 500);
  }
  return json({ ok: true });
};
