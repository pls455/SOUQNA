// POST /api/merchant-signup { email, password, fullName, region, phone }
// Creates a merchant account that is confirmed ONLY when the email already passed the one-time-code check
// (/api/email-otp verify, within the last 30 minutes). Nothing is trusted from the client except the
// details of the person signing up. The code row is not consumed here: the store application still needs it.
import { PagesContext, json } from '../_shared';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AdminUser = { id: string; email?: string; email_confirmed_at?: string | null };

export async function onRequestPost(ctx: PagesContext) {
  const supabaseUrl = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceKey = ctx.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) return json({ ok: false, error: 'unavailable' }, 503);
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };

  const body = (await ctx.request.json().catch(() => ({}))) as {
    email?: string; password?: string; fullName?: string; region?: string; phone?: string;
  };
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!EMAIL_RE.test(email) || email.length > 200) return json({ ok: false, error: 'bad_email' }, 400);
  if (password.length < 8 || password.length > 200) return json({ ok: false, error: 'weak_password' }, 400);

  // 1) The email must have a fresh, verified, unconsumed code.
  const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const otpRes = await fetch(
    `${supabaseUrl}/rest/v1/email_otps?select=id&email=eq.${encodeURIComponent(email)}&verified_at=gte.${encodeURIComponent(since)}&consumed_at=is.null&limit=1`,
    { headers }
  );
  if (!otpRes.ok) return json({ ok: false, error: 'unavailable' }, 503);
  const otpRows = (await otpRes.json()) as { id: string }[];
  if (!otpRows.length) return json({ ok: false, error: 'email_not_verified' }, 403);

  // 2) An unconfirmed account already holding this email cannot belong to the verified owner: replace it.
  //    A confirmed account is never touched.
  const listRes = await fetch(`${supabaseUrl}/auth/v1/admin/users?per_page=1000`, { headers });
  if (!listRes.ok) return json({ ok: false, error: 'unavailable' }, 503);
  const listed = (await listRes.json()) as { users?: AdminUser[] };
  const existing = (listed.users || []).find((u) => (u.email || '').toLowerCase() === email);
  if (existing) {
    if (existing.email_confirmed_at) return json({ ok: false, error: 'email_exists' }, 409);
    const del = await fetch(`${supabaseUrl}/auth/v1/admin/users/${existing.id}`, { method: 'DELETE', headers });
    if (!del.ok) return json({ ok: false, error: 'unavailable' }, 503);
  }

  // 3) Create the confirmed merchant account.
  const create = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: String(body.fullName || '').slice(0, 120),
        role: 'merchant',
        region: String(body.region || '').slice(0, 60),
        phone: String(body.phone || '').slice(0, 30),
      },
    }),
  });
  if (!create.ok) {
    const err = (await create.json().catch(() => ({}))) as { error_code?: string; msg?: string };
    if (err.error_code === 'email_exists') return json({ ok: false, error: 'email_exists' }, 409);
    if (err.error_code === 'weak_password') return json({ ok: false, error: 'weak_password' }, 400);
    return json({ ok: false, error: 'create_failed' }, 502);
  }
  return json({ ok: true });
}
