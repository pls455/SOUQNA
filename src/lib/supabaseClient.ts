import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';

import { setTurnstileToken, takeTurnstileToken, turnstileSiteKey } from './turnstile';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!clientInstance) {
    // A password-recovery link lands with type=recovery in the URL hash/query.
    // Remember it before the client consumes the URL so the UI can ask for a
    // new password even if it mounts later.
    try {
      if (typeof window !== 'undefined' && /[#&?]type=recovery/.test(window.location.hash + window.location.search)) {
        sessionStorage.setItem('souqna_recovery', '1');
      }
    } catch {
      /* storage unavailable */
    }
    clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return clientInstance;
}

export async function getSupabaseSession(): Promise<Session | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session;
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  const session = await getSupabaseSession();
  return session?.access_token ?? null;
}

/**
 * Case-insensitive store username availability check via the
 * username_available RPC (security definer: answers yes/no without
 * exposing other people's applications under RLS).
 * Returns null when Supabase is not configured or the check failed.
 */
export async function checkUsernameAvailable(username: string): Promise<boolean | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.rpc('username_available', { p_username: username });
  if (error || typeof data !== 'boolean') return null;
  return data;
}

export type SupabaseProfile = {
  id: string;
  full_name: string;
  email: string;
  role: string;
  status: 'active' | 'blocked';
  region: string;
  phone?: string;
};

export async function getSupabaseProfile(userId?: string): Promise<SupabaseProfile | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const user = userId ? { id: userId } : (await client.auth.getUser()).data.user;
  if (!user) return null;
  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, email, role, status, region, phone')
    .eq('id', user.id)
    .maybeSingle();
  if (error || !data) return null;
  return data as SupabaseProfile;
}

export type GuestOrderTracking = {
  orderNumber: string;
  storeName: string;
  status: string;
  total: number;
  createdAt: string;
  timeline: { status?: string; label?: string; timestamp?: string; note?: string }[];
};

/**
 * Guest order tracking: returns a limited status view when the caller knows
 * both the order number and the phone on the order (audit fix Dec 2026:
 * guests previously lost tracking once local state was gone).
 */
export async function trackGuestOrder(
  orderNumber: string,
  phone: string
): Promise<{ order?: GuestOrderTracking; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { error: 'Supabase غير مربوط بعد عبر متغيرات البيئة.' };
  const { data, error } = await client.rpc('track_guest_order', {
    p_order_number: orderNumber,
    p_phone: phone,
  });
  if (error || !data) return { error: 'تعذر البحث عن الطلب. جرّب لاحقاً.' };
  const result = data as {
    ok?: boolean;
    reason?: string;
    order_number?: string;
    store_name?: string;
    status?: string;
    total?: number;
    created_at?: string;
    timeline?: GuestOrderTracking['timeline'];
  };
  if (!result.ok) {
    if (result.reason === 'rate_limited') return { error: 'محاولات كثيرة. انتظر ساعة ثم أعد المحاولة.' };
    return { error: 'لم نعثر على طلب بهذا الرقم مع هذا الهاتف. تحقق منهما.' };
  }
  return {
    order: {
      orderNumber: result.order_number || orderNumber,
      storeName: result.store_name || 'متجر',
      status: result.status || 'new',
      total: Number(result.total || 0),
      createdAt: result.created_at || '',
      timeline: Array.isArray(result.timeline) ? result.timeline : [],
    },
  };
}

export async function signInSupabaseEmail(email: string, password: string): Promise<{
  user: User | null;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return { user: null, error: 'Supabase غير مربوط بعد عبر متغيرات البيئة.' };
  }
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) return { user: null, error: error.message };
  return { user: data.user };
}

