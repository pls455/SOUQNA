import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import type {
  Order,
  Product,
} from '../../types/marketplace';

export interface PersistOrderResult {
  ok: boolean;
  /** Order number already taken: the caller retries with a new number. */
  duplicate: boolean;
  /** Short database reason, e.g. out_of_stock, product_unavailable, quantity_invalid, rate_limited. */
  reason?: string;
  /** Product name for out_of_stock / product_unavailable. */
  productName?: string;
}

/** Arabic message for an order the database refused. */
export function orderFailureMessage(result: Pick<PersistOrderResult, 'reason' | 'productName'>): string {
  const name = result.productName ? `"${result.productName}"` : 'أحد المنتجات';
  switch (result.reason) {
    case 'out_of_stock':
      return `${name} نفدت الكمية أو لم تعد كافية. عدّل الكمية في السلة وحاول مرة أخرى.`;
    case 'product_unavailable':
      return `${name} غير متاح حالياً. احذفه من السلة وأكمل الطلب.`;
    case 'quantity_invalid':
      return 'الكمية غير صحيحة. الحد الأقصى 99 للمنتج الواحد.';
    case 'rate_limited':
      return 'أرسلت طلبات كثيرة بهذا الرقم. حاول بعد قليل.';
    case 'store_unavailable':
      return 'المتجر غير متاح حالياً.';
    case 'below_min_order':
      return `طلبك أقل من الحد الأدنى لهذا المتجر${result.productName ? ` (${result.productName} ₪)` : ''}. أضف منتجات وأعد المحاولة.`;
    case 'invalid_coupon':
      return 'كود الكوبون غير صحيح.';
    case 'coupon_not_valid':
      return 'الكوبون غير مؤهل لهذا الطلب (انتهى، تجاوز حد الاستخدام، أو لا يشمل هذه المنتجات).';
    case 'variant_required':
      return `${name} يحتاج اختيار اللون/المقاس. حدّث الصفحة واختر الخيار قبل الطلب.`;
    case 'unknown_variant':
      return `${name} تغيّرت خياراته. حدّث الصفحة وأعد اختيار اللون/المقاس.`;
    default:
      return 'تعذر إرسال طلبك ولم يتم تسجيله. حاول مرة أخرى أو اطلب عبر واتساب.';
  }
}

/**
 * Saves an order. `requestId` is stable across retries of the same checkout, so a request that
 * reached the server but whose answer was lost (weak network) can never create a second order.
 */
export async function persistOrderToSupabase(
  order: Order,
  buyerId?: string | null,
  requestId?: string
): Promise<PersistOrderResult> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, duplicate: false };
  const row = {
    order_number: order.orderNumber,
    store_id: order.storeId,
    store_name: order.storeName,
    customer_name: order.customerName,
    customer_phone: order.customerPhone,
    region: order.region,
    address: order.address,
    notes: order.notes ?? null,
    channel: order.channel,
    coupon_code: order.couponCode ?? null,
    is_guest: order.isGuest,
    buyer_id: buyerId ?? null,
    items: order.items,
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    total: order.total,
    status: order.status,
    timeline: order.timeline,
    client_request_id: requestId ?? null,
  };
  let error: { code?: string; message?: string; details?: string } | null = null;
  // Network failures (no database code) are retried a couple of times with the same request id.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await client.from('orders').insert(row);
    error = res.error;
    if (!error) return { ok: true, duplicate: false };
    if (error.code) break;
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  if (!error) return { ok: true, duplicate: false };
  const text = `${error.message || ''} ${error.details || ''}`;
  if (error.code === '23505') {
    // Same request id: the first attempt already saved this order.
    if (text.includes('client_request_id')) return { ok: true, duplicate: false };
    return { ok: false, duplicate: true };
  }
  const known = ['out_of_stock', 'product_unavailable', 'quantity_invalid', 'rate_limited', 'store_unavailable', 'items_invalid', 'unknown_product', 'variant_required', 'unknown_variant', 'below_min_order', 'invalid_coupon', 'coupon_not_valid'];
  const reason = known.find((k) => (error?.message || '').includes(k));
  return { ok: false, duplicate: false, reason, productName: ['out_of_stock', 'product_unavailable', 'below_min_order'].includes(reason ?? '') ? error.details || undefined : undefined };
}

/**
 * Persists an order status change (and its appended timeline) by order number.
 * The DB trigger notifies the buyer on status change.
 */
export async function updateOrderStatusInSupabase(
  orderNumber: string,
  status: string,
  timeline: unknown,
  internalNote?: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('orders')
    .update({ status, timeline, ...(internalNote !== undefined ? { internal_note: internalNote } : {}) })
    .eq('order_number', orderNumber);
  return !error;
}

/** Customer-side cancel: server checks order number + phone and that the order is still new. */
export async function cancelOrderByBuyerInSupabase(
  orderNumber: string,
  phone: string,
  timestamp: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, error: 'offline' };
  const { data, error } = await client.rpc('cancel_order_by_buyer', {
    p_order_number: orderNumber,
    p_phone: phone,
    p_timestamp: timestamp,
  });
  if (error) return { ok: false, error: error.message };
  const payload = (data ?? {}) as { ok?: boolean; error?: string };
  return { ok: Boolean(payload.ok), error: payload.error };
}
