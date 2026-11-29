import { checkRateLimit, envFlag, json, PagesContext, parseBillingPeriod, planChangeQuote, supabaseRest, verifySupabaseBearer } from '../../_shared';

type InviteValidation = {
  valid?: boolean;
  reason?: string;
  code_id?: string;
  discount_percent?: number;
  discount_months?: number;
};

/**
 * Manual (WhatsApp) plan payment request.
 * Creates a pending subscription payment row; the merchant then coordinates
 * payment with the platform over WhatsApp and the admin activates the plan.
 * Works while Karam Pay is disabled. When Karam Pay is enabled, merchants
 * can still choose this manual path, so it stays available either way.
 * An optional invite code discounts the amount; it is validated here and
 * redeemed only when the payment is activated, so an unpaid request never
 * burns a single-use code.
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
  const quote = await planChangeQuote(ctx, body.storeId.trim(), planId, parseBillingPeriod(body.billingPeriod));
  if (!quote) return json({ ok: false, error: 'تعذر تحديد سعر الخطة. تحقق أن المتجر مرتبط بحسابك.' }, 500);
  if (quote.kind === 'downgrade') {
    return json({ ok: false, error: 'الانتقال إلى باقة أقل يتم عند نهاية الاشتراك الحالي بدون دفع. اختر جدولة التخفيض.' }, 409);
  }
  const period = quote.period;
  const kind = quote.kind;
  let amount = quote.amount;
  if (!amount) return json({ ok: false, error: 'تعذر تحديد سعر الخطة.' }, 500);
  let invite: InviteValidation | null = null;
  const inviteCode = body.inviteCode?.trim() || '';
  if (inviteCode && (period === 'yearly' || kind === 'upgrade')) {
    return json({ ok: false, error: 'كود الدعوة متاح للاشتراك الشهري الجديد أو التجديد فقط.' }, 400);
  }
  if (inviteCode) {
    const res = await supabaseRest(ctx, 'rpc/validate_invite_code', {
      method: 'POST',
      body: { p_code: inviteCode, p_store_id: body.storeId.trim(), p_plan_id: planId },
    });
    invite = (res?.data as InviteValidation) || null;
    if (!res || !res.ok || !invite?.valid) {
      return json({ ok: false, error: invite?.reason || 'تعذر التحقق من كود الدعوة.' }, 400);
    }
    const discount = Math.min(Math.max(Number(invite.discount_percent) || 0, 0), 100);
    amount = Math.round(amount * (100 - discount)) / 100;
  }
  const paymentId = crypto.randomUUID();
  const description = `SOUQNA subscription ${planId} ${period} ${kind} (WhatsApp manual)`;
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
      billing_period: period,
      payment_kind: kind,
      ...(invite
        ? {
            invite_code_id: invite.code_id,
            discount_percent: invite.discount_percent,
            discount_months: invite.discount_months,
          }
        : {}),
    },
  }).catch(() => null);
  if (!insert || !insert.ok) {
    return json({ ok: false, error: 'تعذر تسجيل طلب الدفع. تحقق أن المتجر معتمد ومرتبط بحسابك.' }, 500);
  }
  return json({
    ok: true,
    paymentId,
    status: 'pending',
    amount,
    billingPeriod: period,
    kind,
    ...(kind === 'upgrade' ? { remainingDays: quote.remaining_days, totalDays: quote.total_days, endDate: quote.current_end_date } : {}),
    ...(invite ? { discountPercent: invite.discount_percent, discountMonths: invite.discount_months } : {}),
    karamPayEnabled: envFlag(ctx.env.KARAM_PAY_ENABLED),
  });
};
