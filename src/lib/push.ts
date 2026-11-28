import { getSupabaseAccessToken, isSupabaseConfigured } from './supabaseClient';

function b64uToUint8(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/**
 * Subscribe this device to Web Push and register the subscription server-side.
 * Silently no-ops when push is unavailable or the user declines: this is a
 * best-effort upgrade over in-app notifications.
 */
export async function ensurePushSubscription(): Promise<'subscribed' | 'unsupported' | 'denied' | 'skipped'> {
  if (!isSupabaseConfigured) return 'skipped';
  if (typeof window === 'undefined') return 'skipped';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }

  let permission = Notification.permission;
  if (permission === 'denied') return 'denied';
  if (permission === 'default') {
    permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';
  }

  try {
    const keyRes = await fetch('/api/push/vapid-key');
    if (!keyRes.ok) return 'skipped';
    const { key } = (await keyRes.json()) as { key?: string };
    if (!key) return 'skipped';

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: b64uToUint8(key) as BufferSource,
      });
    }

    const token = await getSupabaseAccessToken();
    if (!token) return 'skipped';
    const subJson = subscription.toJSON();
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ endpoint: subscription.endpoint, keys: subJson.keys }),
    });
    return res.ok ? 'subscribed' : 'skipped';
  } catch {
    return 'skipped';
  }
}
