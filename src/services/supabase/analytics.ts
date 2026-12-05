import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';

const seenThisSession = new Set<string>();

/** Counts one visit/view per item per browser session. Fire and forget. */
/** Anonymous per-browser id: random, no personal data; only its salted hash is stored server-side. */
function anonymousVisitorId(): string | null {
  try {
    let id = localStorage.getItem('souqna_vid');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('souqna_vid', id);
    }
    return id;
  } catch {
    return null;
  }
}

export function recordVisitInSupabase(kind: 'store' | 'product', id: string): void {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return;
  const key = `${kind}:${id}`;
  if (seenThisSession.has(key)) return;
  seenThisSession.add(key);
  const fn = kind === 'store' ? 'record_store_visit' : 'record_product_view';
  const args = kind === 'store' ? { p_store_id: id, p_visitor_id: anonymousVisitorId() } : { p_product_id: id };
  void Promise.resolve(client.rpc(fn, args)).catch(() => {});
}

export interface StoreSellerRow {
  productId: string;
  name: string;
  units: number;
  revenue: number;
}

export interface StoreSalesAnalytics {
  daily: { date: string; orders: number; revenue: number }[];
  orders: number;
  revenue: number;
  avgOrder: number;
  visits: number;
  uniqueVisitors: number;
  productViews: number;
  conversion: number;
  topSellers: StoreSellerRow[];
  bottomSellers: StoreSellerRow[];
}

/** Sales/visitor analytics for one store over an inclusive range (completed orders only). */
export async function fetchStoreSalesAnalytics(
  storeId: string,
  from: string,
  to: string
): Promise<StoreSalesAnalytics | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('get_store_sales_analytics', {
    p_store_id: storeId,
    p_from: from,
    p_to: to,
  });
  if (error || !data) return null;
  return {
    daily: (data.daily || []).map((d: Record<string, unknown>) => ({
      date: String(d.date),
      orders: Number(d.orders || 0),
      revenue: Number(d.revenue || 0),
    })),
    orders: Number(data.orders || 0),
    revenue: Number(data.revenue || 0),
    avgOrder: Number(data.avgOrder || 0),
    visits: Number(data.visits || 0),
    uniqueVisitors: Number(data.uniqueVisitors || 0),
    productViews: Number(data.productViews || 0),
    conversion: Number(data.conversion || 0),
    topSellers: (data.topSellers || []) as StoreSellerRow[],
    bottomSellers: (data.bottomSellers || []) as StoreSellerRow[],
  };
}

export interface DailyAnalyticsRow {
  date: string;
  visits: number;
  productViews: number;
}

/** Last N days of visits and product views for one store (RLS: its members and admins only). */
export async function fetchStoreDailyAnalytics(storeId: string, days = 7): Promise<DailyAnalyticsRow[]> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return [];
  const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);
  const { data, error } = await client
    .from('store_analytics_daily')
    .select('metric_date, visits, product_views')
    .eq('store_id', storeId)
    .gte('metric_date', since)
    .order('metric_date', { ascending: true });
  if (error || !data) return [];
  return data.map((r) => ({
    date: String(r.metric_date),
    visits: Number(r.visits || 0),
    productViews: Number(r.product_views || 0),
  }));
}

// ---- Coupons (Phase 3) ----
