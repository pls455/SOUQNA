import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { GAZA_REGIONS } from '../../data/seedData';
import { requestPasswordReset, signInSupabaseEmail, signUpSupabaseEmail, type GuestOrderTracking } from '../../lib/supabaseClient';
import { useMarketplace } from '../../store/MarketplaceContext';
import { CartItem, GazaRegion, Product } from '../../types/marketplace';
import { effectiveVariantPrice, filterAndSortProducts, imagesForColor, type ProductSortOption } from '../../utils/marketplace';

export function useBuyerState() {

  const {
    buyerScreen,
    setBuyerScreen,
    isOffline,
    selectedRegion,
    setSelectedRegion,
    selectedCategoryId,
    setSelectedCategoryId,
    selectedProductId,
    openProduct,
    selectedStoreId,
    openStore,
    checkoutStoreId,
    startCheckoutForStore,
    activeOrderId,
    openOrderTracking,
    favorites,
    followedStoreIds,
    toggleFollowStore,
    compareIds,
    toggleCompare,
    reportReview,
    notifications,
    markNotificationRead,
    notificationPrefs,
    setNotificationPref,
    activeAdCampaigns,
    recordAdEvent,
    clearCompare,
    toggleFavorite,
    searchHistory,
    addSearchHistory,
    clearSearchHistory,
    cartsByStore,
    cartFeedbackCount,
    addToCart,
    updateCartQty,
    removeCartItem,
    buyerAccount,
    authProfile,
    signOut,
    addBuyerAddress,
    removeBuyerAddress,
    categories,
    stores,
    products,
    orders,
    placeOrder,
    cancelOrderAsBuyer,
    addProductReview,
    showToast,
    platformSettings,
    dataLoading,
    cartNotices,
    dismissCartNotices,
    submitStoreRating,
    ratedOrderIds,
    setWorkspace,
    setMerchantScreen,
  } = useMarketplace();


  // Search & Filter states
  const [searchQuery, setSearchQuery] = useState('');

  const [sortBy, setSortBy] = useState<ProductSortOption>('newest');

  const [filterStoreId, setFilterStoreId] = useState<string>('all');

  const [minPrice, setMinPrice] = useState<string>('');

  const [filterColor, setFilterColor] = useState('');

  const [filterSize, setFilterSize] = useState('');

  const [inStockOnly, setInStockOnly] = useState(false);

  const [discountedOnly, setDiscountedOnly] = useState(false);

  const [minRating, setMinRating] = useState(0);

  const [maxPrice, setMaxPrice] = useState<string>('');

  const [searchTab, setSearchTab] = useState<'products' | 'stores'>('products');

  const [searchCategoryId, setSearchCategoryId] = useState<string>('all');

  const [showSearchFilters, setShowSearchFilters] = useState(false);

  const [showFilters, setShowFilters] = useState(false);


  // Product detail states
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  const [selectedSize, setSelectedSize] = useState<string>('');

  const [selectedColor, setSelectedColor] = useState<string>('');

  const [zoomModalOpen, setZoomModalOpen] = useState(false);

  const [justAddedDetail, setJustAddedDetail] = useState(false);


  useEffect(() => {
    if (!justAddedDetail) return;
    const t = window.setTimeout(() => setJustAddedDetail(false), 1100);
    return () => window.clearTimeout(t);
  }, [justAddedDetail]);


  // Prefill checkout with the signed-in profile once auth resolves.
  useEffect(() => {
    if (authProfile) {
      setGuestName(authProfile.full_name || '');
      if (authProfile.phone) setGuestPhone(authProfile.phone);
    }
  }, [authProfile]);


  // Storefront category filter
  const [storeCatFilter, setStoreCatFilter] = useState<string>('all');


  // Checkout states
  const [guestName, setGuestName] = useState(() => {
    if (buyerAccount.signedIn && buyerAccount.name) return buyerAccount.name;
    try {
      return JSON.parse(window.localStorage.getItem('souqna.guest.details') ?? '{}').name ?? '';
    } catch {
      return '';
    }
  });

  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'forgot'>('login');

  const [authEmail, setAuthEmail] = useState('');

  const [authPassword, setAuthPassword] = useState('');

  const [authPassword2, setAuthPassword2] = useState('');

  const [authName, setAuthName] = useState('');

  const [authPhone, setAuthPhone] = useState('');

  const [authBusy, setAuthBusy] = useState(false);

  const [authError, setAuthError] = useState('');


  const submitBuyerAuth = async () => {
    setAuthError('');
    const email = authEmail.trim();
    if (authMode === 'forgot') {
      if (!email) {
        setAuthError('أدخل بريدك الإلكتروني.');
        return;
      }
      setAuthBusy(true);
      const res = await requestPasswordReset(email);
      setAuthBusy(false);
      setAuthError(res.ok ? 'إن كان هذا البريد مسجلاً لدينا فسيصلك رابط استعادة كلمة المرور خلال دقائق. تحقق أيضاً من البريد المزعج.' : res.error || 'تعذر إرسال الرابط.');
      return;
    }
    if (!email || !authPassword) {
      setAuthError('أدخل البريد الإلكتروني وكلمة المرور.');
      return;
    }
    if (authMode === 'signup' && !authName.trim()) {
      setAuthError('أدخل الاسم الكامل.');
      return;
    }
    if (authMode === 'signup' && authPassword !== authPassword2) {
      setAuthError('كلمتا المرور غير متطابقتين.');
      return;
    }
    setAuthBusy(true);
    try {
      if (authMode === 'login') {
        const result = await signInSupabaseEmail(email, authPassword);
        if (result.error || !result.user) {
          console.error('buyer login failed:', result.error);
          setAuthError(`تعذر تسجيل الدخول: ${result.error || 'خطأ غير معروف'}`);
          return;
        }
        showToast('تم تسجيل الدخول بنجاح', 'success');
      } else {
        const result = await signUpSupabaseEmail({
          email,
          password: authPassword,
          fullName: authName.trim(),
          role: 'buyer',
          region: 'مدينة غزة',
          phone: authPhone.trim() || undefined,
        });
        if (result.error || !result.user) {
          setAuthError(result.error || 'تعذر إنشاء الحساب. جرّب بريداً آخر.');
          return;
        }
        if (result.needsConfirmation) {
          setAuthError('أرسلنا رابط التفعيل إلى بريدك. افتح الرسالة ثم سجّل دخولك.');
          return;
        }
        showToast('تم إنشاء حسابك وتسجيل دخولك', 'success');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const [guestPhone, setGuestPhone] = useState(() => {
    if (buyerAccount.signedIn && buyerAccount.phone) return buyerAccount.phone;
    try {
      return JSON.parse(window.localStorage.getItem('souqna.guest.details') ?? '{}').phone ?? '';
    } catch {
      return '';
    }
  });

  const [guestRegion, setGuestRegion] = useState<GazaRegion>(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem('souqna.guest.details') ?? '{}').region;
      if (saved && (GAZA_REGIONS as string[]).includes(saved)) return saved as GazaRegion;
    } catch {
      // ignore
    }
    return 'مدينة غزة';
  });

  const [guestAddress, setGuestAddress] = useState(() => {
    try {
      return JSON.parse(window.localStorage.getItem('souqna.guest.details') ?? '{}').address ?? '';
    } catch {
      return '';
    }
  });

  const [guestNotes, setGuestNotes] = useState('');

  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const [compareOpen, setCompareOpen] = useState(false);


  // Phase 9: promoted products/stores from active ad campaigns.
  const sponsoredByProduct = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of activeAdCampaigns) {
      if (c.productId && c.kind === 'product') map.set(c.productId, c.id);
    }
    return map;
  }, [activeAdCampaigns]);

  const sponsoredByStore = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of activeAdCampaigns) {
      if (!c.productId && c.kind === 'store') map.set(c.storeId, c.id);
    }
    return map;
  }, [activeAdCampaigns]);

  const sponsoredCampaignFor = useCallback(
    (p: { id: string; storeId: string }) => sponsoredByProduct.get(p.id) ?? sponsoredByStore.get(p.storeId) ?? null,
    [sponsoredByProduct, sponsoredByStore]
  );


  const openProductTracked = useCallback(
    (productId: string) => {
      const pr = products.find((x) => x.id === productId);
      const cid = pr ? sponsoredCampaignFor(pr) : null;
      if (cid) recordAdEvent(cid, 'click');
      openProduct(productId);
    },
    [products, sponsoredCampaignFor, recordAdEvent, openProduct]
  );


  // Record one impression per session for each promoted product shown on home.
  useEffect(() => {
    for (const pr of products) {
      const cid = sponsoredCampaignFor(pr);
      if (cid) recordAdEvent(cid, 'impression');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, sponsoredCampaignFor]);

  // Store campaigns are shown on the home page itself: count one impression per session.
  useEffect(() => {
    for (const c of activeAdCampaigns) {
      if (c.kind === 'store') recordAdEvent(c.id, 'impression'); // banners count when their slide is shown
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAdCampaigns]);

  const [couponInput, setCouponInput] = useState('');

  const [couponBusy, setCouponBusy] = useState(false);

  const [couponError, setCouponError] = useState<string | null>(null);

  const [couponApplied, setCouponApplied] = useState<{ code: string; discountAmount: number } | null>(null);


  // Remember guest delivery details on this device so returning guests
  // don't retype them for every order.
  useEffect(() => {
    try {
      window.localStorage.setItem(
        'souqna.guest.details',
        JSON.stringify({ name: guestName, phone: guestPhone, region: guestRegion, address: guestAddress })
      );
    } catch {
      // storage blocked — non-fatal
    }
  }, [guestName, guestPhone, guestRegion, guestAddress]);


  useEffect(() => {
    setCouponInput('');
    setCouponApplied(null);
    setCouponError(null);
  }, [buyerScreen, checkoutStoreId]);

  const [orderFailedBanner, setOrderFailedBanner] = useState(false);

  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<string | null>(null);


  // Order tracking lookup
  const [trackingLookup, setTrackingLookup] = useState('');

  const [trackingPhone, setTrackingPhone] = useState('');

  const [trackingGuest, setTrackingGuest] = useState<GuestOrderTracking | null>(null);

  const [trackingGuestBusy, setTrackingGuestBusy] = useState(false);

  const [trackingGuestError, setTrackingGuestError] = useState<string | null>(null);

  const [storeRatingValue, setStoreRatingValue] = useState(5);

  const [storeRatingComment, setStoreRatingComment] = useState('');

  const [storeRatingBusy, setStoreRatingBusy] = useState(false);


  // WhatsApp Preview Modal
  const [whatsappPreview, setWhatsappPreview] = useState<{
    open: boolean;
    storeName: string;
    phone: string;
    message: string;
  }>({ open: false, storeName: '', phone: '', message: '' });


  // Account tab
  const [accountTab, setAccountTab] = useState<'orders' | 'favorites' | 'followed' | 'addresses' | 'notifications'>('orders');


  // Product review draft
  const [reviewAuthor, setReviewAuthor] = useState(buyerAccount.signedIn ? buyerAccount.name : '');

  const [reviewRating, setReviewRating] = useState<number>(5);

  const [reviewComment, setReviewComment] = useState('');

  const [reviewImages, setReviewImages] = useState<string[]>([]);

  const [reviewBusy, setReviewBusy] = useState(false);

  const [reportingReviewId, setReportingReviewId] = useState<string | null>(null);


  // Saved address form
  const [newAddrRegion, setNewAddrRegion] = useState<GazaRegion>('مدينة غزة');

  const [newAddrText, setNewAddrText] = useState('');


  const storeMap = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores]);

  const availableColors = useMemo(() => {
    const set = new Set<string>();
    for (const pr of products) {
      pr.colors?.forEach((c) => set.add(c));
      pr.variants?.forEach((v) => v.color && set.add(v.color));
    }
    return Array.from(set).slice(0, 30);
  }, [products]);

  const availableSizes = useMemo(() => {
    const set = new Set<string>();
    for (const pr of products) {
      pr.sizes?.forEach((sz) => set.add(sz));
      pr.variants?.forEach((v) => v.size && set.add(v.size));
    }
    return Array.from(set).slice(0, 30);
  }, [products]);


  const approvedStores = useMemo(
    () =>
      stores.filter(
        (s) =>
          s.status === 'approved' &&
          (selectedRegion === 'الكل' || s.region === selectedRegion)
      ),
    [stores, selectedRegion]
  );


  const totalCartItems = useMemo(
    () => Object.values(cartsByStore).reduce((sum, items) => sum + items.reduce((a, i) => a + i.quantity, 0), 0),
    [cartsByStore]
  );


  const visibleProducts = useMemo(
    () =>
      filterAndSortProducts(products, stores, {
        region: selectedRegion,
      }),
    [products, stores, selectedRegion]
  );


  const openWhatsAppSheet = (storeName: string, phone: string, message: string) => {
    setWhatsappPreview({ open: true, storeName, phone, message });
  };


  // Quick-add from a card: picks the first in-stock variant when the product has them.
  const quickAddPayload = (p: Product): CartItem => {
    if (p.variants.length > 0) {
      const v = p.variants.find((entry) => entry.stock > 0) ?? p.variants[0];
      return {
        productId: p.id,
        storeId: p.storeId,
        name: p.name,
        price: effectiveVariantPrice(p, v),
        image: imagesForColor(p, v.color)[0] || p.images[0] || '',
        quantity: 1,
        selectedSize: v.size || undefined,
        selectedColor: v.color || undefined,
        variantId: v.id,
      };
    }
    return {
      productId: p.id,
      storeId: p.storeId,
      name: p.name,
      price: p.price,
      image: p.images[0] || '',
      quantity: 1,
      selectedSize: p.sizes[0],
      selectedColor: p.colors[0],
    };
  };

  return {
    buyerScreen,
    setBuyerScreen,
    isOffline,
    selectedRegion,
    setSelectedRegion,
    selectedCategoryId,
    setSelectedCategoryId,
    selectedProductId,
    openProduct,
    selectedStoreId,
    openStore,
    checkoutStoreId,
    startCheckoutForStore,
    activeOrderId,
    openOrderTracking,
    favorites,
    followedStoreIds,
    toggleFollowStore,
    compareIds,
    toggleCompare,
    reportReview,
    notifications,
    markNotificationRead,
    notificationPrefs,
    setNotificationPref,
    activeAdCampaigns,
    recordAdEvent,
    setWorkspace,
    setMerchantScreen,
    clearCompare,
    toggleFavorite,
    searchHistory,
    addSearchHistory,
    clearSearchHistory,
    cartsByStore,
    cartFeedbackCount,
    addToCart,
    updateCartQty,
    removeCartItem,
    buyerAccount,
    authProfile,
    signOut,
    addBuyerAddress,
    removeBuyerAddress,
    categories,
    stores,
    products,
    orders,
    placeOrder,
    cancelOrderAsBuyer,
    addProductReview,
    showToast,
    platformSettings,
    dataLoading,
    cartNotices,
    dismissCartNotices,
    submitStoreRating,
    ratedOrderIds,
    searchQuery,
    setSearchQuery,
    sortBy,
    setSortBy,
    filterStoreId,
    setFilterStoreId,
    minPrice,
    setMinPrice,
    filterColor,
    setFilterColor,
    filterSize,
    setFilterSize,
    inStockOnly,
    discountedOnly,
    setDiscountedOnly,
    setInStockOnly,
    minRating,
    setMinRating,
    maxPrice,
    setMaxPrice,
    searchTab,
    setSearchTab,
    searchCategoryId,
    setSearchCategoryId,
    showSearchFilters,
    setShowSearchFilters,
    showFilters,
    setShowFilters,
    activeImageIdx,
    setActiveImageIdx,
    selectedSize,
    setSelectedSize,
    selectedColor,
    setSelectedColor,
    zoomModalOpen,
    setZoomModalOpen,
    justAddedDetail,
    setJustAddedDetail,
    storeCatFilter,
    setStoreCatFilter,
    guestName,
    setGuestName,
    authMode,
    setAuthMode,
    authEmail,
    setAuthEmail,
    authPassword,
    setAuthPassword,
    authPassword2,
    setAuthPassword2,
    authName,
    setAuthName,
    authPhone,
    setAuthPhone,
    authBusy,
    setAuthBusy,
    authError,
    setAuthError,
    submitBuyerAuth,
    guestPhone,
    setGuestPhone,
    guestRegion,
    setGuestRegion,
    guestAddress,
    setGuestAddress,
    guestNotes,
    setGuestNotes,
    checkoutError,
    setCheckoutError,
    compareOpen,
    setCompareOpen,
    sponsoredByProduct,
    sponsoredByStore,
    sponsoredCampaignFor,
    openProductTracked,
    couponInput,
    setCouponInput,
    couponBusy,
    setCouponBusy,
    couponError,
    setCouponError,
    couponApplied,
    setCouponApplied,
    orderFailedBanner,
    setOrderFailedBanner,
    confirmCancelOrderId,
    setConfirmCancelOrderId,
    trackingLookup,
    setTrackingLookup,
    trackingPhone,
    setTrackingPhone,
    trackingGuest,
    setTrackingGuest,
    trackingGuestBusy,
    setTrackingGuestBusy,
    trackingGuestError,
    setTrackingGuestError,
    storeRatingValue,
    setStoreRatingValue,
    storeRatingComment,
    setStoreRatingComment,
    storeRatingBusy,
    setStoreRatingBusy,
    whatsappPreview,
    setWhatsappPreview,
    accountTab,
    setAccountTab,
    reviewAuthor,
    setReviewAuthor,
    reviewRating,
    setReviewRating,
    reviewComment,
    setReviewComment,
    reviewImages,
    setReviewImages,
    reviewBusy,
    setReviewBusy,
    reportingReviewId,
    setReportingReviewId,
    newAddrRegion,
    setNewAddrRegion,
    newAddrText,
    setNewAddrText,
    storeMap,
    availableColors,
    availableSizes,
    approvedStores,
    totalCartItems,
    visibleProducts,
    openWhatsAppSheet,
    quickAddPayload,
  };
}

export type BuyerCtx = ReturnType<typeof useBuyerState>;
