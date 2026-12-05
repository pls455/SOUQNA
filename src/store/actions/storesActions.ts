import type { MarketplaceContextValue } from '../contextValue';
import { replyToReviewInSupabase, deleteProductFromSupabase, fetchSupabaseMarketplaceData, fetchVariantsForProductsFromSupabase, insertProductToSupabase, insertStoreFromApplicationToSupabase, updateProductInSupabase, updateStoreApplicationStatusInSupabase, updateStoreRowInSupabase, updateStoreSettingsInSupabase, updateOrderStatusInSupabase, persistStoreApplicationToSupabase } from '../../services/supabaseRepository';
import { getSupabaseClient, isSupabaseConfigured } from '../../lib/supabaseClient';
import { OrderStatus, Product, Store, StoreApplication, StoreStatus } from '../../types/marketplace';
import { appendOrderTimeline, addPlanMonth, localDateString, nowStamp } from '../../utils/marketplace';
import type { MarketplaceCore } from '../useMarketplaceCore';
import type { UiActions } from '../actions/uiActions';

export function createStoresActions(core: MarketplaceCore, ui: UiActions) {
  const {
    setApplications,
    setSelectedApplicationId,
    authProfile,
    setStores,
    setProducts,
    applications,
    stores,
    products,
    orders,
    setOrders,
  } = core;
  const {
    showToast,
    pushAudit,
  } = ui;



  const submitStoreApplication: MarketplaceContextValue['submitStoreApplication'] = (app, applicantId) => {
    const created: StoreApplication = {
      ...app,
      id: `app-${Date.now()}`,
      status: 'pending',
      submittedAt: nowStamp(),
    };
    setApplications((prev) => [created, ...prev]);
    setSelectedApplicationId(created.id);
    // The database creates the merchant's pending store with the application.
    // Reload so the merchant can enter their dashboard right away.
    void persistStoreApplicationToSupabase(created, applicantId ?? authProfile?.id ?? null).then(async (ok) => {
      if (!ok) return;
      const remote = await fetchSupabaseMarketplaceData();
      if (!remote) return;
      setStores(remote.stores);
      setProducts(remote.products);
      setApplications(remote.applications);
    });
    showToast('تم إرسال طلب إنشاء المتجر للمراجعة الإدارية', 'success');
    return created;
  };


  const reviewStoreApplication: MarketplaceContextValue['reviewStoreApplication'] = async (
    appId,
    decision,
    options
  ) => {
    const targetApp = applications.find((a) => a.id === appId);
    if (!targetApp) return;

    setApplications((prev) =>
      prev.map((a) =>
        a.id === appId
          ? {
              ...a,
              status: decision,
              rejectionReason: decision === 'rejected' ? options?.reason : a.rejectionReason,
              infoRequestNote: decision === 'needs_info' ? options?.reason : a.infoRequestNote,
            }
          : a
      )
    );
    await updateStoreApplicationStatusInSupabase(appId, decision, options?.reason);
    // Email the applicant about the decision (best effort, never blocks the admin).
    if (isSupabaseConfigured) {
      void (async () => {
        try {
          const { data } = (await getSupabaseClient()?.auth.getSession()) || { data: null };
          const token = data?.session?.access_token;
          if (!token) return;
          await fetch('/api/application-decision', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ applicationId: appId }),
          });
        } catch {
          /* email is best effort */
        }
      })();
    }

    if (decision === 'approved') {
      const existing = stores.find(
        (s) => s.username.toLowerCase() === targetApp.username.toLowerCase()
      );
      if (existing && existing.status === 'pending') {
        // The store was created pending when the merchant applied; approving
        // the application publishes it (and applies the verified badge choice).
        const verified = Boolean(options?.verifyStore);
        const okUpdate = await updateStoreRowInSupabase(existing.id, { status: 'approved', verified });
        if (isSupabaseConfigured && !okUpdate) {
          showToast('تعذر اعتماد المتجر في قاعدة البيانات — حاول مرة أخرى', 'danger');
          return;
        }
        setStores((prev) =>
          prev.map((s) => (s.id === existing.id ? { ...s, status: 'approved', verified } : s))
        );
      }
      if (!existing) {
        const start = localDateString();
        const end = addPlanMonth(start);
        const newStore: Store = {
          id: `store-${Date.now()}`,
          name: targetApp.storeName,
          username: targetApp.username,
          ownerName: targetApp.ownerName,
          email: targetApp.email,
          phone: targetApp.phone,
          whatsapp: targetApp.whatsapp,
          region: targetApp.region,
          description: targetApp.description,
          coverImage: targetApp.coverUrl || '',
          logoText: targetApp.storeName.trim().slice(0, 1) || 'م',
          verified: Boolean(options?.verifyStore),
          featured: false,
          status: 'approved',
          rating: 0,
          reviewCount: 0,
          workingHours: 'السبت - الخميس: 9:00 صباحاً - 6:00 مساءً',
          plan: 'free',
          planStartDate: start,
          planEndDate: end,
          deliveryFees: { [targetApp.region]: 10 },
          policies: 'الدفع بالتنسيق المباشر مع المتجر عند الاستلام.',
          orderNotificationsEnabled: true,
          views: 0,
          createdAt: new Date().toISOString(),
        };
        const remoteId = await insertStoreFromApplicationToSupabase(
          targetApp,
          newStore.verified
        );
        if (isSupabaseConfigured && !remoteId) {
          showToast('تعذر حفظ المتجر في قاعدة البيانات — حاول مرة أخرى', 'danger');
          return;
        }
        setStores((prev) => [{ ...newStore, id: remoteId || newStore.id }, ...prev]);
      }
      pushAudit(
        'اعتماد طلب إنشاء متجر',
        `${targetApp.storeName} (@${targetApp.username})`,
        options?.verifyStore ? 'تم الاعتماد مع منح شارة التوثيق.' : 'تم الاعتماد كمتجر غير موثق مبدئياً.',
        'info'
      );
      showToast(`تم اعتماد متجر "${targetApp.storeName}" بنجاح`, 'success');
    } else if (decision === 'rejected') {
      const pendingStore = stores.find(
        (s) => s.username.toLowerCase() === targetApp.username.toLowerCase() && s.status === 'pending'
      );
      if (pendingStore) {
        await updateStoreRowInSupabase(pendingStore.id, { status: 'archived' });
        setStores((prev) => prev.map((s) => (s.id === pendingStore.id ? { ...s, status: 'archived' } : s)));
      }
      pushAudit(
        'رفض طلب إنشاء متجر',
        `${targetApp.storeName} (@${targetApp.username})`,
        options?.reason || 'بيانات غير مكتملة',
        'danger'
      );
      showToast('تم رفض الطلب وتسجيل السبب', 'danger');
    } else {
      pushAudit(
        'طلب استكمال بيانات متجر',
        `${targetApp.storeName} (@${targetApp.username})`,
        options?.reason || 'مستندات إضافية مطلوبة',
        'warning'
      );
      showToast('تم إرسال طلب استكمال البيانات للتاجر', 'info');
    }
  };


  const updateStoreStatus = (storeId: string, status: StoreStatus, reason: string) => {
    const target = stores.find((s) => s.id === storeId);
    setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, status } : s)));
    void updateStoreRowInSupabase(storeId, { status });
    if (target) {
      const actionMap: Record<StoreStatus, string> = {
        pending: 'إعادة المتجر لقيد المراجعة',
        approved: 'إعادة تفعيل متجر',
        suspended: 'إيقاف متجر',
        archived: 'أرشفة متجر',
      };
      pushAudit(
        actionMap[status],
        `${target.name} (@${target.username})`,
        reason,
        status === 'approved' ? 'info' : 'danger'
      );
    }
    showToast('تم تحديث حالة المتجر بنجاح', status === 'approved' ? 'success' : 'danger');
  };


  const toggleStoreVerification = (storeId: string) => {
    const target = stores.find((s) => s.id === storeId);
    if (!target) return;
    const next = !target.verified;
    setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, verified: next } : s)));
    void updateStoreRowInSupabase(storeId, { verified: next });
    pushAudit(
      next ? 'توثيق متجر' : 'إلغاء توثيق متجر',
      `${target.name} (@${target.username})`,
      next ? 'منح شارة التوثيق الرسمية' : 'إزالة شارة التوثيق',
      next ? 'info' : 'warning'
    );
    showToast(next ? 'تم توثيق المتجر' : 'تم إلغاء توثيق المتجر', 'info');
  };


  const updateStoreSettings = (storeId: string, patch: Partial<Store>) => {
    void (async () => {
      const result = await updateStoreSettingsInSupabase(storeId, patch);
      if (isSupabaseConfigured && !result.ok) {
        showToast(
          result.duplicateUsername ? 'اسم المستخدم مستخدم من متجر آخر، اختر اسماً مختلفاً' : 'تعذر حفظ الإعدادات، حاول مرة أخرى',
          'danger'
        );
        return;
      }
      setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, ...patch } : s)));
      showToast('تم حفظ إعدادات المتجر', 'success');
    })();
  };


  const addProduct: MarketplaceContextValue['addProduct'] = (product) => {
    const created: Product = {
      ...product,
      id: `prod-${crypto.randomUUID()}`,
      views: 0,
      rating: 0,
      reviewCount: 0,
      createdAt: new Date().toISOString(),
      reviews: [],
    };
    void insertProductToSupabase(created).then(async (remoteId) => {
      if (remoteId) {
        let realVariants = created.variants;
        if (created.variants.length > 0) {
          // Swap the optimistic variant ids for the database ids, or orders against them fail.
          const fetched = await fetchVariantsForProductsFromSupabase([remoteId]);
          realVariants = fetched?.get(remoteId) ?? created.variants;
        }
        setProducts((prev) =>
          prev.map((p) => (p.id === created.id ? { ...p, id: remoteId, variants: realVariants } : p))
        );
      } else if (isSupabaseConfigured) {
        // Roll the optimistic insert back: a product that only exists locally
        // disappears on reload and the merchant would never know why.
        setProducts((prev) => prev.filter((p) => p.id !== created.id));
        showToast('تعذر حفظ المنتج في قاعدة البيانات — حاول مرة أخرى', 'danger');
      }
    });
    setProducts((prev) => [created, ...prev]);
    showToast(`تمت إضافة المنتج "${created.name}"`, 'success');
    return created;
  };


  const updateProduct = (productId: string, patch: Partial<Product>) => {
    setProducts((prev) => prev.map((p) => (p.id === productId ? { ...p, ...patch } : p)));
    void (async () => {
      const ok = await updateProductInSupabase(productId, patch);
      if (ok && patch.variants !== undefined) {
        // Same id swap as addProduct: upserted variants come back with database ids.
        const fetched = await fetchVariantsForProductsFromSupabase([productId]);
        const realVariants = fetched?.get(productId);
        if (realVariants) {
          setProducts((prev) =>
            prev.map((p) => (p.id === productId ? { ...p, variants: realVariants } : p))
          );
        }
      }
    })();
    showToast('تم تحديث بيانات المنتج', 'success');
  };


  const duplicateProduct = (productId: string) => {
    const original = products.find((p) => p.id === productId);
    if (!original) return;
    const copy: Product = {
      ...original,
      id: `prod-${crypto.randomUUID()}`,
      name: `${original.name} (نسخة)`,
      views: 0,
      createdAt: new Date().toISOString(),
    };
    void insertProductToSupabase(copy).then((remoteId) => {
      if (remoteId) {
        setProducts((prev) => prev.map((p) => (p.id === copy.id ? { ...p, id: remoteId } : p)));
      }
    });
    setProducts((prev) => [copy, ...prev]);
    showToast('تم نسخ المنتج بنجاح', 'success');
  };


  const deleteProduct = (productId: string) => {
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    void deleteProductFromSupabase(productId);
    showToast('تم حذف المنتج', 'danger');
  };


  const updateOrderStatus = (
    orderId: string,
    nextStatus: OrderStatus,
    actor: string,
    note?: string
  ) => {
    const target = orders.find((o) => o.id === orderId);
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? appendOrderTimeline(o, nextStatus, actor, note, nowStamp()) : o
      )
    );
    if (target) {
      const updated = appendOrderTimeline(target, nextStatus, actor, note, nowStamp());
      void updateOrderStatusInSupabase(target.orderNumber, nextStatus, updated.timeline);
    }
    showToast('تم تحديث حالة الطلب وتسجيلها في التسلسل الزمني', 'success');
  };


  const updateOrderInternalNote = (orderId: string, note: string) => {
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, internalNote: note } : o)));
    showToast('تم حفظ الملاحظة الداخلية', 'info');
  };


  // Monthly featured-hours quota (Business/Ultra) is enforced server-side by
  // set_store_featured; hours accrue while featured and reset each month.
  const toggleStoreFeatured = async (storeId: string) => {
    const target = stores.find((s) => s.id === storeId);
    if (!target) return;
    const next = !target.featured;
    const client = getSupabaseClient();
    if (client && isSupabaseConfigured) {
      const { data, error } = await client.rpc('set_store_featured', {
        p_store_id: storeId,
        p_featured: next,
      });
      const result = data as { ok?: boolean; reason?: string; used_hours?: number } | null;
      if (error || !result?.ok) {
        showToast(result?.reason || 'تعذر تحديث إبراز المتجر', 'danger');
        return;
      }
      setStores((prev) =>
        prev.map((s) =>
          s.id === storeId
            ? { ...s, featured: next, featuredHoursUsed: Number(result.used_hours ?? s.featuredHoursUsed ?? 0) }
            : s
        )
      );
    } else {
      setStores((prev) => prev.map((s) => (s.id === storeId ? { ...s, featured: next } : s)));
    }
    showToast(next ? 'تم إبراز المتجر في الواجهة الرئيسية' : 'تم إلغاء إبراز المتجر', 'success');
  };


  const replyToReview = async (productId: string, reviewId: string, reply: string): Promise<boolean> => {
    const ok = await replyToReviewInSupabase(reviewId, reply);
    if (!ok) {
      showToast('تعذر حفظ الرد — تأكد من الاتصال', 'danger');
      return false;
    }
    const stamp = reply.trim() ? new Date().toISOString() : undefined;
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId
          ? {
              ...p,
              reviews: p.reviews.map((r) =>
                r.id === reviewId
                  ? { ...r, merchantReply: reply.trim() || undefined, merchantReplyAt: stamp }
                  : r
              ),
            }
          : p
      )
    );
    showToast(reply.trim() ? 'تم نشر ردك على المراجعة' : 'تم حذف الرد', 'success');
    return true;
  };

  return {
    submitStoreApplication,
    reviewStoreApplication,
    updateStoreStatus,
    toggleStoreVerification,
    updateStoreSettings,
    addProduct,
    updateProduct,
    duplicateProduct,
    deleteProduct,
    updateOrderStatus,
    updateOrderInternalNote,
    toggleStoreFeatured,
    replyToReview,
  };
}
