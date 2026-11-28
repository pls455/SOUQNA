import { envFlag, json, PagesContext, paymentMemory, supabaseRest } from '../../_shared';

type PaymentRow = {
  id: string;
  status: string;
  activated_at: string | null;
  external_payment_id: string | null;
};

async function refreshFromUpstream(ctx: PagesContext, externalPaymentId: string): Promise<string | null> {
  const api = (ctx.env.KARAM_PAY_API_URL?.trim() || 'https://payunit.co/api/v1').replace(/\/+$/, '');
  const apiKey = ctx.env.KARAM_PAY_API_KEY?.trim();
  if (!apiKey) return null;
  try {
    const upstream = await fetch(`${api}/invoices/${encodeURIComponent(externalPaymentId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const data = await upstream.json().catch(() => ({})) as { status?: string };
    if (data.status === 'paid') return 'paid';
    if (data.status === 'cancelled' || data.status === 'expired' || data.status === 'failed' || data.status === 'voided') return 'failed';
  } catch { /* keep last known state; never activate on uncertainty */ }
  return null;
}

export const onRequestGet = async (ctx: PagesContext) => {
  const paymentId = ctx.params?.paymentId || '';

  // Durable record first; in-memory map is only a same-isolate fallback.
  const dbResult = await supabaseRest(ctx, `payments?id=eq.${encodeURIComponent(paymentId)}&select=id,status,activated_at,external_payment_id`);
  const row = Array.isArray(dbResult?.data) && dbResult.data.length ? (dbResult.data[0] as PaymentRow) : null;

  if (row) {
    let status = row.status;
    if (row.external_payment_id && envFlag(ctx.env.KARAM_PAY_ENABLED) && status !== 'paid' && status !== 'failed') {
      const upstream = await refreshFromUpstream(ctx, row.external_payment_id);
      if (upstream && upstream !== status) {
        status = upstream;
        await supabaseRest(ctx, `payments?id=eq.${encodeURIComponent(paymentId)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { status, ...(status === 'paid' ? { paid_at: new Date().toISOString() } : {}) },
        }).catch(() => null);
      }
    }
    return json({ ok: true, paymentId: row.id, status, activated: Boolean(row.activated_at) }, 200, { 'Cache-Control': 'no-store' });
  }

  const payment = paymentMemory.get(paymentId);
  if (!payment) return json({ ok: false, error: 'عملية الدفع غير موجودة.' }, 404);
  if (payment.externalPaymentId && envFlag(ctx.env.KARAM_PAY_ENABLED)) {
    const upstream = await refreshFromUpstream(ctx, payment.externalPaymentId);
    if (upstream) payment.status = upstream;
  }
  return json({ ok: true, paymentId: payment.id, status: payment.status, activated: payment.activated }, 200, { 'Cache-Control': 'no-store' });
};
