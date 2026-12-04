// POST /api/report-notify { report_id }
// Called (fire-and-forget) right after a problem report is submitted. Emails a
// plain-text notification to the SOUQNA admin inbox so the assistant can write
// the reply from the SOUQNA email address. Unauthenticated by necessity (the
// submitter can be an anonymous buyer), so it is locked down:
//   - only ever emails the fixed admin address;
//   - content comes only from a real report row, looked up server-side with
//     the service role key (a guessed UUID yields 404, no email);
//   - one email per report (admin_notified_at dedupe);
//   - global rate limit of 30 notification emails per hour.
//
// Mail sending is pluggable and currently NOT configured: set MAIL_PROVIDER
// ("resend"), RESEND_API_KEY and MAIL_FROM (e.g. "SOUQNA <souqnaps1@gmail.com>"
// once the domain/provider allows it) in the Pages project env. Until then the
// endpoint returns 501 email_not_configured and sends nothing. The in-app
// admin notification (notifications table) already covers alerting.
import { Env, PagesContext, json } from '../_shared';
import { renderEmail } from '../_email';

const NOTIFY_LIMIT_PER_HOUR = 30;

type ProviderConfig = { provider: 'resend'; apiKey: string; from: string } | { provider: 'none' };

function mailProvider(env: Env): ProviderConfig {
  const from = env.MAIL_FROM?.trim() || '';
  const apiKey = env.RESEND_API_KEY?.trim() || '';
  if (env.MAIL_PROVIDER?.trim().toLowerCase() === 'resend' && apiKey && from) {
    return { provider: 'resend', apiKey, from };
  }
  return { provider: 'none' };
}

function oneLine(value: string, max: number) {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}

const PROBLEM_TYPE_AR: Record<string, string> = {
  order: 'مشكلة في طلب',
  payment: 'مشكلة في الدفع',
  product: 'مشكلة في منتج',
  store: 'مشكلة في متجر',
  delivery: 'مشكلة في التوصيل',
  account: 'مشكلة في الحساب',
  technical: 'مشكلة تقنية في التطبيق',
  other: 'أخرى',
};

export async function onRequestPost(ctx: PagesContext) {
  const supabaseUrl = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceKey = ctx.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) return json({ ok: false, error: 'failed' }, 503);
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };

  let payload: { report_id?: string };
  try {
    payload = (await ctx.request.json()) as typeof payload;
  } catch {
    return json({ ok: false, error: 'failed' }, 400);
  }
  const reportId = String(payload.report_id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(reportId)) return json({ ok: false, error: 'failed' }, 400);

  // Global cap so a flood of report inserts cannot flood the admin mailbox.
  const rlRes = await fetch(`${supabaseUrl}/rest/v1/rpc/check_rate_limit`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_key: 'reportnotify', p_limit: NOTIFY_LIMIT_PER_HOUR, p_window_seconds: 3600 }),
  });
  if (!rlRes.ok || (await rlRes.json()) !== true) return json({ ok: false, error: 'rate_limited' }, 429);

  const reportRes = await fetch(
    `${supabaseUrl}/rest/v1/problem_reports?id=eq.${reportId}` +
      '&select=id,problem_type,email,reporter_name,details,source,created_at,admin_notified_at',
    { headers }
  );
  const reports = reportRes.ok
    ? ((await reportRes.json()) as Array<{
        id: string;
        problem_type: string;
        email: string;
        reporter_name: string | null;
        details: string;
        source: string;
        created_at: string;
        admin_notified_at: string | null;
      }>)
    : [];
  const report = reports[0];
  if (!report) return json({ ok: false, error: 'not_found' }, 404);
  if (report.admin_notified_at) return json({ ok: true, skipped: 'already_notified' });

  const cfg = mailProvider(ctx.env);
  if (cfg.provider === 'none') return json({ ok: false, error: 'email_not_configured' }, 501);

  const adminEmail = ctx.env.ADMIN_NOTIFY_EMAIL?.trim() || 'souqnaps1@gmail.com';
  const appUrl = (ctx.env.APP_URL?.trim() || new URL(ctx.request.url).origin).replace(/\/+$/, '');
  const typeAr = PROBLEM_TYPE_AR[report.problem_type] || report.problem_type;
  const subject = oneLine(`بلاغ جديد عن مشكلة - ${typeAr}`, 140);
  const mail = renderEmail({
    preheader: `${typeAr} - ${report.reporter_name || 'بدون اسم'}`,
    title: 'بلاغ جديد عن مشكلة',
    details: [
      ['رقم البلاغ', String(report.id)],
      ['النوع', typeAr],
      ['المصدر', report.source === 'merchant' ? 'تاجر' : 'مشتري'],
      ['الاسم', report.reporter_name || '(بدون اسم)'],
      ['البريد المدخل', report.email],
      ['التاريخ', String(report.created_at)],
      ['التفاصيل', report.details],
    ],
    button: { label: 'المعالجة والرد', url: `${appUrl}/admin` },
    note: 'الرد يكتب من بريد سوقنا ويرسل إلى البريد المدخل أعلاه، ثم يسجل نص الرد في لوحة الإدارة.',
  });
  const body = mail.text;

  const sendRes = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: cfg.from, to: [adminEmail], subject, text: body, html: mail.html }),
  });
  if (!sendRes.ok) return json({ ok: false, error: 'failed' }, 502);

  await fetch(`${supabaseUrl}/rest/v1/problem_reports?id=eq.${reportId}`, {
    method: 'PATCH',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ admin_notified_at: new Date().toISOString() }),
  });
  return json({ ok: true });
}
