import { checkRateLimit, createSubscriptionPayment, envFlag, json, PagesContext, parseBillingPeriod, verifySupabaseBearer } from '../../_shared';

/**
 * Manual (WhatsApp) plan payment request.
 * Creates a pending subscription payment row; the merchant then coordinates
 * payment with the platform over WhatsApp and the admin activates the plan.
 * Works while Karam Pay is disabled. When Karam Pay is enabled, merchants
 * can still choose this manual path, so it stays available either way.
 * The amount, discount (invite code, invite months or referral reward) and
 * plan change are decided in the database. A code or reward is consumed only
 * when the payment is activated, so an unpaid request never burns it.
 */
export const onRequestPost = async (ctx: PagesContext) => {
  const auth = await verifySupabaseBearer(ctx);
  if (!auth.ok) return json({ ok: false, error: 'يجب تسجيل الدخول بحساب التاجر لبدء الطلب.' }, 401);
  if (!(await checkRateLimit(ctx, `payman:${auth.userId}`, 5, 60))) {
    return json({ ok: false, error: 'محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.' }, 429);
  }
  const body = await ctx.request.json().catch(() => ({})) as { storeId?: string; planId?: string; inviteCode?: string; billingPeriod?: string };
  if (!body.storeId?.trim()) return json({ ok: false, error: 'معرف المتجر مطلوب.' }, 400);
  const planId = body.planId?.trim() || '';
  if (planId !== 'pro' && planId !== 'business' && planId !== 'ultra') {
    return json({ ok: false, error: 'الخطة غير مؤهلة للدفع.' }, 400);
  }
  // The server prices the payment (plan change quote, one discount, no
  // stacking) and inserts it. Clients cannot insert subscription payments.
  const created = await createSubscriptionPayment(ctx, {
    storeId: body.storeId.trim(),
    planId,
    period: parseBillingPeriod(body.billingPeriod),
    inviteCode: body.inviteCode?.trim() || '',
    status: 'pending',
  });
  if (!created.ok) return json({ ok: false, error: created.error }, created.status);
  const p = created.payment;
  return json({
    ok: true,
    paymentId: p.payment_id,
    status: 'pending',
    amount: p.amount,
    baseAmount: p.base_amount,
    billingPeriod: p.period,
    kind: p.kind,
    ...(p.kind === 'upgrade' ? { remainingDays: p.remaining_days, totalDays: p.total_days, endDate: p.current_end_date } : {}),
    ...(p.discount_percent ? { discountPercent: p.discount_percent, discountSource: p.discount_source, discountMonths: p.discount_months } : {}),
    karamPayEnabled: envFlag(ctx.env.KARAM_PAY_ENABLED),
  });
};
