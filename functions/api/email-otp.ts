// POST /api/email-otp { action: 'send' | 'verify', email, code? }
// One-time 6-digit code sent by email before a store application. Codes are stored
// hashed; the database enforces expiry (10 min), cooldown, send limits and 5 attempts.
import { PagesContext, json, sendMail } from '../_shared';
import { renderEmail } from '../_email';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function newCode(): string {
  const n = new Uint32Array(1);
  crypto.getRandomValues(n);
  return String(n[0] % 1000000).padStart(6, '0');
}

export async function onRequestPost(ctx: PagesContext) {
  const supabaseUrl = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceKey = ctx.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) return json({ ok: false, error: 'unavailable' }, 503);
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
  const rpc = async (fn: string, body: unknown) => {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(body) });
    return res.ok ? ((await res.json()) as Record<string, unknown>) : null;
  };

  const payload = (await ctx.request.json().catch(() => ({}))) as { action?: string; email?: string; code?: string };
  const email = String(payload.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 200) return json({ ok: false, error: 'bad_email' }, 400);
  const pepper = serviceKey.slice(-24);
  const hashFor = (code: string) => sha256Hex(`${code}:${email}:${pepper}`);

  if (payload.action === 'send') {
    const ip = ctx.request.headers.get('CF-Connecting-IP') || 'unknown';
    const code = newCode();
    const issued = await rpc('otp_issue', { p_email: email, p_ip_hash: (await sha256Hex(`${ip}:${pepper}`)).slice(0, 32), p_code_hash: await hashFor(code) });
    if (!issued) return json({ ok: false, error: 'unavailable' }, 503);
    if (!issued.ok) return json(issued, issued.error === 'cooldown' ? 429 : 429);
    const mail = renderEmail({
      preheader: 'رمز التحقق من بريدك في سوقنا.',
      title: 'رمز التحقق',
      paragraphs: ['اكتب هذا الرمز في صفحة التسجيل. صالح 10 دقائق.'],
      code,
      note: 'إذا لم تطلب الرمز، تجاهل هذه الرسالة. لا تشارك الرمز مع أحد.',
    });
    const sent = await sendMail(ctx.env, [email], 'رمز التحقق من بريدك - سوقنا', mail.text, mail.html);
    if (!sent) return json({ ok: false, error: 'send_failed' }, 502);
    return json({ ok: true, retry_after: 60 });
  }

  if (payload.action === 'verify') {
    const code = String(payload.code || '').replace(/\D/g, '');
    if (code.length !== 6) return json({ ok: false, error: 'invalid' }, 400);
    const res = await rpc('otp_verify', { p_email: email, p_code_hash: await hashFor(code) });
    if (!res) return json({ ok: false, error: 'unavailable' }, 503);
    return json(res, res.ok ? 200 : 400);
  }
  return json({ ok: false, error: 'bad_action' }, 400);
}