export async function signUpSupabaseEmail(params: {
  email: string;
  password: string;
  fullName: string;
  role: 'buyer' | 'merchant';
  region: string;
  phone?: string;
}): Promise<{ user: User | null; error?: string; needsConfirmation?: boolean }> {
  const client = getSupabaseClient();
  if (!client) {
    return { user: null, error: 'Supabase غير مربوط بعد عبر متغيرات البيئة.' };
  }
  if (params.role === 'merchant') {
    // Merchant accounts are created on the server, and confirmed only after the email code check passed.
    try {
      const res = await fetch('/api/merchant-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: params.email,
          password: params.password,
          fullName: params.fullName,
          region: params.region,
          phone: params.phone,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!data.ok) {
        const msg: Record<string, string> = {
          email_not_verified: 'تحقق من بريدك بالرمز أولاً ثم أعد المحاولة.',
          email_exists: 'هذا البريد مسجّل من قبل. سجّل دخولك أو استعد كلمة المرور.',
          weak_password: 'كلمة المرور يجب أن تكون 8 خانات على الأقل.',
        };
        return { user: null, error: msg[data.error || ''] || 'تعذر إنشاء الحساب. جرّب لاحقاً.' };
      }
    } catch {
      return { user: null, error: 'تعذر الاتصال. جرّب لاحقاً.' };
    }
    const signedIn = await client.auth.signInWithPassword({ email: params.email, password: params.password });
    if (signedIn.error || !signedIn.data.user) return { user: null, error: signedIn.error?.message || 'تعذر تسجيل الدخول.' };
    return { user: signedIn.data.user };
  }
  const captchaToken = takeTurnstileToken();
  if (turnstileSiteKey && !captchaToken) {
    return { user: null, error: 'أكمل التحقق الأمني أولاً ثم أعد المحاولة.' };
  }
  const { data, error } = await client.auth.signUp({
    email: params.email,
    password: params.password,
    options: {
      ...(captchaToken ? { captchaToken } : {}),
      data: {
        full_name: params.fullName,
        role: params.role,
        region: params.region,
        phone: params.phone || '',
      },
    },
  });
  setTurnstileToken('');
  if (error) return { user: null, error: error.message };
  // Supabase hides existing emails: it answers OK with an empty identities list and sends no mail.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { user: null, error: 'هذا البريد مسجّل من قبل. سجّل دخولك أو استعد كلمة المرور.' };
  }
  // No session back = the project requires email confirmation first.
  return { user: data.user, needsConfirmation: !data.session };
}

export async function signOutSupabase(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

export async function inviteTeamMember(params: {
  action: 'platform_admin' | 'store_staff';
  email: string;
  fullName: string;
  storeId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase غير مربوط بعد عبر متغيرات البيئة.' };
  const { data, error } = await client.functions.invoke('invite-team-member', { body: params });
  if (error) return { ok: false, error: error.message };
  if (!data?.ok) return { ok: false, error: data?.error || 'تعذر إرسال الدعوة.' };
  return { ok: true };
}

/**
 * Invites a staff member through the server (Pages Function). The server
 * checks the caller owns the store and has a Business/Ultra plan, sends the
 * Supabase invite email and stores the staff_members row.
 */
export async function inviteStoreStaff(params: {
  storeId: string;
  name: string;
  email: string;
  role: string;
  permissions: { manageProducts: boolean; manageOrders: boolean; viewAnalytics: boolean };
}): Promise<{ ok: boolean; error?: string }> {
  const token = await getSupabaseAccessToken();
  if (!token) return { ok: false, error: 'يجب تسجيل الدخول أولاً.' };
  try {
    const res = await fetch('/api/team/invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) return { ok: false, error: data.error || 'تعذر إرسال دعوة الموظف.' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

/** Sends the password recovery email. The reply is always generic so it never reveals which emails exist. */
export async function requestPasswordReset(email: string): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase غير مربوط.' };
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/merchant`,
  });
  if (error && /rate|limit|too many/i.test(error.message)) {
    return { ok: false, error: 'طلبات كثيرة، حاول بعد قليل.' };
  }
  return { ok: true };
}

export function isRecoveryPending(): boolean {
  try {
    return sessionStorage.getItem('souqna_recovery') === '1';
  } catch {
    return false;
  }
}

export function clearRecoveryPending(): void {
  try {
    sessionStorage.removeItem('souqna_recovery');
  } catch {
    /* ignore */
  }
}

/** Invited staff land signed in with no password; this lets them set one. */
export async function setOwnPassword(password: string): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase غير مربوط.' };
  const { error } = await client.auth.updateUser({ password, data: { needs_password: false } });
  if (!error) clearRecoveryPending();
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** True when this user has an active staff_members row (RLS: only their own is visible). */
export async function hasActiveStaffRow(userId: string): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const { data } = await client.from('staff_members').select('id').eq('user_id', userId).eq('active', true).limit(1);
  return Boolean(data && data.length > 0);
}

/** Email verification code before a store application (see functions/api/email-otp.ts). */
export async function requestEmailOtp(email: string): Promise<{ ok: boolean; error?: string; retryAfter?: number }> {
  try {
    const res = await fetch('/api/email-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'send', email: email.trim() }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; retry_after?: number };
    return { ok: Boolean(data.ok), error: data.error, retryAfter: data.retry_after };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export async function confirmEmailOtp(email: string, code: string): Promise<{ ok: boolean; error?: string; attemptsLeft?: number }> {
  try {
    const res = await fetch('/api/email-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify', email: email.trim(), code }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; attempts_left?: number };
    return { ok: Boolean(data.ok), error: data.error, attemptsLeft: data.attempts_left };
  } catch {
    return { ok: false, error: 'network' };
  }
}
