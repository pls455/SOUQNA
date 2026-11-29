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
  inviteCode?: string;
  billingPeriod?: 'monthly' | 'yearly';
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
  discountPercent?: number;
  discountMonths?: number;
  karamPayEnabled: boolean;
  error?: string;
}

/**
 * Manual (WhatsApp) plan payment: creates a pending subscription payment row
 * that the admin activates after confirming payment over WhatsApp.
 * An optional invite code discounts the amount and is redeemed on activation.
 */
export async function requestManualPlanPayment(
  storeId: string,
  planId: 'pro' | 'business' | 'ultra',
  inviteCode?: string,
  billingPeriod: 'monthly' | 'yearly' = 'monthly'
): Promise<ManualPlanPaymentResponse> {
  const response = await fetch('/api/payments/request-manual', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ storeId, planId, billingPeriod, ...(inviteCode ? { inviteCode } : {}) }),
  });
  const data = (await response.json()) as ManualPlanPaymentResponse;
  if (!response.ok || !data.ok) {
    throw new Error(data.error || 'تعذر تسجيل طلب الدفع');
  }
  return data;
}

let karamPayEnabledCache: boolean | null = null;

/** Server-reported flag: Karam Pay is fully configured and accepting payments. */
export async function isKaramPayEnabled(): Promise<boolean> {
  if (karamPayEnabledCache !== null) return karamPayEnabledCache;
  try {
    const response = await fetch('/api/health', { cache: 'no-store' });
    const data = (await response.json()) as { karamPayConfigured?: boolean };
    karamPayEnabledCache = Boolean(data.karamPayConfigured);
  } catch {
    karamPayEnabledCache = false;
  }
  return karamPayEnabledCache;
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
