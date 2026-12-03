import { getSupabaseAccessToken, getSupabaseClient } from '../lib/supabaseClient';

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
  baseAmount?: number;
  discountSource?: 'invite_code' | 'invite_months' | 'referral_reward';
  kind?: 'new' | 'renewal' | 'upgrade';
  billingPeriod?: 'monthly' | 'yearly';
  remainingDays?: number | null;
  totalDays?: number | null;
  endDate?: string;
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

export interface SubscriptionPreview {
  ok: boolean;
  error?: string;
  kind?: 'new' | 'renewal' | 'upgrade';
  period?: 'monthly' | 'yearly';
  baseAmount?: number;
  amount?: number;
  discountPercent?: number;
  discountSource?: 'invite_code' | 'invite_months' | 'referral_reward' | null;
}

/**
 * What the next subscription payment would cost, including the one discount
 * that applies (typed invite code, remaining invite months or referral reward).
 * Read-only: nothing is created or consumed.
 */
export async function previewSubscriptionPayment(
  storeId: string,
  planId: 'pro' | 'business' | 'ultra',
  billingPeriod: 'monthly' | 'yearly',
  inviteCode?: string
): Promise<SubscriptionPreview> {
  const client = getSupabaseClient();
  if (!client) return { ok: false };
  const { data, error } = await client.rpc('preview_subscription_payment', {
    p_store_id: storeId,
    p_plan: planId,
    p_period: billingPeriod,
    p_code: inviteCode?.trim() || null,
  });
  if (error || !data) return { ok: false };
  const d = data as Record<string, unknown>;
  if (!d.ok) return { ok: false, error: typeof d.error === 'string' ? d.error : undefined };
  return {
    ok: true,
    kind: d.kind as SubscriptionPreview['kind'],
    period: d.period as SubscriptionPreview['period'],
    baseAmount: Number(d.base_amount),
    amount: Number(d.amount),
    discountPercent: Number(d.discount_percent) || 0,
    discountSource: (d.discount_source as SubscriptionPreview['discountSource']) ?? null,
  };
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

export interface PlanChangeQuote {
  kind: 'new' | 'renewal' | 'upgrade' | 'downgrade';
  amount: number;
  period: 'monthly' | 'yearly';
  currentPlan: string;
  currentEndDate: string;
  remainingDays: number | null;
  totalDays: number | null;
}

/** Server-computed price of moving this store to a plan (upgrade = prorated difference). */
export async function fetchPlanChangeQuote(
  storeId: string,
  planId: string,
  period: 'monthly' | 'yearly'
): Promise<PlanChangeQuote | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.rpc('plan_change_quote', { p_store_id: storeId, p_plan: planId, p_period: period });
  if (error || !data) return null;
  const q = data as Record<string, unknown>;
  return {
    kind: q.kind as PlanChangeQuote['kind'],
    amount: Number(q.amount),
    period: q.period === 'yearly' ? 'yearly' : 'monthly',
    currentPlan: String(q.current_plan || ''),
    currentEndDate: String(q.current_end_date || ''),
    remainingDays: q.remaining_days == null ? null : Number(q.remaining_days),
    totalDays: q.total_days == null ? null : Number(q.total_days),
  };
}

/** Schedule a lower plan (or free) for the end of the running period; null cancels it. */
export async function schedulePlanChange(storeId: string, planId: string | null): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'غير متصل' };
  const { error } = await client.rpc('schedule_plan_change', { p_store_id: storeId, p_plan: planId });
  return error ? { ok: false, error: error.message } : { ok: true };
}

/**
 * Ad credit top-up via Karam Pay. The server prices it from the admin-set
 * platform setting and returns the hosted checkout URL. Fails with a clear
 * error while the gateway stays disabled.
 */
export async function createAdCreditPayment(
  storeId: string,
  credits: number,
  idempotencyKey = crypto.randomUUID()
): Promise<PlatformPaymentResponse> {
  const response = await fetch('/api/payments/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey, ...(await authHeaders()) },
    body: JSON.stringify({ service: 'ad_credit', storeId, credits }),
  });
  const data = (await response.json()) as PlatformPaymentResponse;
  if (!response.ok || !data.ok) {
    throw new Error(data.error || 'تعذر إنشاء عملية شحن الرصيد');
  }
  return data;
}
