import { appBaseUrl, checkRateLimit, envFlag, json, PagesContext, PLATFORM_PRICES, parseBillingPeriod, planChangeQuote, supabaseRest, verifySupabaseBearer } from '../../_shared';

type InviteValidation = {
  valid?: boolean;
  reason?: string;
  code_id?: string;
  discount_percent?: number;
  discount_months?: number;
};

function payunitBase(ctx: PagesContext) {
  return (ctx.env.KARAM_PAY_API_URL?.trim() || 'https://payunit.co/api/v1').replace(/\/+$/, '');
}

/**
 * Karam Pay (Payunit) subscription payment.
 * Creates the payments row first (so the webhook can always resolve it),
 * then a Payunit invoice with external_ref = our payment id and
 * Idempotency-Key = our payment id, and returns the hosted checkout URL.
 * The plan is activated ONLY by the verified webhook (or the admin's manual
 * WhatsApp path) - never by the customer's redirect.
 */
export const onRequestPost = async (ctx: PagesContext) => {
  if (!envFlag(ctx.env.KARAM_PAY_ENABLED)) {
    return json({ ok: false, error: 'بوابة Karam Pay غير مفعلة بعد.' }, 503);
  }
  const apiKey = ctx.env.KARAM_PAY_API_KEY?.trim();
  if (!apiKey) return json({ ok: false, error: 'مفتاح Karam Pay غير مضبوط على الخادم.' }, 503);
  const auth = await verifySupabaseBearer(ctx);
  if (!auth.ok) return json({ ok: false, error: 'يجب تسجيل الدخول بحساب التاجر لبدء الدفع.' }, 401);
  if (!(await checkRateLimit(ctx, `pay:${auth.userId}`, 10, 60))) {
    return json({ ok: false, error: 'محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.' }, 429);
  }
  const body = await ctx.request.json().catch(() => ({})) as {
    storeId?: string; service?: string; planId?: string; serviceId?: string; inviteCode?: string; billingPeriod?: string;
  };
  if (!body.storeId?.trim()) return json({ ok: false, error: 'معرف المتجر مطلوب.' }, 400);
  const priceKey = body.service === 'subscription' ? body.planId : body.serviceId;
  let period = parseBillingPeriod(body.billingPeriod);
  let kind: 'new' | 'renewal' | 'upgrade' = 'new';
  let amount: number | undefined;
  if (body.service === 'subscription' && (body.planId === 'pro' || body.planId === 'business' || body.planId === 'ultra')) {
    const quote = await planChangeQuote(ctx, body.storeId.trim(), body.planId, period);
    if (!quote) return json({ ok: false, error: 'تعذر تحديد سعر الخطة. تحقق أن المتجر مرتبط بحسابك.' }, 500);
    if (quote.kind === 'downgrade') {
      return json({ ok: false, error: 'الانتقال إلى باقة أقل يتم عند نهاية الاشتراك الحالي بدون دفع.' }, 409);
    }
    period = quote.period;
    kind = quote.kind;
    amount = quote.amount;
  } else {
    amount = priceKey ? PLATFORM_PRICES[priceKey] : undefined;
  }
  if (!amount || (body.service === 'subscription' && body.planId !== 'pro' && body.planId !== 'business' && body.planId !== 'ultra')) {
    return json({ ok: false, error: 'الخدمة أو الخطة غير مؤهلة للدفع.' }, 400);
  }

  // Optional invite code: validated here, discounted now, redeemed on
  // activation (webhook), so an unpaid checkout never burns a single-use code.
  let invite: InviteValidation | null = null;
  const inviteCode = body.inviteCode?.trim() || '';
  if (inviteCode && body.service === 'subscription' && (period === 'yearly' || kind === 'upgrade')) {
    return json({ ok: false, error: 'كود الدعوة متاح للاشتراك الشهري الجديد أو التجديد فقط.' }, 400);
  }
  if (inviteCode && body.service === 'subscription') {
    const res = await supabaseRest(ctx, 'rpc/validate_invite_code', {
      method: 'POST',
      body: { p_code: inviteCode, p_store_id: body.storeId.trim(), p_plan_id: body.planId },
    });
    invite = (res?.data as InviteValidation) || null;
    if (!res || !res.ok || !invite?.valid) {
      return json({ ok: false, error: invite?.reason || 'تعذر التحقق من كود الدعوة.' }, 400);
    }
    const discount = Math.min(Math.max(Number(invite.discount_percent) || 0, 0), 100);
    amount = Math.round(amount * (100 - discount)) / 100;
  }

  // Client Idempotency-Key: a retried checkout (double tap, network retry)
  // must return the existing payment, not create a duplicate invoice.
  const idemKey = (ctx.request.headers.get('Idempotency-Key') || '').trim().slice(0, 128);
  if (idemKey) {
    const existing = await supabaseRest(ctx, `payments?idempotency_key=eq.${encodeURIComponent(idemKey)}&store_id=eq.${encodeURIComponent(body.storeId!.trim())}&status=in.(pending,processing)&select=id,status,checkout_url`, { method: 'GET' }).catch(() => null);
    const row = Array.isArray(existing?.data) ? (existing!.data as { id: string; status: string; checkout_url?: string }[])[0] : undefined;
    if (row?.id) {
      return json({ ok: true, paymentId: row.id, status: row.status, checkoutUrl: row.checkout_url || null, idempotent: true });
    }
  }

  const paymentId = crypto.randomUUID();
  const description = `SOUQNA ${body.service === 'subscription' ? `subscription ${body.planId}` : body.service}`;
  const insert = await supabaseRest(ctx, 'payments', {
    method: 'POST',
    prefer: 'return=minimal',
    body: {
      id: paymentId,
      store_id: body.storeId.trim(),
      store_name: '',
      type: body.service === 'subscription' ? 'subscription' : 'service',
      description,
      amount,
      status: 'processing',
      currency: 'ILS',
      ...(idemKey ? { idempotency_key: idemKey } : {}),
      ...(body.service === 'subscription' ? { plan_id: body.planId, billing_period: period, payment_kind: kind } : {}),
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
    // Concurrent retry with the same key lost the unique race: return the winner.
    if (idemKey) {
      const winner = await supabaseRest(ctx, `payments?idempotency_key=eq.${encodeURIComponent(idemKey)}&status=in.(pending,processing)&select=id,status,checkout_url`, { method: 'GET' }).catch(() => null);
      const row = Array.isArray(winner?.data) ? (winner!.data as { id: string; status: string; checkout_url?: string }[])[0] : undefined;
      if (row?.id) {
        return json({ ok: true, paymentId: row.id, status: row.status, checkoutUrl: row.checkout_url || null, idempotent: true });
      }
    }
    return json({ ok: false, error: 'تعذر تسجيل عملية الدفع. تحقق أن المتجر معتمد ومرتبط بحسابك.' }, 500);
  }

  try {
    const upstream = await fetch(`${payunitBase(ctx)}/invoices`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'Idempotency-Key': paymentId,
      },
      body: JSON.stringify({
        amount: amount.toFixed(2),
        currency: 'ILS',
        external_ref: paymentId,
        description,
        success_url: `${appBaseUrl(ctx)}/seller/payment/pending?payment_id=${encodeURIComponent(paymentId)}`,
        cancel_url: `${appBaseUrl(ctx)}/seller/payment/failed?payment_id=${encodeURIComponent(paymentId)}`,
        metadata: { payment_id: paymentId, store_id: body.storeId.trim(), plan_id: body.planId || null },
        expires_in: 3600,
      }),
    });
    const data = await upstream.json().catch(() => ({})) as {
      id?: string; invoice_id?: string; checkout_url?: string;
      error?: { code?: string; message?: string } | string;
    };
    const invoiceId = data.id || data.invoice_id || null;
    if (!upstream.ok || !data.checkout_url) {
      const message = typeof data.error === 'string' ? data.error : data.error?.message;
      await supabaseRest(ctx, `payments?id=eq.${encodeURIComponent(paymentId)}`, {
        method: 'PATCH', prefer: 'return=minimal', body: { status: 'failed' },
      }).catch(() => null);
      return json({ ok: false, error: message || 'لم يرجع Karam Pay رابط الدفع المطلوب.' }, 502);
    }
    await supabaseRest(ctx, `payments?id=eq.${encodeURIComponent(paymentId)}`, {
      method: 'PATCH',
      prefer: 'return=minimal',
      body: { external_payment_id: invoiceId, checkout_url: data.checkout_url },
    }).catch(() => null);
    return json({ ok: true, paymentId, status: 'processing', checkoutUrl: data.checkout_url });
  } catch {
    return json({ ok: false, error: 'تعذر الاتصال ببوابة Karam Pay.' }, 502);
  }
};
