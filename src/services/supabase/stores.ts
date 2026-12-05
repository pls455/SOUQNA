import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import { addPlanMonth, localDateString } from '../../utils/marketplace';
import type {
  Store,
  StoreApplication,
} from '../../types/marketplace';
import { pingIndexNow } from './products';

export async function persistStoreApplicationToSupabase(
  app: StoreApplication,
  applicantId?: string | null
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('store_applications').insert({
    applicant_id: applicantId || null,
    store_name: app.storeName,
    username: app.username,
    owner_name: app.ownerName,
    email: app.email,
    phone: app.phone,
    whatsapp: app.whatsapp,
    region: app.region,
    description: app.description,
    proof_document_name: app.proofDocumentName,
    proof_document_url: app.proofDocumentUrl || '',
    logo_url: app.logoUrl || '',
    cover_url: app.coverUrl || '',
    proof_summary: app.proofSummary,
    status: app.status,
  });
  if (!error) {
    // Fire-and-forget: confirmation to the applicant + alert to the admin inbox.
    void fetch('/api/application-notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: app.email }),
    }).catch(() => undefined);
  }
  return !error;
}

export async function updateStoreApplicationStatusInSupabase(
  appId: string,
  status: 'pending' | 'approved' | 'rejected' | 'needs_info',
  reason?: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('store_applications')
    .update({
      status,
      rejection_reason: status === 'rejected' ? reason || null : null,
      info_request_note: status === 'needs_info' ? reason || null : null,
    })
    .eq('id', appId);
  return !error;
}

export async function insertStoreFromApplicationToSupabase(
  app: StoreApplication,
  verified: boolean
): Promise<string | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const id = crypto.randomUUID();
  const start = localDateString();
  const end = addPlanMonth(start);
  const { error } = await client.from('stores').insert({
    id,
    owner_id: app.applicantId || null,
    name: app.storeName,
    username: app.username,
    owner_name: app.ownerName,
    email: app.email,
    phone: app.phone,
    whatsapp: app.whatsapp,
    region: app.region,
    description: app.description,
    cover_image_url: app.coverUrl || '',
    logo_text: app.storeName.trim().slice(0, 1) || 'م',
    verified,
    featured: false,
    status: 'approved',
    rating: 0,
    review_count: 0,
    plan: 'free',
    plan_start_date: start,
    plan_end_date: end,
    delivery_fees: { [app.region]: 10 },
    policies: 'الدفع بالتنسيق المباشر مع المتجر عند الاستلام.',
    views: 0,
  });
  return error ? null : id;
}

export async function updateStoreSettingsInSupabase(
  storeId: string,
  patch: Partial<Store>
): Promise<{ ok: boolean; duplicateUsername: boolean }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, duplicateUsername: false };
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.username !== undefined) row.username = patch.username;
  if (patch.phone !== undefined) {
    row.phone = patch.phone;
    const digits = patch.phone.replace(/\D/g, '');
    row.whatsapp = digits.startsWith('970') ? digits : `970${digits.replace(/^0/, '')}`;
  }
  if (patch.workingHours !== undefined) row.working_hours = patch.workingHours;
  if (patch.policies !== undefined) row.policies = patch.policies;
  if (patch.deliveryFees !== undefined) row.delivery_fees = patch.deliveryFees;
  if (patch.minOrderAmount !== undefined) row.min_order_amount = patch.minOrderAmount ?? null;
  if (patch.freeDeliveryAbove !== undefined) row.free_delivery_above = patch.freeDeliveryAbove ?? null;
  if (patch.orderNotificationsEnabled !== undefined) row.order_notifications_enabled = patch.orderNotificationsEnabled;
  if (patch.coverImage !== undefined) row.cover_image_url = patch.coverImage;
  const { error } = await client.from('stores').update(row).eq('id', storeId);
  return { ok: !error, duplicateUsername: error?.code === '23505' };
}

export async function updateStoreRowInSupabase(
  storeId: string,
  patch: { status?: string; verified?: boolean; plan?: string }
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('stores').update(patch).eq('id', storeId);
  if (!error && patch.status === 'approved') {
    const { data } = await client.from('stores').select('username').eq('id', storeId).maybeSingle();
    if (data?.username) pingIndexNow([`/store/${data.username}`, '/']);
  }
  return !error;
}
