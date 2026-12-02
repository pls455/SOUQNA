// POST /api/email/verify-code { email, purpose, code }
// Checks a 6-digit code against the hashed, expiring, single-use record.
// Max 5 attempts per code; success marks it consumed (the consumed row is
// what DB guards treat as proof of a verified email for 30 minutes).
import { PagesContext, json } from '../../_shared';

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequestPost(ctx: PagesContext) {
  const supabaseUrl = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceKey = ctx.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) return json({ ok: false, error: 'failed' }, 503);
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };

  let payload: { email?: string; purpose?: string; code?: string };
  try {
    payload = (await ctx.request.json()) as typeof payload;
  } catch {
    return json({ ok: false, error: 'failed' }, 400);
  }
  const email = String(payload.email || '').trim().toLowerCase();
  const purpose = String(payload.purpose || '').trim();
  const code = String(payload.code || '').trim();
  if (!/^\d{6}$/.test(code) || !email || !purpose) return json({ ok: false, error: 'code_invalid' }, 400);

  const res = await fetch(
    `${supabaseUrl}/rest/v1/email_verification_codes?email=eq.${encodeURIComponent(email)}` +
      `&purpose=eq.${encodeURIComponent(purpose)}&consumed_at=is.null&order=created_at.desc&limit=1` +
      '&select=id,code_hash,expires_at,attempts',
    { headers }
  );
  const rows = res.ok
    ? ((await res.json()) as Array<{ id: string; code_hash: string; expires_at: string; attempts: number }>)
    : [];
  const row = rows[0];
  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    return json({ ok: false, error: 'code_invalid' }, 400);
  }
  if (row.attempts >= 5) return json({ ok: false, error: 'rate_limited' }, 429);

  const hash = await sha256Hex(`${purpose}:${email}:${code}`);
  if (hash !== row.code_hash) {
    await fetch(`${supabaseUrl}/rest/v1/email_verification_codes?id=eq.${row.id}`, {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=minimal' },
      body: JSON.stringify({ attempts: row.attempts + 1 }),
    });
    return json({ ok: false, error: 'code_invalid' }, 400);
  }

  await fetch(`${supabaseUrl}/rest/v1/email_verification_codes?id=eq.${row.id}`, {
    method: 'PATCH',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ consumed_at: new Date().toISOString() }),
  });
  return json({ ok: true });
}
