import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import { nowStamp } from '../../utils/marketplace';
import type {
  AuditLogEntry,
  ContentReport,
  ProblemReport,
  OrderComplaint,
  PlatformUser,
} from '../../types/marketplace';

export interface SupabaseAdminPayload {
  users: PlatformUser[];
  reports: ContentReport[];
  problemReports: ProblemReport[];
  complaints: OrderComplaint[];
  auditLogs: AuditLogEntry[];
}

function stampFromIso(iso: unknown): string {
  const d = new Date(String(iso || ''));
  return Number.isNaN(d.getTime()) ? '' : nowStamp(d);
}

/**
 * Admin-only data: users, reports, complaints and the audit log.
 * Row-level security (and the admin_list_users function) return nothing for
 * non-admins, so this is only called for a signed-in platform admin.
 * Returns null when Supabase is not configured or a read fails.
 */
export async function fetchSupabaseAdminData(): Promise<SupabaseAdminPayload | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  try {
    const [userRes, repRes, probRes, compRes, logRes] = await Promise.all([
      client.rpc('admin_list_users'),
      client.from('content_reports').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('problem_reports').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('order_complaints').select('*').order('created_at', { ascending: false }).limit(200),
      client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
    ]);
    const users: PlatformUser[] = userRes.error
      ? []
      : ((userRes.data as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          name: String(row.full_name || ''),
          email: String(row.email || ''),
          phone: String(row.phone || ''),
          role: ['platform_owner', 'platform_admin', 'admin'].includes(String(row.role))
            ? 'admin'
            : row.role === 'merchant'
            ? 'merchant'
            : 'buyer',
          region: row.region as PlatformUser['region'],
          status: row.status === 'blocked' ? 'blocked' : 'active',
          ordersCount: Number(row.orders_count || 0),
          joinedAt: String(row.created_at || '').slice(0, 10),
        }));
    const reports: ContentReport[] = (repRes.data || []).map((row) => ({
      id: String(row.id),
      targetType: row.target_type === 'store' ? 'store' : row.target_type === 'review' ? 'review' : 'product',
      targetId: String(row.target_id),
      targetName: String(row.target_name || ''),
      reason: String(row.reason || ''),
      reporterLabel: String(row.reporter_label || ''),
      status: row.status === 'resolved' || row.status === 'dismissed' ? row.status : 'open',
      createdAt: String(row.created_at || '').slice(0, 10),
    }));
    const problemReports: ProblemReport[] = (probRes.data || []).map((row) => ({
      id: String(row.id),
      problemType: (row.problem_type || 'other') as ProblemReport['problemType'],
      email: String(row.email || ''),
      details: String(row.details || ''),
      reporterName: String(row.reporter_name || ''),
      source: row.source === 'merchant' ? 'merchant' : 'buyer',
      storeId: row.store_id ? String(row.store_id) : null,
      status: (['new', 'in_progress', 'answered', 'resolved'].includes(String(row.status))
        ? row.status
        : 'new') as ProblemReport['status'],
      adminNote: String(row.admin_note || ''),
      replyText: String(row.reply_text || ''),
      repliedBy: row.replied_by ? String(row.replied_by) : null,
      repliedAt: String(row.replied_at || '').slice(0, 10),
      createdAt: String(row.created_at || '').slice(0, 10),
    }));
    const complaints: OrderComplaint[] = (compRes.data || []).map((row) => ({
      id: String(row.id),
      orderNumber: String(row.order_number || ''),
      storeName: String(row.store_name || ''),
      customerName: String(row.customer_name || ''),
      subject: String(row.subject || ''),
      status: row.status === 'resolved' || row.status === 'investigating' ? row.status : 'open',
      createdAt: String(row.created_at || '').slice(0, 10),
    }));
    const auditLogs: AuditLogEntry[] = (logRes.data || []).map((row) => ({
      id: String(row.id),
      actor: String(row.actor || ''),
      action: String(row.action || ''),
      target: String(row.target || ''),
      details: String(row.details || ''),
      severity: row.severity === 'danger' || row.severity === 'warning' ? row.severity : 'info',
      timestamp: stampFromIso(row.created_at),
    }));
    return { users, reports, problemReports, complaints, auditLogs };
  } catch {
    return null;
  }
}

/** Best-effort audit write; the admin_write_audit function rejects non-admins. */
export async function writeAuditLogToSupabase(
  action: string,
  target: string,
  details: string,
  severity: AuditLogEntry['severity']
): Promise<void> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return;
  await client.rpc('admin_write_audit', {
    p_action: action,
    p_target: target,
    p_details: details,
    p_severity: severity,
  });
}

export async function updateProfileStatusInSupabase(id: string, status: 'active' | 'blocked'): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('profiles').update({ status }).eq('id', id);
  return !error;
}

export async function updateReportStatusInSupabase(id: string, status: ContentReport['status']): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('content_reports').update({ status }).eq('id', id);
  return !error;
}

export async function updateComplaintStatusInSupabase(id: string, status: OrderComplaint['status']): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.from('order_complaints').update({ status }).eq('id', id);
  return !error;
}

