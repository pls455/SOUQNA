import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import { DEFAULT_NOTIFICATION_PREFS } from '../../types/marketplace';
import type {
  AppNotification,
  NotificationPrefs,
} from '../../types/marketplace';

/** Fetch the signed-in user's in-app notifications (newest first). */
export async function fetchMyNotificationsFromSupabase(): Promise<AppNotification[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client
    .from('notifications')
    .select('id,type,title,body,read_at,created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error || !data) return null;
  return data.map((row) => ({
    id: String(row.id),
    type: String(row.type),
    title: String(row.title || ''),
    body: String(row.body || ''),
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at || ''),
  }));
}

export async function markNotificationReadInSupabase(notificationId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .is('read_at', null);
  return !error;
}

export async function fetchMyNotificationPrefsFromSupabase(): Promise<NotificationPrefs | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client
    .from('notification_preferences')
    .select('*')
    .maybeSingle();
  if (error) return null;
  if (!data) return { ...DEFAULT_NOTIFICATION_PREFS };
  return {
    orderUpdates: data.order_updates !== false,
    newProducts: data.new_products !== false,
    offers: data.offers !== false,
    priceDrops: data.price_drops !== false,
  };
}

export async function upsertMyNotificationPrefsInSupabase(prefs: NotificationPrefs): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { data: authData } = await client.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) return false;
  const { error } = await client.from('notification_preferences').upsert({
    user_id: userId,
    order_updates: prefs.orderUpdates,
    new_products: prefs.newProducts,
    offers: prefs.offers,
    price_drops: prefs.priceDrops,
    updated_at: new Date().toISOString(),
  });
  return !error;
}
