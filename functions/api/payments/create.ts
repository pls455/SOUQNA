import { appBaseUrl, checkRateLimit, envFlag, json, PagesContext, PLATFORM_PRICES, parseBillingPeriod, createSubscriptionPayment, supabaseRest, verifySupabaseBearer } from '../../_shared';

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
    storeId?: string; service?: string; planId?: string; serviceId?: string; inviteCode?: string; billingPeriod?: string; credits?: number;
  };
  if (!body.storeId?.trim()) return json({ ok: false, error: 'معرف المتجر مطلوب.' }, 400);
  const isSubscription = body.service === 'subscription';
  const storeId = body.storeId.trim();
  const idemKey = (ctx.request.headers.get('Idempotency-Key') || '').trim().slice(0, 128);
  let paymentId = '';
  let amount: number | undefined;
  let description = '';
  let planForInvoice: string | null = null;

  if (isSubscription) {
    if (body.planId !== 'pro' && body.planId !== 'business' && body.planId !== 'ultra') {
      return json({ ok: false, error: 'الخدمة أو الخطة غير مؤهلة للدفع.' }, 400);
    }
    // Priced and inserted by the database (one discount, no stacking). A retry
    // with the same Idempotency-Key returns the existing payment.
    const created = await createSubscriptionPayment(ctx, {
      storeId,
      planId: body.planId,
      period: parseBillingPeriod(body.billingPeriod),
      inviteCode: body.inviteCode?.trim() || '',
      status: 'processing',
      idempotencyKey: idemKey || undefined,
      description: `SOUQNA subscription ${body.planId}`,
    });
    if (!created.ok) return json({ ok: false, error: created.error }, created.status);
    const p = created.payment;
    if (p.idempotent) {
      const existing = await supabaseRest(ctx, `payments?id=eq.${encodeURIComponent(p.payment_id)}&select=id,status,checkout_url`, { method: 'GET' }).catch(() => null);
      const row = Array.isArray(existing?.data) ? (existing!.data as { id: string; status: string; checkout_url?: string }[])[0] : undefined;
      return json({ ok: true, paymentId: p.payment_id, status: row?.status || p.status, checkoutUrl: row?.checkout_url || null, idempotent: true });
    }
    paymentId = p.payment_id;
    amount = p.amount;
    description = `SOUQNA subscription ${body.planId}`;
    planForInvoice = body.planId;
  } else if (body.service === 'ad_credit') {
    // Ad credit top-up. Priced server-side from the admin-set platform
    // setting; the client only chooses how many credits it wants.
    // Ownership check: the caller must own the store being topped up.
    const priv = await supabaseRest(ctx, 'rpc/get_store_private', { method: 'POST', body: {} }).catch(() => null);
    const privRows = Array.isArray(priv?.data) ? (priv!.data as { store_id?: string; owner_id?: string }[]) : [];
    const owned = privRows.find((r) => r.store_id === storeId);
    if (!owned || owned.owner_id !== auth.userId) {
      return json({ ok: false, error: 'لا تملك صلاحية شحن رصيد لهذا المتجر.' }, 403);
    }
    const credits = Math.floor(Number(body.credits));
    if (!Number.isFinite(credits) || credits < 1 || credits > 10000) {
      return json({ ok: false, error: 'عدد الرصيد المطلوب غير صالح (1 - 10000).' }, 400);
    }
    const settingsRes = await supabaseRest(ctx, 'platform_settings?id=eq.1&select=ad_credit_price', { method: 'GET' }).catch(() => null);
    const priceRow = Array.isArray(settingsRes?.data) ? (settingsRes!.data as { ad_credit_price?: number }[])[0] : undefined;
    const price = Number(priceRow?.ad_credit_price);
    if (!Number.isFinite(price) || price <= 0) {
      return json({ ok: false, error: 'سعر رصيد الإعلانات غير مضبوط بعد من الإدارة.' }, 503);
    }
    if (idemKey) {
      const existing = await supabaseRest(ctx, `payments?idempotency_key=eq.${encodeURIComponent(idemKey)}&store_id=eq.${encodeURIComponent(storeId)}&status=in.(pending,processing)&select=id,status,checkout_url`, { method: 'GET' }).catch(() => null);
      const row = Array.isArray(existing?.data) ? (existing!.data as { id: string; status: string; checkout_url?: string }[])[0] : undefined;
      if (row?.id) {
        return json({ ok: true, paymentId: row.id, status: row.status, checkoutUrl: row.checkout_url || null, idempotent: true });
      }
    }
    paymentId = crypto.randomUUID();
    amount = Math.round(credits * price * 100) / 100;
    description = `SOUQNA ad credit x${credits}`;
    // Server-to-server write: the client-write guard blocks ad_credit inserts
    // from merchant tokens so pricing stays server-side only.
    const insert = await supabaseRest(ctx, 'payments', {
      method: 'POST',
      prefer: 'return=minimal',
      serviceRole: true,
      body: {
        id: paymentId, store_id: storeId, store_name: '', type: 'ad_credit', description,
        amount, status: 'processing', currency: 'ILS', ad_credits: credits,
        ...(idemKey ? { idempotency_key: idemKey } : {}),
      },
    }).catch(() => null);
    if (!insert || !insert.ok) {
      return json({ ok: false, error: 'تعذر تسجيل عملية شحن الرصيد.' }, 500);
    }
  } else {
    amount = body.serviceId ? PLATFORM_PRICES[body.serviceId] : undefined;
    if (!amount) return json({ ok: false, error: 'الخدمة أو الخطة غير مؤهلة للدفع.' }, 400);
    if (idemKey) {
      const existing = await supabaseRest(ctx, `payments?idempotency_key=eq.${encodeURIComponent(idemKey)}&store_id=eq.${encodeURIComponent(storeId)}&status=in.(pending,processing)&select=id,status,checkout_url`, { method: 'GET' }).catch(() => null);
      const row = Array.isArray(existing?.data) ? (existing!.data as { id: string; status: string; checkout_url?: string }[])[0] : undefined;
      if (row?.id) {
        return json({ ok: true, paymentId: row.id, status: row.status, checkoutUrl: row.checkout_url || null, idempotent: true });
      }
    }
    paymentId = crypto.randomUUID();
    description = `SOUQNA ${body.service}`;
    const insert = await supabaseRest(ctx, 'payments', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        id: paymentId, store_id: storeId, store_name: '', type: 'service', description,
        amount, status: 'processing', currency: 'ILS',
        ...(idemKey ? { idempotency_key: idemKey } : {}),
      },
    }).catch(() => null);
    if (!insert || !insert.ok) {
      if (idemKey) {
        const winner = await supabaseRest(ctx, `payments?idempotency_key=eq.${encodeURIComponent(idemKey)}&status=in.(pending,processing)&select=id,status,checkout_url`, { method: 'GET' }).catch(() => null);
        const row = Array.isArray(winner?.data) ? (winner!.data as { id: string; status: string; checkout_url?: string }[])[0] : undefined;
        if (row?.id) {
          return json({ ok: true, paymentId: row.id, status: row.status, checkoutUrl: row.checkout_url || null, idempotent: true });
        }
      }
      return json({ ok: false, error: 'تعذر تسجيل عملية الدفع. تحقق أن المتجر معتمد ومرتبط بحسابك.' }, 500);
    }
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
        metadata: { payment_id: paymentId, store_id: storeId, plan_id: planForInvoice },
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