// ---- Team (staff) -----------------------------------------------------------
// Rows come from staff_members / staff_activity. RLS decides what each login
// sees: an owner gets the whole team and the log, a staff login only their
// own row.

/**
 * Submit a "report a problem" entry. Anyone (including guests) can insert;
 * the server-side trigger caps lengths, rewrites identity fields and
 * rate-limits per email, so only the basic fields are sent.
 */
export async function submitProblemReportToSupabase(input: {
  problemType: ProblemReport['problemType'];
  email: string;
  details: string;
  reporterName?: string;
  source: 'buyer' | 'merchant';
  storeId?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return { ok: false, error: 'Supabase غير مربوط بعد عبر متغيرات البيئة.' };
  const id = crypto.randomUUID();
  const { error } = await client.from('problem_reports').insert({
    id,
    problem_type: input.problemType,
    email: input.email,
    details: input.details,
    reporter_name: input.reporterName || null,
    source: input.source,
    store_id: input.storeId || null,
  });
  if (!error) {
    // Fire-and-forget: email the admin inbox about the new report. No-op
    // until a mail provider is configured server-side.
    void fetch('/api/report-notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ report_id: id }),
    }).catch(() => undefined);
    return { ok: true };
  }
  const msg = String(error.message || '');
  if (msg.includes('rate_limited')) return { ok: false, error: 'تم إرسال عدة بلاغات مؤخراً من هذا البريد. انتظر ساعة ثم أعد المحاولة.' };
  if (msg.includes('email_invalid')) return { ok: false, error: 'البريد الإلكتروني غير صالح.' };
  if (msg.includes('details_invalid')) return { ok: false, error: 'تفاصيل المشكلة يجب أن تكون بين 5 و4000 حرف.' };
  return { ok: false, error: 'تعذر إرسال البلاغ. جرّب لاحقاً.' };
}

export async function updateProblemReportInSupabase(
  id: string,
  patch: { status?: ProblemReport['status']; adminNote?: string; replyText?: string }
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client
    .from('problem_reports')
    .update({
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.adminNote !== undefined ? { admin_note: patch.adminNote } : {}),
      ...(patch.replyText !== undefined ? { reply_text: patch.replyText } : {}),
    })
    .eq('id', id);
  return !error;
}


// ---- Simple analytics -------------------------------------------------------

export interface PlatformAnalytics {
  orders: number;
  revenue: number;
  avgOrder: number;
  daily: { date: string; orders: number; revenue: number }[];
  byStore: { storeId: string; storeName: string; orders: number; revenue: number; units: number }[];
  byCategory: { categoryId: string | null; categoryName: string; units: number; revenue: number }[];
  coupons: { redemptions: number; discounts: number };
  referrals: { total: number; available: number; used: number; blocked: number };
  lowStock: { productId: string; name: string; storeName: string; stock: number; threshold: number }[];
}

export async function fetchPlatformAnalytics(
  from: string,
  to: string,
  storeId?: string | null,
  categoryId?: string | null
): Promise<PlatformAnalytics | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('get_platform_analytics', {
    p_from: from,
    p_to: to,
    p_store_id: storeId ?? null,
    p_category_id: categoryId ?? null,
  });
  if (error || !data) return null;
  return {
    orders: Number(data.orders || 0),
    revenue: Number(data.revenue || 0),
    avgOrder: Number(data.avgOrder || 0),
    daily: (data.daily || []).map((d: Record<string, unknown>) => ({
      date: String(d.date),
      orders: Number(d.orders || 0),
      revenue: Number(d.revenue || 0),
    })),
    byStore: (data.byStore || []) as PlatformAnalytics['byStore'],
    byCategory: (data.byCategory || []) as PlatformAnalytics['byCategory'],
    coupons: {
      redemptions: Number(data.coupons?.redemptions || 0),
      discounts: Number(data.coupons?.discounts || 0),
    },
    referrals: {
      total: Number(data.referrals?.total || 0),
      available: Number(data.referrals?.available || 0),
      used: Number(data.referrals?.used || 0),
      blocked: Number(data.referrals?.blocked || 0),
    },
    lowStock: (data.lowStock || []) as PlatformAnalytics['lowStock'],
  };
}

export interface AdminTeamMember {
  userId: string;
  fullName: string;
  email: string;
  role: string;
  permissions: Record<string, boolean>;
}

export async function fetchAdminTeam(): Promise<AdminTeamMember[] | null> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return null;
  const { data, error } = await client.rpc('admin_list_team');
  if (error) return null;
  return (data || []).map((row: Record<string, unknown>) => ({
    userId: String(row.user_id),
    fullName: String(row.full_name || ''),
    email: String(row.email || ''),
    role: String(row.role || ''),
    permissions: (row.permissions || {}) as Record<string, boolean>,
  }));
}

export async function setAdminPermission(userId: string, key: string, value: boolean): Promise<boolean> {
  const client = getSupabaseClient();
  if (!isSupabaseConfigured || !client) return false;
  const { error } = await client.rpc('admin_set_permission', {
    p_user_id: userId,
    p_key: key,
    p_value: value,
  });
  return !error;
}

// ---------------------------------------------------------------------------
// Phase 7: review replies, review reports, notifications and preferences
// ---------------------------------------------------------------------------
