import type { MarketplaceContextValue } from '../contextValue';
import { reportReviewToSupabase, persistOrderToSupabase, orderFailureMessage, submitStoreRatingToSupabase, submitProductReviewToSupabase, cancelOrderByBuyerInSupabase, followStoreInSupabase, unfollowStoreInSupabase, addToWishlistInSupabase, removeFromWishlistInSupabase } from '../../services/supabaseRepository';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { localMarketplaceRepository } from '../../services/marketplaceRepository';
import { CartItem, GazaRegion, Order } from '../../types/marketplace';
import { addToStoreCart, appendOrderTimeline, nowStamp, removeFromStoreCart, updateStoreCartQuantity, generateOrderNumber } from '../../utils/marketplace';
import type { MarketplaceCore } from '../useMarketplaceCore';
import type { UiActions } from '../actions/uiActions';

export function createBuyerActions(core: MarketplaceCore, ui: UiActions) {
  const {
    favorites,
    authProfile,
    setFavorites,
    followedStoreIds,
    setFollowedStoreIds,
    setStores,
    setCompareIds,
    setSearchHistory,
    products,
    cartsByStore,
    setCartsByStore,
    setCartFeedbackCount,
    setBuyerAccount,
    setCategories,
    setProducts,
    setOrders,
    setApplications,
    setPlans,
    setStaff,
    setStaffActivity,
    setPayments,
    setCoupons,
    setUsers,
    setReports,
    setComplaints,
    setAuditLogs,
    setPlatformSettings,
    stores,
    buyerAccount,
    setBuyerScreen,
    setActiveOrderId,
    orders,
    ratedOrderIds,
    setRatedOrderIds,
  } = core;
  const {
    showToast,
  } = ui;



  const toggleFavorite = (productId: string) => {
    const wasFavorite = favorites.includes(productId);
    if (authProfile?.id) {
      void (wasFavorite ? removeFromWishlistInSupabase(productId) : addToWishlistInSupabase(productId));
    }
    setFavorites((prev) => {
      const exists = prev.includes(productId);
      showToast(exists ? 'تمت الإزالة من المفضلة' : 'تمت الإضافة إلى المفضلة', 'info');
      return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
    });
  };


  const toggleFollowStore = (storeId: string) => {
    const wasFollowing = followedStoreIds.includes(storeId);
    setFollowedStoreIds((prev) =>
      wasFollowing ? prev.filter((id) => id !== storeId) : [...prev, storeId]
    );
    setStores((prev) =>
      prev.map((st) =>
        st.id === storeId
          ? { ...st, followersCount: Math.max(0, (st.followersCount ?? 0) + (wasFollowing ? -1 : 1)) }
          : st
      )
    );
    showToast(wasFollowing ? 'ألغيت متابعة المتجر' : 'أصبحت تتابع هذا المتجر', 'info');
    if (authProfile?.id) {
      void (wasFollowing ? unfollowStoreInSupabase(storeId) : followStoreInSupabase(storeId));
    }
  };


  const toggleCompare = (productId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 3) {
        showToast('يمكن مقارنة 3 منتجات كحد أقصى', 'info');
        return prev;
      }
      return [...prev, productId];
    });
  };


  const clearCompare = () => setCompareIds([]);


  const addSearchHistory = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setSearchHistory((prev) => [clean, ...prev.filter((t) => t !== clean)].slice(0, 6));
  };


  const clearSearchHistory = () => setSearchHistory([]);


  // Display-side guard only: the database refuses orders above the real stock.
  const stockLimitFor = (storeId: string, productId: string, extra: number): number | null => {
    const product = products.find((p) => p.id === productId);
    if (!product) return null;
    const inCart = (cartsByStore[storeId] ?? [])
      .filter((i) => i.productId === productId)
      .reduce((sum, i) => sum + i.quantity, 0);
    return inCart + extra > product.stock ? Math.max(0, product.stock - inCart) : null;
  };


  const addToCart = (item: CartItem) => {
    const room = stockLimitFor(item.storeId, item.productId, item.quantity);
    if (room !== null) {
      showToast(room > 0 ? `المتوفر ${room} قطعة فقط من هذا المنتج` : 'وصلت للكمية المتوفرة من هذا المنتج', 'info');
      return;
    }
    setCartsByStore((prev) => addToStoreCart(prev, item));
    setCartFeedbackCount((c) => c + 1);
    showToast(`تمت إضافة "${item.name}" إلى سلة المتجر`, 'success');
  };


  const updateCartQty = (
    storeId: string,
    productId: string,
    delta: number,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    if (delta > 0 && stockLimitFor(storeId, productId, delta) !== null) {
      showToast('وصلت للكمية المتوفرة من هذا المنتج', 'info');
      return;
    }
    setCartsByStore((prev) =>
      updateStoreCartQuantity(prev, storeId, productId, delta, selectedSize, selectedColor)
    );
  };


  const removeCartItem = (
    storeId: string,
    productId: string,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    setCartsByStore((prev) =>
      removeFromStoreCart(prev, storeId, productId, selectedSize, selectedColor)
    );
    showToast('تم حذف المنتج من السلة', 'info');
  };


  const toggleBuyerSignIn = (name?: string, phone?: string) => {
    setBuyerAccount((prev) => ({
      ...prev,
      signedIn: !prev.signedIn,
      name: name ?? (prev.signedIn ? 'زائر كريم' : 'مستخدم سوقنا'),
      phone: phone ?? prev.phone,
    }));
  };


  const addBuyerAddress = (region: GazaRegion, address: string) => {
    if (!address.trim()) return;
    setBuyerAccount((prev) => ({
      ...prev,
      addresses: [
        ...prev.addresses,
        { id: `addr-${Date.now()}`, region, address: address.trim() },
      ],
    }));
    showToast('تم حفظ العنوان الجديد', 'success');
  };


  const removeBuyerAddress = (id: string) => {
    setBuyerAccount((prev) => ({
      ...prev,
      addresses: prev.addresses.filter((a) => a.id !== id),
    }));
    showToast('تم حذف العنوان', 'info');
  };


  const resetDemoData = () => {
    const fresh = localMarketplaceRepository.reset();
    setCategories(fresh.categories);
    setStores(fresh.stores);
    setProducts(fresh.products);
    setOrders(fresh.orders);
    setApplications(fresh.applications);
    setPlans(fresh.plans);
    setStaff(fresh.staff);
    setStaffActivity(fresh.staffActivity);
    setPayments(fresh.payments);
    setCoupons(fresh.coupons);
    setUsers(fresh.users);
    setReports(fresh.reports);
    setComplaints(fresh.complaints);
    setAuditLogs(fresh.auditLogs);
    setPlatformSettings(fresh.platformSettings);
    setCartsByStore(fresh.cartsByStore);
    setFavorites(fresh.favorites);
    setSearchHistory(fresh.searchHistory);
    setBuyerAccount(fresh.buyerAccount);
    showToast('تمت إعادة تهيئة البيانات الافتراضية', 'info');
  };


  const placeOrder: MarketplaceContextValue['placeOrder'] = (payload) => {
    const store = stores.find((s) => s.id === payload.storeId);
    const items = cartsByStore[payload.storeId] ?? [];
    // Random number (not derived from the orders this device can see, which made
    // different guests generate the same number). A rare clash is retried below.
    const newNumber = generateOrderNumber();
    const newOrder: Order = {
      id: `ord-${crypto.randomUUID()}`,
      orderNumber: newNumber,
      storeId: payload.storeId,
      storeName: store?.name ?? 'متجر',
      customerName: payload.customerName,
      customerPhone: payload.customerPhone,
      region: payload.region,
      address: payload.address,
      notes: payload.notes,
      channel: payload.channel,
      couponCode: payload.couponCode,
      isGuest: !authProfile,
      placedHere: true,
      items,
      subtotal: payload.subtotal,
      deliveryFee: payload.deliveryFee,
      total: payload.total,
      status: 'new',
      timeline: [
        {
          status: 'new',
          label: 'طلب جديد',
          timestamp: nowStamp(),
          note:
            payload.channel === 'whatsapp'
              ? 'تم إرسال الطلب عبر واتساب'
              : 'تم إرسال الطلب عبر منصة سوقنا',
          actor: buyerAccount.signedIn ? buyerAccount.name : 'المشتري (ضيف)',
        },
      ],
      createdAt: new Date().toISOString(),
    };

    setOrders((prev) => [newOrder, ...prev]);
    void (async () => {
      let current = newOrder;
      let failure: { reason?: string; productName?: string } = {};
      // One request id for every retry of this checkout, so it can never be saved twice.
      const requestId = crypto.randomUUID();
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const result = await persistOrderToSupabase(current, authProfile?.id ?? null, requestId);
        if (result.ok) {
          // Keep the on-screen stock in step with the database deduction.
          setProducts((prev) =>
            prev.map((p) => {
              const sold = items.filter((i) => i.productId === p.id).reduce((n, i) => n + i.quantity, 0);
              if (!sold) return p;
              if (p.variants.length > 0) {
                return {
                  ...p,
                  variants: p.variants.map((v) => {
                    const vSold = items
                      .filter((i) => i.productId === p.id && i.variantId === v.id)
                      .reduce((n, i) => n + i.quantity, 0);
                    return vSold ? { ...v, stock: Math.max(0, v.stock - vSold) } : v;
                  }),
                };
              }
              return { ...p, stock: Math.max(0, p.stock - sold) };
            })
          );
          return;
        }
        failure = result;
        if (!result.duplicate) break;
        const previous = current;
        current = { ...current, orderNumber: generateOrderNumber() };
        setOrders((prev) => prev.map((o) => (o.id === previous.id ? current : o)));
      }
      if (!isSupabaseConfigured) return;
      // Never leave the customer believing an unsaved order went through.
      setOrders((prev) => prev.filter((o) => o.id !== newOrder.id));
      setCartsByStore((prev) => ({ ...prev, [payload.storeId]: items }));
      setBuyerScreen('checkout');
      showToast(orderFailureMessage(failure), 'danger');
    })();
    setCartsByStore((prev) => {
      const { [payload.storeId]: _, ...rest } = prev;
      return rest;
    });
    setActiveOrderId(newOrder.id);
    setBuyerScreen('order-tracking');
    showToast(`تم تأكيد طلبك بنجاح (${newOrder.orderNumber})`, 'success');
    return newOrder;
  };


  // Customer cancel: saved on the server first (it checks order number + phone and that the
  // order is still new); the screen only shows "cancelled" once the server accepted it.
  const cancelOrderAsBuyer = async (orderId: string): Promise<boolean> => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return false;
    const stamp = nowStamp();
    const res = await cancelOrderByBuyerInSupabase(target.orderNumber, target.customerPhone || '', stamp);
    if (!res.ok) {
      showToast(
        res.error === 'not_new'
          ? 'لا يمكن إلغاء الطلب لأن المتجر بدأ التعامل معه. تواصل مع المتجر.'
          : 'تعذر إلغاء الطلب. حاول مرة أخرى أو تواصل مع المتجر.',
        'danger'
      );
      return false;
    }
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? appendOrderTimeline(o, 'cancelled', 'المشتري', 'تم إلغاء الطلب من المشتري قبل التجهيز', stamp) : o
      )
    );
    showToast('تم إلغاء الطلب', 'success');
    return true;
  };


  const submitStoreRating = async (
    orderId: string,
    rating: number,
    comment: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return { ok: false, error: 'order_not_found' };
    const res = await submitStoreRatingToSupabase(orderId, rating, comment, order.customerPhone);
    if (res.ok || res.error === 'already_rated') {
      const next = Array.from(new Set([...ratedOrderIds, orderId]));
      setRatedOrderIds(next);
      try {
        window.localStorage.setItem('souqna.rated.orders', JSON.stringify(next));
      } catch {
        // storage full/blocked — rating is still saved server-side
      }
    }
    if (res.ok && typeof res.rating === 'number' && typeof res.reviewCount === 'number') {
      setStores((prev) =>
        prev.map((st) =>
          st.id === order.storeId ? { ...st, rating: res.rating!, reviewCount: res.reviewCount! } : st
        )
      );
      showToast('شكراً لك، تم تسجيل تقييمك للمتجر', 'success');
    }
    return { ok: res.ok, error: res.error };
  };


  // Reviews are verified: the buyer needs a completed order containing the
  // product, and each order+product can be reviewed once (enforced by RPC).
  const addProductReview = async (
    productId: string,
    review: { author: string; rating: number; comment: string; images?: string[] }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!review.comment.trim()) return { ok: false, error: 'empty_comment' };
    const eligible = orders.filter(
      (o) => o.status === 'completed' && o.items.some((i) => i.productId === productId)
    );
    let sawAlreadyReviewed = false;
    for (const o of eligible) {
      const res = await submitProductReviewToSupabase(
        o.id,
        productId,
        review.rating,
        review.comment,
        review.author,
        o.customerPhone,
        review.images
      );
      if (res.ok) {
        setProducts((prev) =>
          prev.map((p) =>
            p.id === productId
              ? {
                  ...p,
                  rating: typeof res.rating === 'number' ? res.rating : p.rating,
                  reviewCount: typeof res.reviewCount === 'number' ? res.reviewCount : p.reviewCount,
                  reviews: [
                    {
                      id: `rev-${Date.now()}`,
                      author: review.author.trim() || o.customerName || 'مشتري من سوقنا',
                      rating: review.rating,
                      comment: review.comment.trim(),
                      date: new Date().toISOString().slice(0, 10),
                      images: review.images ?? [],
                    },
                    ...p.reviews,
                  ],
                }
              : p
          )
        );
        showToast('شكراً لك، تمت إضافة تقييمك للمنتج', 'success');
        return { ok: true };
      }
      if (res.error === 'already_reviewed') {
        sawAlreadyReviewed = true;
        continue;
      }
      return { ok: false, error: res.error };
    }
    return {
      ok: false,
      error: sawAlreadyReviewed ? 'already_reviewed' : 'no_completed_order',
    };
  };


  const reportReview = async (reviewId: string, targetName: string, reason: string): Promise<boolean> => {
    const reporter = buyerAccount.signedIn ? buyerAccount.name || 'مشتري مسجل' : 'زائر';
    const ok = await reportReviewToSupabase(reviewId, targetName, reason, reporter);
    showToast(ok ? 'وصل بلاغك للإدارة، شكراً لك' : 'تعذر إرسال البلاغ — حاول لاحقاً', ok ? 'success' : 'danger');
    return ok;
  };

  return {
    toggleFavorite,
    toggleFollowStore,
    toggleCompare,
    clearCompare,
    addSearchHistory,
    clearSearchHistory,
    stockLimitFor,
    addToCart,
    updateCartQty,
    removeCartItem,
    toggleBuyerSignIn,
    addBuyerAddress,
    removeBuyerAddress,
    resetDemoData,
    placeOrder,
    cancelOrderAsBuyer,
    submitStoreRating,
    addProductReview,
    reportReview,
  };
}
