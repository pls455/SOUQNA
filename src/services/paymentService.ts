import { getSupabaseAccessToken } from '../lib/supabaseClient';

export type PaymentStatus =
  | 'pending'
  | 'processing'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'refunded';

export interface CreatePlatformPaymentInput {
  storeId: string;
  service: 'subscription' | 'product_promotion' | 'store_feature' | 'advertisement';
  planId?: 'pro' | 'business' | 'ultra';
  serviceId?: string;
}

export interface PlatformPaymentResponse {
  ok: boolean;
  paymentId: string;
  status: PaymentStatus;
  checkoutUrl?: string;
  error?: string;
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getSupabaseAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function createPlatformPayment(
  input: CreatePlatformPaymentInput,
  idempotencyKey = crypto.randomUUID()
): Promise<PlatformPaymentResponse> {
  const response = await fetch('/api/payments/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey, ...(await authHeaders()) },
    body: JSON.stringify(input),
  });
  const data = (await response.json()) as PlatformPaymentResponse;
  if (!response.ok || !data.ok) {
    throw new Error(data.error || 'تعذر إنشاء عملية الدفع');
  }
  return data;
}

export interface ManualPlanPaymentResponse {
  ok: boolean;
  paymentId: string;
  status: PaymentStatus;
  amount: number;
  karamPayEnabled: boolean;
  error?: string;
}

/**
 * Manual (WhatsApp) plan payment: creates a pending subscription payment row
 * that the admin activates after confirming payment over WhatsApp.
 */
export async function requestManualPlanPayment(
  storeId: string,
  planId: 'pro' | 'business' | 'ultra'
): Promise<ManualPlanPaymentResponse> {
  const response = await fetch('/api/payments/request-manual', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ storeId, planId }),
  });
  const data = (await response.json()) as ManualPlanPaymentResponse;
  if (!response.ok || !data.ok) {
    throw new Error(data.error || 'تعذر تسجيل طلب الدفع');
  }
  return data;
}

export async function getPlatformPaymentStatus(paymentId: string) {
  const response = await fetch(`/api/payments/${encodeURIComponent(paymentId)}`, {
    cache: 'no-store',
    headers: { ...(await authHeaders()) },
  });
  const data = (await response.json()) as {
    ok: boolean;
    paymentId: string;
    status: PaymentStatus;
    activated: boolean;
    error?: string;
  };
  if (!response.ok || !data.ok) throw new Error(data.error || 'تعذر التحقق من عملية الدفع');
  return data;
}
