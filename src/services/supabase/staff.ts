import { getSupabaseClient } from '../../lib/supabaseClient';
import type {
  StaffActivityEntry,
  StaffMember,
} from '../../types/marketplace';

type StaffRow = {
  id: string;
  store_id: string;
  user_id: string | null;
  name: string;
  email: string;
  role: string;
  permissions: Record<string, unknown> | null;
  active: boolean;
  last_activity: string | null;
};

export function mapStaffRow(row: StaffRow): StaffMember {
  const p = row.permissions || {};
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    userId: row.user_id ? String(row.user_id) : undefined,
    name: String(row.name),
    email: String(row.email),
    role: String(row.role || ''),
    permissions: {
      manageProducts: p.manageProducts === true,
      manageOrders: p.manageOrders === true,
      viewAnalytics: p.viewAnalytics === true,
    },
    active: Boolean(row.active),
    lastActivity: row.last_activity ? String(row.last_activity) : 'لم يدخل بعد',
  };
}

export async function fetchTeamData(): Promise<{ staff: StaffMember[]; activity: StaffActivityEntry[] } | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const [staffRes, actRes] = await Promise.all([
    client.from('staff_members').select('*').order('created_at', { ascending: false }),
    client.from('staff_activity').select('id, actor_name, action, created_at').order('created_at', { ascending: false }).limit(100),
  ]);
  if (staffRes.error) return null;
  return {
    staff: ((staffRes.data || []) as StaffRow[]).map(mapStaffRow),
    activity: (actRes.data || []).map((r) => ({
      id: String(r.id),
      staffName: String(r.actor_name),
      action: String(r.action),
      timestamp: new Date(String(r.created_at)).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }),
    })),
  };
}

export async function updateStaffInSupabase(
  staffId: string,
  patch: { active?: boolean; permissions?: StaffMember['permissions']; role?: string }
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { error } = await client.from('staff_members').update(patch).eq('id', staffId);
  return !error;
}

export async function removeStaffFromSupabase(staffId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { error } = await client.from('staff_members').delete().eq('id', staffId);
  return !error;
}
