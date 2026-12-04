export type Env = {
  KARAM_PAY_API_URL?: string;
  KARAM_PAY_ENABLED?: string;
  KARAM_PAY_API_KEY?: string;
  KARAM_PAY_WEBHOOK_SECRET?: string;
  PAYUNIT_ACTIVATION_SECRET?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  PUSH_SEND_SECRET?: string;
  APP_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  MAIL_PROVIDER?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  ADMIN_NOTIFY_EMAIL?: string;
  R2_PUBLIC_URL?: string;
  MEDIA_BUCKET?: { put: (key: string, value: ArrayBuffer | ArrayBufferView | ReadableStream, options?: unknown) => Promise<void> };
};

export type PagesContext = {
  request: Request;
  env: Env;
  params?: Record<string, string>;
};

export function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

export function envFlag(value: string | undefined) {
  return value?.trim().toLowerCase() === 'true';
}

export function appBaseUrl(ctx: PagesContext) {
  return (ctx.env.APP_URL?.trim() || new URL(ctx.request.url).origin).replace(/\/+$/, '');
}

export function randomId(prefix: string) {
  return `${prefix}_${crypto.randomUUID()}`;
}

export async function verifySupabaseBearer(ctx: PagesContext) {
  const supabaseUrl = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const anonKey = ctx.env.SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !anonKey) return { ok: false as const };
  const header = ctx.request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return { ok: false as const };
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: header },
  });
  if (!response.ok) return { ok: false as const };
  const user = (await response.json()) as { id?: string };
  return user.id ? { ok: true as const, userId: user.id } : { ok: false as const };
}

export function allowedFolder(value: string | null) {
  return value === 'products' || value === 'stores' || value === 'proofs' || value === 'site' ? value : 'products';
}

export function allowedImageType(value: string) {
  return value === 'image/jpeg' || value === 'image/png' || value === 'image/webp' || value === 'image/avif';
}

export function extensionForType(value: string) {
  return value === 'image/jpeg' ? 'jpg' : value === 'image/png' ? 'png' : value === 'image/webp' ? 'webp' : 'avif';
}

export function hasValidImageSignature(bytes: Uint8Array, mime: string) {
  if (bytes.length < 12) return false;
  if (mime === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === 'image/png') return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (mime === 'image/webp') return new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP';
  return new TextDecoder().decode(bytes.slice(4, 8)) === 'ftyp';
}

export const PLATFORM_PRICES: Record<string, number> = {
  pro: 15,
  business: 29,
  ultra: 59,
  product_promotion_3d: 5,
  product_promotion_7d: 10,
  store_feature_7d: 10,
  store_feature_30d: 25,
  home_ad_3d: 20,
  category_ad_7d: 15,
};

export const paymentMemory = new Map<string, { id: string; status: string; activated: boolean; externalPaymentId?: string; checkoutUrl?: string }>();

/**
 * Calls Supabase PostgREST with the caller's own Bearer token so RLS applies
 * as that user. Returns null when Supabase env is missing or the call fails.
 */
