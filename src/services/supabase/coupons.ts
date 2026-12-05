import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import type {
  Coupon,
  Store,
} from '../../types/marketplace';

export interface ValidateCouponResult {
  ok: boolean;
  reason?: string;
  code?: string;
  /** The saving the order will actually apply (stronger of coupon vs sale offers). */
  discountAmount?: number;
  couponDiscount?: number;
  offerSaving?: number;
  subtotal?: number;
}

/** Checkout preview: validates a code against live DB prices without saving anything. */
export async function validateCouponInSupabase(
  code: string,
  storeId: string,
  items: { productId: string; variantId?: string; quantity: number }[],
  buyerId?: string | null,
  phone?: string | null
): Promise<ValidateCouponResult> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, reason: 'offline' };
  const { data, error } = await client.rpc('validate_coupon', {
    p_code: code,
    p_store_id: storeId,
    p_items: items,
    p_buyer_id: buyerId ?? null,
    p_phone: phone ?? null,
  });
  if (error) return { ok: false, reason: 'offline' };
  return {
    ok: Boolean(data?.ok),
    reason: data?.reason,
    code: data?.code,
    discountAmount: data?.discount_amount != null ? Number(data.discount_amount) : undefined,
    couponDiscount: data?.coupon_discount != null ? Number(data.coupon_discount) : undefined,
    offerSaving: data?.offer_saving != null ? Number(data.offer_saving) : undefined,
    subtotal: data?.subtotal != null ? Number(data.subtotal) : undefined,
  };
}

export function couponRejectionMessage(reason?: string): string {
  switch (reason) {
    case 'invalid_code': return 'كود الكوبون غير صحيح.';
    case 'inactive': return 'هذا الكوبون متوقف حالياً.';
    case 'expired': return 'انتهت صلاحية هذا الكوبون.';
    case 'not_started': return 'هذا الكوبون لم يبدأ بعد.';
    case 'store_mismatch': return 'هذا الكوبون لا يعمل على متجر آخر.';
    case 'min_order': return 'قيمة طلبك أقل من الحد الأدنى لهذا الكوبون.';
    case 'usage_limit': return 'انتهت مرات استخدام هذا الكوبون.';
    case 'user_limit': return 'استخدمت هذا الكوبون من قبل.';
    case 'scope_mismatch': return 'هذا الكوبون لا يشمل منتجات سلتك.';
    default: return 'تعذر التحقق من الكوبون الآن. حاول مرة أخرى.';
  }
}

function mapCouponRow(row: Record<string, unknown>): Coupon {
  return {
    id: String(row.id),
    code: String(row.code),
    discountPercent: Number(row.discount_percent || 0),
    discountType: row.discount_type === 'fixed' ? 'fixed' : 'percent',
    discountValue: row.discount_value != null ? Number(row.discount_value) : undefined,
    scope: String(row.scope || 'store'),
    storeId: row.store_id ? String(row.store_id) : undefined,
    targetId: row.target_id ? String(row.target_id) : undefined,
    usageCount: Number(row.usage_count || 0),
    maxUsage: Number(row.max_usage || 0),
    maxPerUser: row.max_per_user != null ? Number(row.max_per_user) : undefined,
    minOrderAmount: row.min_order_amount != null ? Number(row.min_order_amount) : undefined,
    startsAt: row.starts_at ? String(row.starts_at) : undefined,
    active: Boolean(row.active),
    expiresAt: String(row.expires_at || ''),
  };
}

// ---- Store follows & account wishlist (Phase 6) ----

export async function fetchAllCouponsFromSupabase(): Promise<Coupon[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.from('coupons').select('*');
  if (error) return null;
  return (data || []).map((row) => mapCouponRow(row as Record<string, unknown>));
}

export async function insertCouponToSupabase(coupon: Omit<Coupon, 'id' | 'usageCount'>): Promise<string | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const id = crypto.randomUUID();
  const { error } = await client.from('coupons').insert({
    id,
    code: coupon.code.trim().toUpperCase(),
    discount_type: coupon.discountType ?? 'percent',
    discount_percent: coupon.discountType === 'fixed' ? 1 : Math.round(coupon.discountPercent),
    discount_value: coupon.discountType === 'fixed' ? coupon.discountValue ?? null : null,
    scope: coupon.scope,
    store_id: coupon.storeId ?? null,
    target_id: coupon.targetId ?? null,
    max_usage: coupon.maxUsage > 0 ? coupon.maxUsage : null,
    max_per_user: coupon.maxPerUser ?? null,
    min_order_amount: coupon.minOrderAmount ?? null,
    starts_at: coupon.startsAt || null,
    active: coupon.active,
    expires_at: coupon.expiresAt || null,
  });
  return error ? null : id;
}

export async function updateCouponInSupabase(couponId: string, patch: Partial<Coupon>): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const row: Record<string, unknown> = {};
  if (patch.code !== undefined) row.code = patch.code.trim().toUpperCase();
  if (patch.scope !== undefined) row.scope = patch.scope;
  if (patch.targetId !== undefined) row.target_id = patch.targetId ?? null;
  if (patch.discountType !== undefined) row.discount_type = patch.discountType;
  if (patch.active !== undefined) row.active = patch.active;
  if (patch.maxUsage !== undefined) row.max_usage = patch.maxUsage > 0 ? patch.maxUsage : null;
  if (patch.maxPerUser !== undefined) row.max_per_user = patch.maxPerUser ?? null;
  if (patch.minOrderAmount !== undefined) row.min_order_amount = patch.minOrderAmount ?? null;
  if (patch.startsAt !== undefined) row.starts_at = patch.startsAt || null;
  if (patch.expiresAt !== undefined) row.expires_at = patch.expiresAt;
  if (patch.discountPercent !== undefined) row.discount_percent = Math.round(patch.discountPercent);
  if (patch.discountValue !== undefined) row.discount_value = patch.discountValue ?? null;
  if (Object.keys(row).length === 0) return true;
  const { error } = await client.from('coupons').update(row).eq('id', couponId);
  return !error;
}

export async function deleteCouponFromSupabase(couponId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('coupons').delete().eq('id', couponId);
  return !error;
}

// ---- Admin platform reports & team permissions (Phase 5) ----
