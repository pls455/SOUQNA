// POST /api/application-decision { applicationId }
// Called by the admin panel right after a store application was approved, rejected
// or sent back for more info. Emails the applicant (Arabic, branded) with the result.
// Safe by design: the caller must be a platform admin (checked in the database with
// the caller's own token), and the content and recipient come only from the stored
// application row. One email per application and decision per hour.
import { PagesContext, appBaseUrl, checkRateLimit, json, sendMail, supabaseRest, verifySupabaseBearer } from '../_shared';
import { renderEmail } from '../_email';

type AppRow = {
  status: string;
  store_name: string;
  owner_name: string;
  email: string;
  rejection_reason: string | null;
  info_request_note: string | null;
};

export const onRequestPost = async (ctx: PagesContext) => {
  const auth = await verifySupabaseBearer(ctx);
  if (!auth.ok) return json({ ok: false, error: 'unauthorized' }, 401);
  const isAdmin = await supabaseRest(ctx, 'rpc/is_platform_admin', { method: 'POST', body: {} });
  if (isAdmin?.data !== true) return json({ ok: false, error: 'forbidden' }, 403);

  const body = (await ctx.request.json().catch(() => ({}))) as { applicationId?: string };
  const id = String(body.applicationId || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false, error: 'bad_id' }, 400);

  const found = await supabaseRest(
    ctx,
    `store_applications?id=eq.${id}&select=status,store_name,owner_name,email,rejection_reason,info_request_note`
  );
  const app = Array.isArray(found?.data) ? (found!.data[0] as AppRow | undefined) : undefined;
  if (!app) return json({ ok: false, error: 'not_found' }, 404);
  if (!['approved', 'rejected', 'needs_info'].includes(app.status)) return json({ ok: false, error: 'not_decided' }, 409);

  // limit 2: the first call counts as 1 in check_rate_limit, so this allows exactly one send per hour.
  if (!(await checkRateLimit(ctx, `appdecision:${id}:${app.status}`, 2, 3600))) {
    return json({ ok: true, skipped: 'already_sent' });
  }

  const base = appBaseUrl(ctx);
  const greeting = `مرحباً ${app.owner_name}،`;
  let subject: string;
  let mail: ReturnType<typeof renderEmail>;
  if (app.status === 'approved') {
    subject = `تم اعتماد متجرك في سوقنا`;
    mail = renderEmail({
      preheader: `متجر "${app.store_name}" صار جاهزاً.`,
      title: 'تم اعتماد متجرك',
      greeting,
      paragraphs: [
        `يسعدنا إخبارك أن متجر "${app.store_name}" اعتُمد وصار ظاهراً للزبائن في سوقنا.`,
        'ادخل إلى لوحة التاجر وأضف منتجاتك وابدأ باستقبال الطلبات.',
      ],
      button: { label: 'فتح لوحة التاجر', url: `${base}/merchant` },
    });
  } else if (app.status === 'needs_info') {
    subject = 'نحتاج بعض المعلومات لإكمال طلب متجرك في سوقنا';
    mail = renderEmail({
      preheader: 'يرجى استكمال بيانات طلبك.',
      title: 'نحتاج معلومات إضافية',
      greeting,
      paragraphs: [
        `راجعنا طلب متجر "${app.store_name}" ونحتاج منك استكمال بعض البيانات حتى نعتمده.`,
        app.info_request_note ? `المطلوب: ${app.info_request_note}` : 'يرجى فتح لوحة التاجر ومراجعة بيانات الطلب.',
      ],
      button: { label: 'استكمال الطلب', url: `${base}/merchant` },
    });
  } else {
    subject = 'بخصوص طلب متجرك في سوقنا';
    mail = renderEmail({
      preheader: 'لم نتمكن من اعتماد الطلب حالياً.',
      title: 'لم نتمكن من اعتماد طلبك',
      greeting,
      paragraphs: [
        `بعد مراجعة طلب متجر "${app.store_name}" لم نتمكن من اعتماده حالياً.`,
        app.rejection_reason ? `السبب: ${app.rejection_reason}` : 'يمكنك التواصل معنا لمعرفة التفاصيل.',
        'يمكنك تقديم طلب جديد بعد معالجة الملاحظة.',
      ],
    });
  }
  const sent = await sendMail(ctx.env, [app.email], subject, mail.text, mail.html);
  return sent ? json({ ok: true }) : json({ ok: false, error: 'email_not_configured' }, 501);
};
