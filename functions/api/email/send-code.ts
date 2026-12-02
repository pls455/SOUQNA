// POST /api/email/send-code { email, purpose }
// Emails a 6-digit verification code (valid 10 minutes) to prove ownership of
// an email address before buyer/merchant signup or staff confirmation.
// Codes are stored hashed, rate-limited per email (5/hour) and globally
// (100/hour). Plain text only. Returns 501 email_not_configured until the
// Resend env vars are set.
import { PagesContext, json } from '../../_shared';
import { mailProvider, sendPlainTextEmail } from '../../_mail';

const PURPOSES = ['buyer_signup', 'merchant_signup', 'staff_confirm'] as const;
type Purpose = (typeof PURPOSES)[number];

const PURPOSE_AR: Record<Purpose, string> = {
  buyer_signup: 'إنشاء حساب مشتري',
  merchant_signup: 'تسجيل متجر جديد',
  staff_confirm: 'تأكيد حساب موظف',
};

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequestPost(ctx: PagesContext) {
  const supabaseUrl = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceKey = ctx.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) return json({ ok: false, error: 'failed' }, 503);
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };

  let payload: { email?: string; purpose?: string };
  try {
    payload = (await ctx.request.json()) as typeof payload;
  } catch {
    return json({ ok: false, error: 'failed' }, 400);
  }
  const email = String(payload.email || '').trim().toLowerCase();
  const purpose = String(payload.purpose || '') as Purpose;
  if (!PURPOSES.includes(purpose) || email.length > 320 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return json({ ok: false, error: 'failed' }, 400);
  }

  const cfg = mailProvider(ctx.env);
  if (cfg.provider === 'none') return json({ ok: false, error: 'email_not_configured' }, 501);

  // Per-email and global caps against mail-bombing.
  for (const [key, limit] of [[`verifymail:${email}`, 5], ['verifymail-global', 100]] as Array<[string, number]>) {
    const rl = await fetch(`${supabaseUrl}/rest/v1/rpc/check_rate_limit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_key: key, p_limit: limit, p_window_seconds: 3600 }),
    });
    if (!rl.ok || (await rl.json()) !== true) return json({ ok: false, error: 'rate_limited' }, 429);
  }

  // Invalidate older unconsumed codes for this email+purpose.
  await fetch(
    `${supabaseUrl}/rest/v1/email_verification_codes?email=eq.${encodeURIComponent(email)}&purpose=eq.${purpose}&consumed_at=is.null`,
    { method: 'DELETE', headers }
  );

  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
  const insert = await fetch(`${supabaseUrl}/rest/v1/email_verification_codes`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({
      email,
      purpose,
      code_hash: await sha256Hex(`${purpose}:${email}:${code}`),
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    }),
  });
  if (!insert.ok) return json({ ok: false, error: 'failed' }, 502);

  const sent = await sendPlainTextEmail(
    cfg,
    email,
    `رمز التحقق من SOUQNA: ${code}`,
    [
      'مرحباً،',
      '',
      `رمز التحقق الخاص بك لـ${PURPOSE_AR[purpose]} في سوقنا هو:`,
      '',
      code,
      '',
      'الرمز صالح لمدة 10 دقائق. إذا لم تطلب هذا الرمز، تجاهل هذه الرسالة.',
      '',
      'فريق SOUQNA',
    ].join('\n')
  );
  if (!sent) return json({ ok: false, error: 'failed' }, 502);
  return json({ ok: true });
}
