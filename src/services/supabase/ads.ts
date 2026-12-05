import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import type {
  Store,
} from '../../types/marketplace';

export interface AdCampaignRow {
  id: string;
  storeId: string;
  productId: string | null;
  title: string;
  status: 'pending' | 'active' | 'paused' | 'rejected' | 'ended' | 'cancelled';
  startsAt: string | null;
  endsAt: string | null;
  adminNote: string | null;
  createdAt: string;
  kind: AdKind;
  period: AdPeriod;
  price: number;
  paymentStatus: 'unpaid' | 'paid';
  paidAt: string | null;
  paymentNote: string;
}

export type AdKind = 'product' | 'store' | 'banner';
export type AdPeriod = 'day' | 'week';

function mapCampaign(row: Record<string, unknown>): AdCampaignRow {
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    productId: row.product_id ? String(row.product_id) : null,
    title: String(row.title || ''),
    status: String(row.status || 'pending') as AdCampaignRow['status'],
    startsAt: row.starts_at ? String(row.starts_at) : null,
    endsAt: row.ends_at ? String(row.ends_at) : null,
    adminNote: row.admin_note ? String(row.admin_note) : null,
    createdAt: String(row.created_at || ''),
    kind: (row.kind === 'store' || row.kind === 'banner' ? row.kind : 'product') as AdKind,
    period: (row.period === 'day' ? 'day' : 'week') as AdPeriod,
    price: Number(row.price ?? 0),
    paymentStatus: row.payment_status === 'paid' ? 'paid' : 'unpaid',
    paidAt: row.paid_at ? String(row.paid_at) : null,
    paymentNote: String(row.payment_note || ''),
  };
}

/** Active campaigns only (public badge data). */
export async function fetchActiveAdCampaignsFromSupabase(): Promise<AdCampaignRow[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client
    .from('ad_campaigns')
    .select('*')
    .eq('status', 'active')
    .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
    .limit(100);
  if (error || !data) return null;
  return data.map((r) => mapCampaign(r as Record<string, unknown>));
}

/** Store member: all own campaigns. Admin: all campaigns. */
export async function fetchAdCampaignsForManagementFromSupabase(storeId?: string): Promise<AdCampaignRow[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  let query = client.from('ad_campaigns').select('*');
  if (storeId) query = query.eq('store_id', storeId);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(200);
  if (error || !data) return null;
  return data.map((r) => mapCampaign(r as Record<string, unknown>));
}

export async function requestAdCampaignInSupabase(
  storeId: string,
  title: string,
  kind: AdKind,
  period: AdPeriod,
  productId?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false };
  const { error } = await client.from('ad_campaigns').insert({
    store_id: storeId,
    title: title.slice(0, 120),
    kind,
    period,
    product_id: kind === 'product' ? productId ?? null : null,
  });
  if (!error) return { ok: true };
  if (error.code === '23505') return { ok: false, error: 'لديك طلب إعلان مفتوح لنفس الإعلان. انتظر انتهاءه أو إلغاءه.' };
  return { ok: false };
}

/** Admin: the WhatsApp payment arrived; records it. The ad starts at once when a slot is free,
 *  otherwise it waits in the queue (queued=true). */
export async function adminConfirmAdPaymentInSupabase(campaignId: string, note: string): Promise<{ ok: boolean; queued: boolean }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, queued: false };
  const { data, error } = await client.rpc('admin_confirm_ad_payment', { p_id: campaignId, p_note: note });
  const d = (data ?? {}) as { ok?: boolean; queued?: boolean };
  return { ok: !error && Boolean(d.ok), queued: Boolean(d.queued) };
}

export async function updateAdCampaignInSupabase(
  campaignId: string,
  patch: { status?: AdCampaignRow['status']; adminNote?: string; startsAt?: string | null; endsAt?: string | null }
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const row: Record<string, unknown> = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.adminNote !== undefined) row.admin_note = patch.adminNote;
  if (patch.startsAt !== undefined) row.starts_at = patch.startsAt;
  if (patch.endsAt !== undefined) row.ends_at = patch.endsAt;
  const { error } = await client.from('ad_campaigns').update(row).eq('id', campaignId);
  return !error;
}

export async function recordAdEventInSupabase(campaignId: string, kind: 'impression' | 'click'): Promise<void> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return;
  await client.from('ad_events').insert({ campaign_id: campaignId, kind });
}

export async function fetchAdEventCountsFromSupabase(campaignIds: string[]): Promise<Record<string, { impressions: number; clicks: number }> | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client || campaignIds.length === 0) return null;
  // Exact counts per campaign (no row cap), one cheap head query per kind.
  const count = async (id: string, kind: 'impression' | 'click') => {
    const { count: n, error } = await client
      .from('ad_events')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', id)
      .eq('kind', kind);
    return error ? null : n ?? 0;
  };
  const counts: Record<string, { impressions: number; clicks: number }> = {};
  await Promise.all(
    campaignIds.map(async (id) => {
      const [i, c] = await Promise.all([count(id, 'impression'), count(id, 'click')]);
      if (i !== null && c !== null) counts[id] = { impressions: i, clicks: c };
    })
  );
  return counts;
}

