// POST /api/application-notify { email }
// Called (fire-and-forget) right after a merchant store application is saved.
// Sends (1) a confirmation to the applicant and (2) an alert to the SOUQNA
// admin inbox. Safe by design: the content and the recipient come only from a
// real pending application row submitted in the last 15 minutes (looked up
// with the service role key), at most one send per email per hour.
import { PagesContext, json, sendMail } from '../_shared';
import { renderEmail } from '../_email';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function onRequestPost(ctx: PagesContext) {
  const supabaseUrl = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceKey = ctx.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) return json({ ok: false, error: 'failed' }, 503);
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };

  const payload = (await ctx.request.json().catch(() => ({}))) as { email?: string };
  const email = String(payload.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 200) return json({ ok: false, error: 'failed' }, 400);

  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const res = await fetch(
    `${supabaseUrl}/rest/v1/store_applications?email=ilike.${encodeURIComponent(email.replace(/[%*_]/g, ''))}` +
      `&status=eq.pending&submitted_at=gte.${encodeURIComponent(since)}` +
      '&select=store_name,owner_name,email,phone,whatsapp,region&order=submitted_at.desc&limit=1',
    { headers }
  );
  const rows = res.ok ? ((await res.json()) as Array<Record<string, string>>) : [];
  const app = rows[0];
  if (!app) return json({ ok: false, error: 'not_found' }, 404);

  const rl = await fetch(`${supabaseUrl}/rest/v1/rpc/check_rate_limit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_key: `appnotify:${email}`, p_limit: 1, p_window_seconds: 3600 }),
  });
  if (!rl.ok || (await rl.json()) !== true) return json({ ok: true, skipped: 'already_sent' });

  const appUrl = (ctx.env.APP_URL?.trim() || new URL(ctx.request.url).origin).replace(/\/+$/, '');
  const adminEmail = ctx.env.ADMIN_NOTIFY_EMAIL?.trim() || 'souqnaps1@gmail.com';

  const applicantMail = renderEmail({
    preheader: 'استلمنا طلب متجرك وسنراجعه قريباً.',
    title: 'استلمنا طلب متجرك',
    greeting: `مرحباً ${app.owner_name}،`,
    paragraphs: [
      `شكراً لتقديمك طلب إنشاء متجر "${app.store_name}" في سوقنا.`,
      'فريقنا سيراجع الطلب وسنخبرك بالنتيجة على هذا البريد.',
    ],
    button: { label: 'متابعة حالة الطلب', url: `${appUrl}/seller` },
    note: 'إذا لم تقدّم هذا الطلب، تجاهل هذه الرسالة.',
  });
  const toApplicant = await sendMail(ctx.env, [app.email], 'استلمنا طلب متجرك في سوقنا', applicantMail.text, applicantMail.html);
  const adminMail = renderEmail({
    preheader: `طلب متجر جديد: ${app.store_name}`,
    title: 'وصل طلب متجر جديد',
    details: [
      ['المتجر', app.store_name],
      ['صاحب المتجر', app.owner_name],
      ['البريد', app.email],
      ['الهاتف', app.phone],
      ['واتساب', app.whatsapp],
      ['المنطقة', app.region],
    ],
    button: { label: 'مراجعة الطلب', url: `${appUrl}/admin` },
  });
  const toAdmin = await sendMail(ctx.env, [adminEmail], `طلب متجر جديد - ${app.store_name}`, adminMail.text, adminMail.html);
  if (!toApplicant && !toAdmin) return json({ ok: false, error: 'email_not_configured' }, 501);
  return json({ ok: true });
}
