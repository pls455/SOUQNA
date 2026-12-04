import { renderEmail } from '../../_email';
import { appBaseUrl, sendMail, checkRateLimit, json, PagesContext, supabaseRest, verifySupabaseBearer } from '../../_shared';

/**
 * Invite a staff member to a store (Business / Ultra only).
 *
 * 1. The caller's own session proves they own the store and its plan allows
 *    staff (read through RLS with their token, so it cannot be spoofed).
 * 2. Supabase Auth sends the invite email (service role key, server only).
 * 3. The staff_members row is inserted with the invited user's id. What the
 *    staff member may do is enforced by RLS in the database, not here.
 *
 * Needs the secret SUPABASE_SERVICE_ROLE_KEY in the Pages environment.
 * An email that already has an account is refused (never takes over an
 * existing user).
 */
type Body = {
  storeId?: string;
  name?: string;
  email?: string;
  role?: string;
  permissions?: { manageProducts?: boolean; manageOrders?: boolean; viewAnalytics?: boolean };
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const onRequestPost = async (ctx: PagesContext) => {
  const auth = await verifySupabaseBearer(ctx);
  if (!auth.ok) return json({ ok: false, error: 'يجب تسجيل الدخول بحساب صاحب المتجر.' }, 401);
  const supabaseUrl = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceKey = ctx.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    return json({ ok: false, error: 'دعوة الموظفين غير مفعّلة بعد على الخادم (مفتاح الخدمة غير مضبوط).' }, 503);
  }
  if (!(await checkRateLimit(ctx, `teaminvite:${auth.userId}`, 10, 3600))) {
    return json({ ok: false, error: 'محاولات كثيرة. حاول لاحقاً.' }, 429);
  }

  const body = (await ctx.request.json().catch(() => ({}))) as Body;
  const storeId = body.storeId?.trim() || '';
  const email = body.email?.trim().toLowerCase() || '';
  const name = body.name?.trim() || '';
  const role = body.role?.trim() || 'موظف';
  if (!/^[0-9a-f-]{36}$/i.test(storeId)) return json({ ok: false, error: 'معرف المتجر غير صالح.' }, 400);
  if (!name || !EMAIL_RE.test(email)) return json({ ok: false, error: 'الاسم والبريد الإلكتروني مطلوبان.' }, 400);
  const permissions = {
    manageProducts: body.permissions?.manageProducts === true,
    manageOrders: body.permissions?.manageOrders === true,
    viewAnalytics: body.permissions?.viewAnalytics === true,
  };

  // Ownership (database function, caller's own token) + plan (public column).
  const owns = await supabaseRest(ctx, 'rpc/is_store_owner', {
    method: 'POST',
    body: { target_store_id: storeId },
  });
  if (owns?.data !== true) return json({ ok: false, error: 'هذا المتجر ليس متجرك.' }, 403);
  const store = await supabaseRest(ctx, `stores?id=eq.${storeId}&select=id,plan`);
  const row = Array.isArray(store?.data) ? (store!.data[0] as { plan?: string } | undefined) : undefined;
  if (!row) return json({ ok: false, error: 'هذا المتجر ليس متجرك.' }, 403);
  if (row.plan !== 'business' && row.plan !== 'ultra') {
    return json({ ok: false, error: 'إضافة الموظفين متاحة في خطتي Business و Ultra فقط.' }, 403);
  }

  const admin = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };

  const invite = await fetch(`${supabaseUrl}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: admin,
    body: JSON.stringify({
      type: 'invite',
      email,
      data: { full_name: name, needs_password: true, invited_to_store: storeId },
      redirect_to: `${appBaseUrl(ctx)}/seller`,
    }),
  });
  const invited = (await invite.json().catch(() => ({}))) as { id?: string; hashed_token?: string; msg?: string; message?: string; error_description?: string };
  if (!invite.ok || !invited.id || !invited.hashed_token) {
    const msg = `${invited.msg || invited.message || invited.error_description || ''}`.toLowerCase();
    if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
      return json({ ok: false, error: 'هذا البريد مسجّل مسبقاً في سوقنا. استخدم بريداً جديداً للموظف.' }, 409);
    }
    return json({ ok: false, error: 'تعذر إرسال الدعوة.' }, 502);
  }

  const insert = await fetch(`${supabaseUrl}/rest/v1/staff_members`, {
    method: 'POST',
    headers: { ...admin, Prefer: 'return=representation' },
    body: JSON.stringify({
      store_id: storeId,
      user_id: invited.id,
      name,
      email,
      role,
      permissions,
      active: true,
    }),
  });
  if (!insert.ok) {
    // Do not leave an orphan invited account behind.
    await fetch(`${supabaseUrl}/auth/v1/admin/users/${invited.id}`, { method: 'DELETE', headers: admin }).catch(() => null);
    const dup = insert.status === 409;
    return json({ ok: false, error: dup ? 'هذا الموظف مضاف مسبقاً.' : 'تعذر حفظ الموظف.' }, dup ? 409 : 500);
  }
  // One single email: who added you, your role, and the link to set a password.
  const storeName = (await supabaseRest(ctx, `stores?id=eq.${storeId}&select=name`))?.data as Array<{ name?: string }> | undefined;
  const link = `${appBaseUrl(ctx)}/auth/confirm?token_hash=${encodeURIComponent(invited.hashed_token)}&type=invite&next=${encodeURIComponent('/seller')}`;
  const teamMail = renderEmail({
    preheader: 'تمت إضافتك إلى فريق متجر في سوقنا.',
    title: 'تمت إضافتك إلى فريق متجر',
    greeting: `مرحباً ${name}،`,
    paragraphs: [
      `تمت إضافتك بصفة "${role}" في متجر "${storeName?.[0]?.name || ''}" على سوقنا.`,
      'اضغط الزر لتعيين كلمة المرور والدخول إلى لوحة التاجر.',
    ],
    button: { label: 'تعيين كلمة المرور والدخول', url: link },
    note: 'إذا لم تكن تتوقع هذه الدعوة، تجاهل هذه الرسالة.',
  });
  const mailed = await sendMail(ctx.env, [email], 'تمت إضافتك كموظف في متجر على سوقنا', teamMail.text, teamMail.html);
  if (!mailed) {
    await fetch(`${supabaseUrl}/rest/v1/staff_members?user_id=eq.${invited.id}`, { method: 'DELETE', headers: admin }).catch(() => null);
    await fetch(`${supabaseUrl}/auth/v1/admin/users/${invited.id}`, { method: 'DELETE', headers: admin }).catch(() => null);
    return json({ ok: false, error: 'تعذر إرسال بريد الدعوة.' }, 502);
  }
  const saved = (await insert.json().catch(() => [])) as Array<{ id?: string }>;
  return json({ ok: true, staffId: saved[0]?.id ?? null });
};
