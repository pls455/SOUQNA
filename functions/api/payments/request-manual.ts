import { envFlag, json, PagesContext, PLATFORM_PRICES, supabaseRest, verifySupabaseBearer } from '../../_shared';

/**
 * Manual (WhatsApp) plan payment request.
 * Creates a pending subscription payment row; the merchant then coordinates
 * payment with the platform over WhatsApp and the admin activates the plan.
 * Works while Karam Pay is disabled. When Karam Pay is enabled, merchants
 * can still choose this manual path, so it stays available either way.
 */
export const onRequestPost = async (ctx: PagesContext) => {
  const auth = await verifySupabaseBearer(ctx);
  if (!auth.ok) return json({ ok: false, error: 'يجب تسجيل الدخول بحساب التاجر لبدء الطلب.' }, 401);
  const body = await ctx.request.json().catch(() => ({})) as { storeId?: string; planId?: string };
  if (!body.storeId?.trim()) return json({ ok: false, error: 'معرف المتجر مطلوب.' }, 400);
  const planId = body.planId?.trim() || '';
  if (planId !== 'pro' && planId !== 'business' && planId !== 'ultra') {
    return json({ ok: false, error: 'الخطة غير مؤهلة للدفع.' }, 400);
  }
  const amount = PLATFORM_PRICES[planId];
  const paymentId = crypto.randomUUID();
  const description = `SOUQNA subscription ${planId} (WhatsApp manual)`;
  const insert = await supabaseRest(ctx, 'payments', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id: paymentId,
      store_id: body.storeId.trim(),
      store_name: '',
      type: 'subscription',
      description,
      amount,
      status: 'pending',
      currency: 'ILS',
      plan_id: planId,
    },
  }).catch(() => null);
  if (!insert || !insert.ok) {
    return json({ ok: false, error: 'تعذر تسجيل طلب الدفع. تحقق أن المتجر معتمد ومرتبط بحسابك.' }, 500);
  }
  return json({ ok: true, paymentId, status: 'pending', amount, karamPayEnabled: envFlag(ctx.env.KARAM_PAY_ENABLED) });
};