export async function supabaseRest(
  ctx: PagesContext,
  path: string,
  init: { method?: string; body?: unknown; prefer?: string; serviceRole?: boolean } = {}
): Promise<{ ok: boolean; status: number; data: unknown } | null> {
  const supabaseUrl = ctx.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const anonKey = ctx.env.SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !anonKey) return null;
  // serviceRole: server-to-server write that must bypass RLS (e.g. error
  // logging, whose table no longer accepts anonymous inserts).
  const serviceKey = init.serviceRole ? ctx.env.SUPABASE_SERVICE_ROLE_KEY?.trim() : undefined;
  const authHeader = serviceKey ? `Bearer ${serviceKey}` : ctx.request.headers.get('Authorization') || '';
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
      method: init.method || 'GET',
      headers: {
        apikey: serviceKey || anonKey,
        Authorization: authHeader || `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
        ...(init.prefer ? { Prefer: init.prefer } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await response.text();
    let data: unknown = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    return { ok: response.ok, status: response.status, data };
  } catch {
    return null;
  }
}

/**
 * Fixed-window rate limit backed by the rate_limits table (SECURITY DEFINER
 * RPC, so RLS does not apply). Fails open when Supabase is unreachable so a
 * limiter outage never takes down checkout or uploads.
 */
export async function checkRateLimit(ctx: PagesContext, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const res = await supabaseRest(ctx, 'rpc/check_rate_limit', {
    method: 'POST',
    body: { p_key: key, p_limit: limit, p_window_seconds: windowSeconds },
  }).catch(() => null);
  if (!res || !res.ok) return true;
  return res.data !== false;
}

export type BillingPeriod = 'monthly' | 'yearly';

export type PlanChangeQuote = {
  kind: 'new' | 'renewal' | 'upgrade' | 'downgrade';
  amount: number;
  period: BillingPeriod;
  current_plan: string;
  current_end_date: string;
  remaining_days?: number | null;
  total_days?: number | null;
};

/**
 * What a plan change costs right now, computed in SQL (plan_change_quote) with
 * the caller's own session, so it also proves the caller belongs to the store.
 * An upgrade mid-period is the prorated price difference; a downgrade is free
 * and handled by scheduling, not by payment.
 */
export async function planChangeQuote(
  ctx: PagesContext,
  storeId: string,
  planId: string,
  period: BillingPeriod
): Promise<PlanChangeQuote | null> {
  const res = await supabaseRest(ctx, 'rpc/plan_change_quote', {
    method: 'POST',
    body: { p_store_id: storeId, p_plan: planId, p_period: period },
  }).catch(() => null);
  if (!res || !res.ok || !res.data || typeof res.data !== 'object') return null;
  const q = res.data as PlanChangeQuote;
  return q.kind && Number.isFinite(Number(q.amount)) ? { ...q, amount: Number(q.amount) } : null;
}

export function parseBillingPeriod(value: unknown): BillingPeriod {
  return value === 'yearly' ? 'yearly' : 'monthly';
}

/**
 * Subscription price for a plan and billing period. Monthly price comes from
 * the admin-editable subscription_plans table (constant fallback); yearly is
 * 12 x monthly x (100 - yearly_discount_percent) / 100, rounded to 2 decimals.
 */
export async function subscriptionAmount(
  ctx: PagesContext,
  planId: string,
  period: BillingPeriod
): Promise<number | undefined> {
  let monthly = PLATFORM_PRICES[planId];
  const planRes = await supabaseRest(ctx, `subscription_plans?id=eq.${encodeURIComponent(planId)}&select=monthly_price`).catch(() => null);
  const planRow = Array.isArray(planRes?.data) ? (planRes!.data as { monthly_price?: number | string }[])[0] : undefined;
  if (planRow && Number(planRow.monthly_price) > 0) monthly = Number(planRow.monthly_price);
  if (!monthly) return undefined;
  if (period === 'monthly') return monthly;
  let pct = 17;
  const setRes = await supabaseRest(ctx, 'platform_settings?id=eq.1&select=yearly_discount_percent').catch(() => null);
  const setRow = Array.isArray(setRes?.data) ? (setRes!.data as { yearly_discount_percent?: number }[])[0] : undefined;
  if (setRow && Number.isFinite(Number(setRow.yearly_discount_percent))) pct = Number(setRow.yearly_discount_percent);
  pct = Math.min(Math.max(pct, 0), 90);
  return Math.round(monthly * 12 * (100 - pct)) / 100;
}

export type SubscriptionPaymentResult = {
  payment_id: string;
  status: string;
  idempotent?: boolean;
  kind: 'new' | 'renewal' | 'upgrade';
  period: BillingPeriod;
  amount: number;
  base_amount: number;
  discount_percent?: number;
  discount_source?: 'invite_code' | 'invite_months' | 'referral_reward' | null;
  discount_months?: number | null;
  remaining_days?: number | null;
  total_days?: number | null;
  current_end_date?: string | null;
};

/**
 * Creates a subscription payment through the database. The amount, the one
 * discount that applies (typed invite code, invite months or referral reward;
 * never stacked) and the plan change kind are all decided there, using the
 * caller's own session. Merchants cannot insert subscription payments directly.
 */
export async function createSubscriptionPayment(
  ctx: PagesContext,
  args: {
    storeId: string;
    planId: string;
    period: BillingPeriod;
    inviteCode: string;
    status: 'pending' | 'processing';
    idempotencyKey?: string;
    description?: string;
  }
): Promise<{ ok: true; payment: SubscriptionPaymentResult } | { ok: false; error: string; status: 400 | 409 | 500 }> {
  const res = await supabaseRest(ctx, 'rpc/create_subscription_payment', {
    method: 'POST',
    body: {
      p_store_id: args.storeId,
      p_plan: args.planId,
      p_period: args.period,
      p_code: args.inviteCode || null,
      p_status: args.status,
      p_idempotency_key: args.idempotencyKey || null,
      p_description: args.description || null,
    },
  }).catch(() => null);
  const data = res?.data as (Partial<SubscriptionPaymentResult> & { ok?: boolean; error?: string; code?: string }) | undefined;
  if (!res || !res.ok || !data || typeof data !== 'object') {
    return { ok: false, error: 'تعذر تسجيل طلب الدفع. تحقق أن المتجر معتمد ومرتبط بحسابك.', status: 500 };
  }
  if (!data.ok) {
    return { ok: false, error: data.error || 'تعذر تسجيل طلب الدفع.', status: data.code === 'downgrade' ? 409 : 400 };
  }
  return {
    ok: true,
    payment: {
      ...(data as SubscriptionPaymentResult),
      amount: Number(data.amount),
      base_amount: Number(data.base_amount),
    },
  };
}

/** Sends one email through Resend (HTML + plain-text fallback). Returns false when mail is not configured or fails. */
export async function sendMail(env: Env, to: string[], subject: string, text: string, html?: string): Promise<boolean> {
  const apiKey = env.RESEND_API_KEY?.trim() || '';
  const from = env.MAIL_FROM?.trim() || '';
  if (env.MAIL_PROVIDER?.trim().toLowerCase() !== 'resend' || !apiKey || !from) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, subject: subject.replace(/[\r\n]+/g, ' ').slice(0, 140), text, ...(html ? { html } : {}) }),
  }).catch(() => null);
  return !!res && res.ok;
}