export interface AdCreditRow {
  id: string;
  storeId: string;
  amount: number;
  kind: 'manual_credit' | 'adjustment' | 'online_topup' | 'ad_spend' | 'refund';
  note: string;
  createdAt: string;
}

export async function fetchAdCreditFromSupabase(storeId?: string): Promise<AdCreditRow[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  let q = client.from('ad_credit_transactions').select('*').order('created_at', { ascending: false }).limit(200);
  if (storeId) q = q.eq('store_id', storeId);
  const { data, error } = await q;
  if (error || !data) return null;
  return data.map((row) => ({
    id: String(row.id),
    storeId: String(row.store_id),
    amount: Number(row.amount || 0),
    kind: String(row.kind) as AdCreditRow['kind'],
    note: String(row.note || ''),
    createdAt: String(row.created_at || ''),
  }));
}

export async function fetchStoreAdBalanceFromSupabase(storeId: string): Promise<number | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client || !storeId) return null;
  const { data, error } = await client.rpc('get_store_ad_balance', { p_store: storeId });
  if (error || data === null || data === undefined) return null;
  return Number(data);
}

/** Admin: add (positive) or take back (negative) ad balance. Logged by the database. */
export async function adminAddAdCreditInSupabase(
  storeId: string,
  amount: number,
  note: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, error: 'offline' };
  const { data, error } = await client.rpc('admin_add_ad_credit', { p_store: storeId, p_amount: amount, p_note: note });
  if (error) return { ok: false, error: error.message };
  const d = (data ?? {}) as { ok?: boolean; error?: string };
  return { ok: Boolean(d.ok), error: d.error };
}

/** Merchant: request an ad and pay from the balance. Starts at once when a slot is free,
 *  otherwise it waits in the queue (queued=true, ahead = ads in front of it). */
export async function requestAdWithBalanceInSupabase(
  storeId: string,
  title: string,
  kind: AdKind,
  period: AdPeriod,
  productId?: string
): Promise<{ ok: boolean; insufficient?: boolean; queued?: boolean; ahead?: number; error?: string }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false };
  const { data, error } = await client.rpc('request_ad_with_balance', {
    p_store: storeId,
    p_title: title,
    p_kind: kind,
    p_period: period,
    p_product: kind === 'product' ? productId ?? null : null,
  });
  if (!error && (data as { ok?: boolean } | null)?.ok) {
    const d = data as { queued?: boolean; ahead?: number };
    return { ok: true, queued: Boolean(d.queued), ahead: Number(d.ahead ?? 0) };
  }
  if (error?.message?.includes('insufficient_balance')) return { ok: false, insufficient: true };
  if (error?.code === '23505') return { ok: false, error: 'لديك طلب إعلان مفتوح لنفس الإعلان. انتظر انتهاءه أو إلغاءه.' };
  return { ok: false };
}

export interface AdSlotsInfo {
  cap: number;
  occupied: number;
  queued: number;
}

/** Live slot counts for one ad kind (cap 6; occupied = running or paused, queued = paid and waiting). */
export async function fetchAdSlotsInfoFromSupabase(kind: AdKind): Promise<AdSlotsInfo | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('ad_slots_info', { p_kind: kind });
  if (error || !(data as { ok?: boolean } | null)?.ok) return null;
  const d = data as { cap: number; occupied: number; queued: number };
  return { cap: Number(d.cap), occupied: Number(d.occupied), queued: Number(d.queued) };
}

export interface AdQueueInfo {
  queued: boolean;
  ahead: number;
  position: number;
  estimatedStart: string | null;
}

/** One campaign's queue position (store members and admins). */
export async function fetchAdQueueInfoFromSupabase(campaignId: string): Promise<AdQueueInfo | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('ad_queue_info', { p_id: campaignId });
  if (error || !(data as { ok?: boolean } | null)?.ok) return null;
  const d = data as { queued?: boolean; ahead?: number; position?: number; estimated_start?: string | null };
  return {
    queued: Boolean(d.queued),
    ahead: Number(d.ahead ?? 0),
    position: Number(d.position ?? 0),
    estimatedStart: d.estimated_start ? String(d.estimated_start) : null,
  };
}

/** Merchant: cancel a waiting ad. Balance-paid ads get a full refund to the balance. */
export async function cancelQueuedAdInSupabase(campaignId: string): Promise<{ ok: boolean; refunded?: number; error?: string }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false };
  const { data, error } = await client.rpc('cancel_queued_ad', { p_id: campaignId });
  if (!error && (data as { ok?: boolean } | null)?.ok) {
    return { ok: true, refunded: Number((data as { refunded?: number }).refunded ?? 0) };
  }
  return { ok: false, error: (data as { error?: string } | null)?.error ?? 'offline' };
}
