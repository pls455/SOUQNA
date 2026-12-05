import { useCallback } from 'react';
import { recordAdEventInSupabase, fetchMyNotificationsFromSupabase, markNotificationReadInSupabase, upsertMyNotificationPrefsInSupabase, writeAuditLogToSupabase, recordVisitInSupabase } from '../../services/supabaseRepository';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { type NotificationPrefs, AuditLogEntry } from '../../types/marketplace';
import { nowStamp } from '../../utils/marketplace';
import type { MarketplaceCore } from '../useMarketplaceCore';

export function createUiActions(core: MarketplaceCore) {
  const {
    setToast,
    adminAuthenticated,
    setAuditLogs,
    authProfile,
    setSelectedProductId,
    setProducts,
    setBuyerScreen,
    setSelectedStoreId,
    setStores,
    stores,
    setCheckoutStoreId,
    setActiveOrderId,
    buyerAccount,
    setNotifications,
    setNotificationPrefs,
  } = core;



  const showToast = (message: string, tone: 'success' | 'info' | 'danger' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3200);
  };


  const pushAudit = (
    action: string,
    target: string,
    details: string,
    severity: AuditLogEntry['severity'] = 'info'
  ) => {
    if (isSupabaseConfigured && adminAuthenticated) {
      void writeAuditLogToSupabase(action, target, details, severity);
    }
    setAuditLogs((prev) => [
      {
        id: `log-${Date.now()}`,
        actor: authProfile?.full_name || authProfile?.email || 'مدير المنصة',
        action,
        target,
        details,
        severity,
        timestamp: nowStamp(),
      },
      ...prev,
    ]);
  };


  const openProduct = (productId: string) => {
    setSelectedProductId(productId);
    recordVisitInSupabase('product', productId);
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('souqna_recently_viewed');
        const ids: string[] = raw ? (JSON.parse(raw) as string[]) : [];
        const next = [productId, ...ids.filter((id) => id !== productId)].slice(0, 12);
        window.localStorage.setItem('souqna_recently_viewed', JSON.stringify(next));
      } catch {
        /* ignore storage errors */
      }
    }
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, views: p.views + 1 } : p))
    );
    setBuyerScreen('product');
  };


  const openStore = (storeId: string) => {
    setSelectedStoreId(storeId);
    recordVisitInSupabase('store', storeId);
    setStores((prev) =>
      prev.map((s) => (s.id === storeId ? { ...s, views: s.views + 1 } : s))
    );
    setBuyerScreen('store');
    const username = stores.find((s) => s.id === storeId)?.username;
    if (username && typeof window !== 'undefined' && window.location.pathname !== `/store/${username}`) {
      window.history.pushState({}, '', `/store/${username}`);
    }
  };


  const startCheckoutForStore = (storeId: string) => {
    setCheckoutStoreId(storeId);
    setBuyerScreen('checkout');
  };


  const openOrderTracking = (orderId: string) => {
    setActiveOrderId(orderId);
    setBuyerScreen('order-tracking');
  };


  const refreshNotifications = useCallback(async () => {
    if (!buyerAccount.signedIn) {
      setNotifications([]);
      return;
    }
    const rows = await fetchMyNotificationsFromSupabase();
    if (rows) setNotifications(rows);
  }, [buyerAccount.signedIn]);


  // Ad event recording, deduped per session per campaign+kind.
  const recordAdEvent = useCallback((campaignId: string, kind: 'impression' | 'click') => {
    try {
      const key = `souqna_ad_ev_${kind}_${campaignId}`;
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, '1');
    } catch {
      /* ignore storage errors */
    }
    void recordAdEventInSupabase(campaignId, kind);
  }, []);


  const markNotificationRead = (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, readAt: new Date().toISOString() } : n))
    );
    void markNotificationReadInSupabase(notificationId);
  };


  const setNotificationPref = (key: keyof NotificationPrefs, value: boolean) => {
    setNotificationPrefs((prev) => {
      const next = { ...prev, [key]: value };
      void upsertMyNotificationPrefsInSupabase(next).then((ok) => {
        if (!ok) showToast('حُفظ محلياً فقط — تعذر حفظ التفضيلات في قاعدة البيانات', 'danger');
      });
      return next;
    });
  };

  return {
    showToast,
    pushAudit,
    openProduct,
    openStore,
    startCheckoutForStore,
    openOrderTracking,
    refreshNotifications,
    recordAdEvent,
    markNotificationRead,
    setNotificationPref,
  };
}

export type UiActions = ReturnType<typeof createUiActions>;
