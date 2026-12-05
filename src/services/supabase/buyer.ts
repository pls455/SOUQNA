import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import type { SupabaseClient } from '@supabase/supabase-js';

export async function fetchMyStoreFollows(): Promise<string[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.from('store_follows').select('store_id');
  if (error) return null;
  return (data || []).map((row) => String(row.store_id));
}

async function currentUserId(client: SupabaseClient): Promise<string | null> {
  const { data } = await client.auth.getUser();
  return data.user?.id ?? null;
}

export async function followStoreInSupabase(storeId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const uid = await currentUserId(client);
  if (!uid) return false;
  const { error } = await client.from('store_follows').insert({ buyer_id: uid, store_id: storeId });
  return !error;
}

export async function unfollowStoreInSupabase(storeId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('store_follows').delete().eq('store_id', storeId);
  return !error;
}

export async function fetchMyWishlist(): Promise<string[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.from('wishlist_items').select('product_id');
  if (error) return null;
  return (data || []).map((row) => String(row.product_id));
}

export async function addToWishlistInSupabase(productId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const uid = await currentUserId(client);
  if (!uid) return false;
  const { error } = await client.from('wishlist_items').insert({ buyer_id: uid, product_id: productId });
  return !error;
}

export async function removeFromWishlistInSupabase(productId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('wishlist_items').delete().eq('product_id', productId);
  return !error;
}
