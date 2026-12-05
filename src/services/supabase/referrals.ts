import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';

export async function ensureMyReferralCodeFromSupabase(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('ensure_my_referral_code');
  if (error) return null;
  return data ? String(data) : null;
}

export async function attributeReferralInSupabase(code: string): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, error: 'offline' };
  const { data, error } = await client.rpc('attribute_referral', { p_code: code });
  if (error) return { ok: false, error: error.message };
  const payload = (data ?? {}) as { ok?: boolean; error?: string };
  return { ok: Boolean(payload.ok), error: payload.error };
}

export async function fetchMyReferralCountFromSupabase(): Promise<number | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { count, error } = await client
    .from('buyer_referrals')
    .select('id', { count: 'exact', head: true });
  if (error) return null;
  return count ?? 0;
}
