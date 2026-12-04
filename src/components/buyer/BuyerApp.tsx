import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Flag,
  GitCompareArrows,
  Heart,
  ImagePlus,
  Home,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  Share2,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Star,
  Store as StoreIcon,
  Trash2,
  User,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { uploadMediaImage } from '../../services/cloudflareMedia';
import { GAZA_REGIONS } from '../../data/seedData';
import {
  signInSupabaseEmail,
  signUpSupabaseEmail,
  trackGuestOrder,
  type GuestOrderTracking,
} from '../../lib/supabaseClient';
import { ProblemReportForm } from '../reports/ProblemReportForm';
import { useMarketplace } from '../../store/MarketplaceContext';
import type { CartItem, GazaRegion, OrderStatus, Product } from '../../types/marketplace';
import {
  couponRejectionMessage,
  fetchMyPointsFromSupabase,
  validateCouponInSupabase,
  type MyPoints,
} from '../../services/supabaseRepository';
import { LearnMoreLink } from '../help/HelpPage';
import {
  activeSalePrice,
  buildWhatsAppOrderMessage,
  buildWhatsAppProductMessage,
  calculateStoreCartTotals,
  displayStock,
  effectiveProductPrice,
  effectiveVariantPrice,
  filterAndSortProducts,
  findVariant,
  formatRating,
  imagesForColor,
  normalizeArabic,
  normalizePalestinePhone,
  ORDER_STATUS_META,
  variantColors,
  variantSizesForColor,
  type ProductSortOption,
} from '../../utils/marketplace';
import {
  Button,
  EmptyState,
  ImageWithFallback,
  ModalDialog,
  OfflineBanner,
  ProductCard,
  SearchInputBar,
  SelectInput,
  StatusBadge,
  StoreCard,
  TextInput,
  VerifiedBadge,
} from '../ui/DesignSystemKit';
import {
  EASE_OUT_EXPO,
  HeroReveal,
  PageTransition,
  ParallaxImage,
  ScrollReveal,
  TextMaskReveal,
} from '../ui/MotionPrimitives';

export function BuyerApp() {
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
    myReferralCode,
    myReferralCount,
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
    updateOrderStatus,
    addProductReview,
    showToast,
    platformSettings,
    dataLoading,
    submitStoreRating,
    ratedOrderIds,
  } = useMarketplace();

  // Search & Filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<ProductSortOption>('newest');
  const [filterStoreId, setFilterStoreId] = useState<string>('all');
  const [minPrice, setMinPrice] = useState<string>('');
  const [filterColor, setFilterColor] = useState('');
  const [filterSize, setFilterSize] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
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
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const submitBuyerAuth = async () => {
    setAuthError('');
    const email = authEmail.trim();
    if (!email || !authPassword) {
      setAuthError('أدخل البريد الإلكتروني وكلمة المرور.');
      return;
    }
    if (authMode === 'signup' && !authName.trim()) {
      setAuthError('أدخل الاسم الكامل.');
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
  const [couponInput, setCouponInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [couponApplied, setCouponApplied] = useState<{ code: string; discountAmount: number } | null>(null);
  const [myPoints, setMyPoints] = useState<MyPoints | null>(null);
  const [usePoints, setUsePoints] = useState(false);
  useEffect(() => {
    if (!authProfile?.id) {
      setMyPoints(null);
      return;
    }
    void fetchMyPointsFromSupabase().then(setMyPoints);
  }, [authProfile?.id, buyerScreen]);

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
  const [accountTab, setAccountTab] = useState<'orders' | 'points' | 'favorites' | 'followed' | 'addresses' | 'notifications'>('orders');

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

  // SCREEN 1: HOME
  const renderHome = () => {
    const recentProducts = visibleProducts.slice(0, 4);
    const mostViewed = [...visibleProducts].sort((a, b) => b.views - a.views).slice(0, 4);
    const adStoreIds = new Set(activeAdCampaigns.filter((c) => c.kind === 'store').map((c) => c.storeId));
    const featuredStores = [
      ...approvedStores.filter((s) => adStoreIds.has(s.id)),
      ...approvedStores.filter((s) => s.featured && !adStoreIds.has(s.id)),
    ];
    const topRatedStores = [...approvedStores].filter((s) => s.reviewCount > 0).sort((a, b) => b.rating - a.rating).slice(0, 3);
    const regionStoreIds = new Set(
      approvedStores
        .filter((st) => selectedRegion === 'الكل' || st.region === selectedRegion)
        .map((st) => st.id)
    );
    const bestSellersInRegion = visibleProducts
      .filter((pr) => regionStoreIds.has(pr.storeId) && (pr.soldCount ?? 0) > 0)
      .sort((a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0))
      .slice(0, 4);
    let recentlyViewed: typeof visibleProducts = [];
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('souqna_recently_viewed');
        const ids: string[] = raw ? (JSON.parse(raw) as string[]) : [];
        recentlyViewed = ids
          .map((id) => visibleProducts.find((pr) => pr.id === id))
          .filter((pr): pr is NonNullable<typeof pr> => Boolean(pr))
          .slice(0, 4);
      } catch {
        recentlyViewed = [];
      }
    }

    return (
      <div className="space-y-8 pb-20 md:pb-12">
        {/* Top Region & Quick Search */}
        <div className="px-4 pt-4 space-y-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setBuyerScreen('search')}
              className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-white border border-[#E4E7E2] flex items-center gap-2 text-xs text-[#78827D] text-right cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="truncate">ابحث عن منتج أو متجر...</span>
            </button>

            <div className="relative shrink-0">
              <select
                aria-label="اختر المنطقة"
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value as GazaRegion | 'الكل')}
                className="min-h-[44px] max-w-[116px] pr-2.5 pl-1.5 rounded-xl bg-[#E6EFEA] text-[#153D35] text-xs font-bold border border-[#153D35]/15 focus:outline-none cursor-pointer"
              >
                <option value="الكل">كل غزة</option>
                {GAZA_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                setAccountTab('favorites');
                setBuyerScreen('account');
              }}
              aria-label="المفضلة"
              className="relative md:hidden w-11 h-11 shrink-0 rounded-xl bg-white border border-[#E4E7E2] flex items-center justify-center text-[#252A28] cursor-pointer"
            >
              <Heart className="w-4 h-4" />
              {favorites.length > 0 && (
                <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D5A64A] text-[#252A28] text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {favorites.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Paid homepage banner (kind = banner) */}
        {(() => {
          const banner = activeAdCampaigns.find((c) => c.kind === 'banner');
          const bStore = banner ? approvedStores.find((st) => st.id === banner.storeId) : null;
          if (!banner || !bStore) return null;
          return (
            <div className="px-4">
              <button
                type="button"
                onClick={() => {
                  recordAdEvent(banner.id, 'click');
                  openStore(bStore.id);
                }}
                className="relative w-full h-28 md:h-36 rounded-2xl overflow-hidden border border-[#D5A64A]/40 bg-[#153D35] text-right cursor-pointer"
              >
                {bStore.coverImage && <img src={bStore.coverImage} alt="" className="absolute inset-0 w-full h-full object-cover opacity-45" loading="lazy" />}
                <span className="absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#D5A64A] text-[#252A28]">إعلان</span>
                <span className="absolute inset-0 p-4 flex flex-col justify-end text-white">
                  <span className="text-base md:text-xl font-extrabold">{bStore.name}</span>
                  <span className="text-[11px] md:text-xs text-white/85 line-clamp-1">{bStore.description}</span>
                </span>
              </button>
            </div>
          );
        })()}

        {/* Hero Reveal + Parallax Brand Showcase (zero temporary ad slots or mock images) */}
        <HeroReveal className="px-4">
          <div className="relative rounded-2xl overflow-hidden border border-[#153D35]/20 bg-[#153D35]">
            <ParallaxImage className="w-full h-52 md:h-64" intensity={16}>
              {platformSettings.heroImageUrl ? (
                <img
                  src={platformSettings.heroImageUrl}
                  alt=""
                  className="w-full h-full object-cover"
                  loading="eager"
                />
              ) : (
                <div className="w-full h-full bg-[radial-gradient(circle_at_top_left,_rgba(213,166,74,0.22),_transparent_52%),radial-gradient(circle_at_bottom_right,_rgba(47,125,88,0.45),_transparent_58%),linear-gradient(135deg,_#153D35_0%,_#0f2c26_100%)]" />
              )}
            </ParallaxImage>
            {platformSettings.heroImageUrl && (
              <div className="absolute inset-0 bg-gradient-to-t from-[#0f2c26]/90 via-[#0f2c26]/45 to-[#0f2c26]/10" />
            )}
            <div className="absolute inset-0 p-5 md:p-8 flex flex-col justify-end text-white space-y-2">
              <div className="text-[11px] font-bold text-[#D5A64A] tracking-wide">
                {platformSettings.heroBadge}
              </div>
              <h1 className="text-lg md:text-2xl font-extrabold leading-snug max-w-2xl">
                <TextMaskReveal trigger="mount" delay={0.08}>
                  {platformSettings.heroTitle}
                </TextMaskReveal>
              </h1>
              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.16, ease: EASE_OUT_EXPO }}
                className="text-xs md:text-sm text-white/85 max-w-xl"
              >
                {platformSettings.heroSubtitle}
              </motion.p>
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.22, ease: EASE_OUT_EXPO }}
                className="pt-1 flex items-center gap-2.5 flex-wrap"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategoryId('all');
                    setBuyerScreen('categories');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#D5A64A] text-[#252A28] text-xs font-bold whitespace-nowrap cursor-pointer hover:bg-[#c6983d] transition-colors"
                >
                  {platformSettings.heroPrimaryLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setBuyerScreen('search')}
                  className="px-4 py-2 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-bold whitespace-nowrap cursor-pointer hover:bg-white/25 transition-colors"
                >
                  {platformSettings.heroSecondaryLabel}
                </button>
              </motion.div>
            </div>
          </div>
        </HeroReveal>

        {/* Categories */}
        <ScrollReveal>
          <section className="space-y-2.5">
            <div className="px-4 flex items-center justify-between">
              <h2 className="text-sm md:text-base font-bold text-[#252A28]">
                <TextMaskReveal>التصنيفات</TextMaskReveal>
              </h2>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategoryId('all');
                  setBuyerScreen('categories');
                }}
                className="text-xs font-bold text-[#153D35] cursor-pointer"
              >
                عرض الكل
              </button>
            </div>
            <div className="flex gap-2.5 overflow-x-auto px-4 pb-1 thin-scroll">
              {categories
                .filter((c) => c.active)
                .map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategoryId(cat.id);
                      setBuyerScreen('categories');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-white border border-[#E4E7E2] text-xs font-bold text-[#252A28] hover:border-[#153D35] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    {cat.name}
                  </button>
                ))}
            </div>
          </section>
        </ScrollReveal>

        {/* Loading skeletons */}
        {dataLoading && (
          <div className="px-4 space-y-6" aria-busy="true" aria-label="جارِ تحميل المحتوى">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-28 rounded-2xl bg-white border border-[#E4E7E2] animate-pulse" />
              ))}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="space-y-2">
                  <div className="aspect-square rounded-2xl bg-white border border-[#E4E7E2] animate-pulse" />
                  <div className="h-3 w-3/4 rounded bg-[#E4E7E2] animate-pulse" />
                  <div className="h-3 w-1/2 rounded bg-[#E4E7E2] animate-pulse" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Clean zero state when the marketplace has nothing yet */}
        {!dataLoading && approvedStores.length === 0 && visibleProducts.length === 0 && (
          <div className="px-4">
            <EmptyState
              title="السوق قيد الانطلاق"
              description="لم تنضم متاجر بعد. كن من أوائل التجار وافتح متجرك مجاناً خلال دقائق."
              actionLabel="افتح متجرك الآن"
              onAction={() => {
                window.location.href = '/merchant';
              }}
            />
          </div>
        )}

        {/* Featured Stores */}
        {!dataLoading && featuredStores.length > 0 && (
        <ScrollReveal delay={0.04}>
          <section className="px-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm md:text-base font-bold text-[#252A28]">
                <TextMaskReveal>متاجر مميزة</TextMaskReveal>
              </h2>
              <span className="text-xs text-[#78827D] tabular-nums">{featuredStores.length} متاجر</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {featuredStores.map((store) => (
                <StoreCard key={store.id} store={store} onOpenStore={() => openStore(store.id)} />
              ))}
            </div>
          </section>
        </ScrollReveal>
        )}

        {/* Recent Products */}
        {!dataLoading && recentProducts.length > 0 && (
        <ScrollReveal delay={0.04}>
          <section className="px-4 space-y-2.5">
            <h2 className="text-sm md:text-base font-bold text-[#252A28]">
              <TextMaskReveal>أحدث المنتجات</TextMaskReveal>
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {recentProducts.map((p) => {
                const st = storeMap.get(p.storeId);
                return (
                  <ProductCard
                    key={p.id}
                    product={p}
                    sponsored={Boolean(sponsoredCampaignFor(p))}
                    store={st}
                    isFavorite={favorites.includes(p.id)}
                    onToggleFavorite={() => toggleFavorite(p.id)}
                    onOpenProduct={() => openProductTracked(p.id)}
                    onOpenStore={() => st && openStore(st.id)}
                    onQuickAdd={() => addToCart(quickAddPayload(p))}
                  />
                );
              })}
            </div>
          </section>
        </ScrollReveal>
        )}

        {/* Most Viewed */}
        {!dataLoading && mostViewed.length > 0 && (
        <ScrollReveal delay={0.04}>
          <section className="px-4 space-y-2.5">
            <h2 className="text-sm md:text-base font-bold text-[#252A28]">
              <TextMaskReveal>المنتجات الأكثر مشاهدة</TextMaskReveal>
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {mostViewed.map((p) => {
                const st = storeMap.get(p.storeId);
                return (
                  <ProductCard
                    key={`mv-${p.id}`}
                    sponsored={Boolean(sponsoredCampaignFor(p))}
                    product={p}
                    store={st}
                    isFavorite={favorites.includes(p.id)}
                    onToggleFavorite={() => toggleFavorite(p.id)}
                    onOpenProduct={() => openProductTracked(p.id)}
                    onOpenStore={() => st && openStore(st.id)}
                  />
                );
              })}
            </div>
          </section>
        </ScrollReveal>
        )}

        {/* Best sellers in selected region (real sold_count data) */}
        {!dataLoading && bestSellersInRegion.length > 0 && (
        <ScrollReveal delay={0.04}>
          <section className="px-4 space-y-2.5">
            <h2 className="text-sm md:text-base font-bold text-[#252A28]">
              <TextMaskReveal>
                {selectedRegion === 'الكل' ? 'الأكثر مبيعاً' : `الأكثر مبيعاً في ${selectedRegion}`}
              </TextMaskReveal>
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {bestSellersInRegion.map((p) => {
                const st = storeMap.get(p.storeId);
                return (
                  <ProductCard
                    key={`bs-${p.id}`}
                    sponsored={Boolean(sponsoredCampaignFor(p))}
                    product={p}
                    store={st}
                    isFavorite={favorites.includes(p.id)}
                    onToggleFavorite={() => toggleFavorite(p.id)}
                    onOpenProduct={() => openProductTracked(p.id)}
                    onOpenStore={() => st && openStore(st.id)}
                  />
                );
              })}
            </div>
          </section>
        </ScrollReveal>
        )}

        {/* Recently viewed (local history) */}
        {!dataLoading && recentlyViewed.length > 0 && (
        <ScrollReveal delay={0.04}>
          <section className="px-4 space-y-2.5">
            <h2 className="text-sm md:text-base font-bold text-[#252A28]">
              <TextMaskReveal>شاهدت مؤخراً</TextMaskReveal>
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {recentlyViewed.map((p) => {
                const st = storeMap.get(p.storeId);
                return (
                  <ProductCard
                    key={`rv-${p.id}`}
                    sponsored={Boolean(sponsoredCampaignFor(p))}
                    product={p}
                    store={st}
                    isFavorite={favorites.includes(p.id)}
                    onToggleFavorite={() => toggleFavorite(p.id)}
                    onOpenProduct={() => openProductTracked(p.id)}
                    onOpenStore={() => st && openStore(st.id)}
                  />
                );
              })}
            </div>
          </section>
        </ScrollReveal>
        )}

        {/* Top Rated Stores */}
        {!dataLoading && topRatedStores.length > 0 && (
        <ScrollReveal delay={0.04}>
          <section className="px-4 space-y-2.5">
            <h2 className="text-sm md:text-base font-bold text-[#252A28]">
              <TextMaskReveal>المتاجر الأعلى تقييماً</TextMaskReveal>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {topRatedStores.map((store) => (
                <StoreCard key={`top-${store.id}`} store={store} onOpenStore={() => openStore(store.id)} />
              ))}
            </div>
          </section>
        </ScrollReveal>
        )}
      </div>
    );
  };

  // SCREEN 2: CATEGORIES & CATEGORY PRODUCTS
  const renderCategories = () => {
    const activeCat = categories.find((c) => c.id === selectedCategoryId);
    const filtered = filterAndSortProducts(products, stores, {
      categoryId: selectedCategoryId,
      region: selectedRegion,
      storeId: filterStoreId === 'all' ? undefined : filterStoreId,
      minPrice: minPrice ? Number(minPrice) : undefined,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      sortBy,
      colors: filterColor ? [filterColor] : undefined,
      sizes: filterSize ? [filterSize] : undefined,
      inStockOnly,
      minRating: minRating > 0 ? minRating : undefined,
    });

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {selectedCategoryId !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                aria-label="العودة للتصنيفات"
                className="w-9 h-9 rounded-xl bg-white border border-[#E4E7E2] flex items-center justify-center cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            <h1 className="text-base font-extrabold text-[#252A28]">
              {activeCat ? activeCat.name : 'التصنيفات والمنتجات'}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className="min-h-[38px] px-3 rounded-xl bg-white border border-[#E4E7E2] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            تصفية وترتيب
          </button>
        </div>

        {/* Category Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
          {categories
            .filter((c) => c.active)
            .map((cat) => {
              const isSelected = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(isSelected ? 'all' : cat.id)}
                  className={`p-3.5 rounded-2xl border text-right transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#153D35] text-white border-[#153D35]'
                      : 'bg-white text-[#252A28] border-[#E4E7E2]'
                  }`}
                >
                  <div className="text-xs font-bold">{cat.name}</div>
                  <div
                    className={`text-[11px] mt-1 tabular-nums ${
                      isSelected ? 'text-white/80' : 'text-[#78827D]'
                    }`}
                  >
                    {products.filter((p) => p.categoryId === cat.id && !p.archived && !p.pausedByPlan).length} منتجات
                  </div>
                </button>
              );
            })}
        </div>

        {/* Filters Panel */}
        {showFilters && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <SelectInput
                label="المنطقة"
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value as GazaRegion | 'الكل')}
              >
                <option value="الكل">كل المناطق</option>
                {GAZA_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </SelectInput>
              <SelectInput
                label="المتجر"
                value={filterStoreId}
                onChange={(e) => setFilterStoreId(e.target.value)}
              >
                <option value="all">كل المتاجر</option>
                {approvedStores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </SelectInput>
              <TextInput
                label="السعر من (₪)"
                type="number"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="0"
              />
              <TextInput
                label="السعر إلى (₪)"
                type="number"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="500"
              />
              <SelectInput
                label="اللون"
                value={filterColor}
                onChange={(e) => setFilterColor(e.target.value)}
              >
                <option value="">كل الألوان</option>
                {availableColors.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectInput>
              <SelectInput
                label="المقاس"
                value={filterSize}
                onChange={(e) => setFilterSize(e.target.value)}
              >
                <option value="">كل المقاسات</option>
                {availableSizes.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </SelectInput>
              <SelectInput
                label="التقييم"
                value={String(minRating)}
                onChange={(e) => setMinRating(Number(e.target.value))}
              >
                <option value="0">أي تقييم</option>
                <option value="4">4 نجوم فأكثر</option>
                <option value="3">3 نجوم فأكثر</option>
              </SelectInput>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#252A28] bg-white border border-[#E4E7E2] rounded-xl px-3 h-[52px] cursor-pointer self-end">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                />
                المتوفر فقط
              </label>
            </div>
            <SelectInput
              label="ترتيب حسب"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ProductSortOption)}
            >
              <option value="newest">الأحدث</option>
              <option value="price_asc">السعر: من الأقل للأعلى</option>
              <option value="price_desc">السعر: من الأعلى للأقل</option>
              <option value="rating">الأعلى تقييماً</option>
              <option value="best_selling">الأكثر مبيعاً</option>
              <option value="views">الأكثر مشاهدة</option>
            </SelectInput>
          </div>
        )}

        {/* Products List */}
        {filtered.length === 0 ? (
          <EmptyState
            title="لا توجد منتجات مطابقة"
            description="جرّب توسيع نطاق السعر أو اختيار منطقة أخرى."
            actionLabel="إعادة الضبط"
            onAction={() => {
              setSelectedCategoryId('all');
              setFilterStoreId('all');
              setMinPrice('');
              setMaxPrice('');
              setFilterColor('');
              setFilterSize('');
              setInStockOnly(false);
              setMinRating(0);
            }}
          />
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {filtered.map((p) => {
              const st = storeMap.get(p.storeId);
              return (
                <ProductCard
                  key={p.id}
                  product={p}
                  sponsored={Boolean(sponsoredCampaignFor(p))}
                  store={st}
                  isFavorite={favorites.includes(p.id)}
                  onToggleFavorite={() => toggleFavorite(p.id)}
                  onOpenProduct={() => openProductTracked(p.id)}
                  onOpenStore={() => st && openStore(st.id)}
                  onQuickAdd={() =>
                    addToCart(quickAddPayload(p))
                  }
                />
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // SCREEN 3: SEARCH
  const renderSearch = () => {
    const q = normalizeArabic(searchQuery.trim());
    const suggestions = q
      ? products
          .filter((p) => !p.archived && !p.pausedByPlan && normalizeArabic(p.name).includes(q))
          .slice(0, 4)
      : [];

    const matchedProducts = filterAndSortProducts(products, stores, {
      query: searchQuery,
      categoryId: searchCategoryId,
      region: selectedRegion,
      minPrice: minPrice ? Number(minPrice) : undefined,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      sortBy,
      colors: filterColor ? [filterColor] : undefined,
      sizes: filterSize ? [filterSize] : undefined,
      inStockOnly,
      minRating: minRating > 0 ? minRating : undefined,
    });

    const matchedStores = approvedStores.filter(
      (s) =>
        !q ||
        normalizeArabic(s.name).includes(q) ||
        s.username.toLowerCase().includes(q) ||
        normalizeArabic(s.description).includes(q)
    );

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="flex items-center gap-2">
          <SearchInputBar
            value={searchQuery}
            onChange={setSearchQuery}
            onSubmit={() => addSearchHistory(searchQuery)}
            placeholder="ابحث عن منتج أو اسم متجر..."
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-bold text-[#78827D] px-2 cursor-pointer"
            >
              مسح
            </button>
          )}
        </div>

        {/* Live Suggestions */}
        {q.length >= 1 && suggestions.length > 0 && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl divide-y divide-[#E4E7E2]">
            <div className="px-3.5 py-2 text-[11px] font-bold text-[#78827D]">اقتراحات فورية</div>
            {suggestions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  addSearchHistory(s.name);
                  openProduct(s.id);
                }}
                className="w-full px-3.5 py-2.5 text-right text-xs font-medium text-[#252A28] hover:bg-[#F6F4EE] flex items-center justify-between cursor-pointer"
              >
                <span>{s.name}</span>
                <span className="text-[#153D35] font-bold tabular-nums">{s.price} ₪</span>
              </button>
            ))}
          </div>
        )}

        {/* Search History */}
        {!q && searchHistory.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#78827D]">عمليات البحث السابقة</span>
              <button
                type="button"
                onClick={clearSearchHistory}
                className="text-[11px] font-semibold text-[#B54747] cursor-pointer"
              >
                مسح السجل
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {searchHistory.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setSearchQuery(term)}
                  className="px-3 py-1.5 rounded-xl bg-white border border-[#E4E7E2] text-xs font-semibold text-[#252A28] cursor-pointer"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tabs & Region Filter */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#E4E7E2]/60">
            <button
              type="button"
              onClick={() => setSearchTab('products')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                searchTab === 'products' ? 'bg-white text-[#153D35]' : 'text-[#78827D]'
              }`}
            >
              المنتجات ({matchedProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setSearchTab('stores')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                searchTab === 'stores' ? 'bg-white text-[#153D35]' : 'text-[#78827D]'
              }`}
            >
              المتاجر ({matchedStores.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowSearchFilters((v) => !v)}
            className="min-h-[38px] px-3 rounded-xl bg-white border border-[#E4E7E2] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            تصفية وترتيب
          </button>
        </div>

        {/* Search Filters Panel */}
        {showSearchFilters && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <SelectInput
                label="التصنيف"
                value={searchCategoryId}
                onChange={(e) => setSearchCategoryId(e.target.value)}
              >
                <option value="all">كل التصنيفات</option>
                {categories
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </SelectInput>
              <SelectInput
                label="المنطقة"
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value as GazaRegion | 'الكل')}
              >
                <option value="الكل">كل المناطق</option>
                {GAZA_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </SelectInput>
              <TextInput
                label="السعر من (₪)"
                type="number"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="0"
              />
              <TextInput
                label="السعر إلى (₪)"
                type="number"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="500"
              />
              <SelectInput
                label="اللون"
                value={filterColor}
                onChange={(e) => setFilterColor(e.target.value)}
              >
                <option value="">كل الألوان</option>
                {availableColors.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectInput>
              <SelectInput
                label="المقاس"
                value={filterSize}
                onChange={(e) => setFilterSize(e.target.value)}
              >
                <option value="">كل المقاسات</option>
                {availableSizes.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </SelectInput>
              <SelectInput
                label="التقييم"
                value={String(minRating)}
                onChange={(e) => setMinRating(Number(e.target.value))}
              >
                <option value="0">أي تقييم</option>
                <option value="4">4 نجوم فأكثر</option>
                <option value="3">3 نجوم فأكثر</option>
              </SelectInput>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#252A28] bg-white border border-[#E4E7E2] rounded-xl px-3 h-[52px] cursor-pointer self-end">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                />
                المتوفر فقط
              </label>
            </div>
            <SelectInput
              label="ترتيب حسب"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ProductSortOption)}
            >
              <option value="newest">الأحدث</option>
              <option value="price_asc">السعر: من الأقل للأعلى</option>
              <option value="price_desc">السعر: من الأعلى للأقل</option>
              <option value="rating">الأعلى تقييماً</option>
              <option value="best_selling">الأكثر مبيعاً</option>
              <option value="views">الأكثر مشاهدة</option>
            </SelectInput>
            <button
              type="button"
              onClick={() => {
                setSearchCategoryId('all');
                setMinPrice('');
                setMaxPrice('');
                setSortBy('newest');
                setSelectedRegion('الكل');
                setFilterColor('');
                setFilterSize('');
                setInStockOnly(false);
                setMinRating(0);
              }}
              className="w-full min-h-[38px] rounded-xl border border-[#E4E7E2] text-xs font-bold text-[#78827D] cursor-pointer"
            >
              إعادة ضبط التصفية
            </button>
          </div>
        )}

        {/* Results */}
        {searchTab === 'products' ? (
          matchedProducts.length === 0 ? (
            <EmptyState
              title="لم نعثر على منتجات مطابقة"
              description="تأكد من كتابة الكلمة بشكل صحيح أو وسّع التصفية."
              actionLabel="مسح البحث والتصفية"
              onAction={() => {
                setSearchQuery('');
                setSearchCategoryId('all');
                setMinPrice('');
                setMaxPrice('');
              }}
            />
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {matchedProducts.map((p) => {
                const st = storeMap.get(p.storeId);
                return (
                  <ProductCard
                    key={p.id}
                    product={p}
                    sponsored={Boolean(sponsoredCampaignFor(p))}
                    store={st}
                    isFavorite={favorites.includes(p.id)}
                    onToggleFavorite={() => toggleFavorite(p.id)}
                    onOpenProduct={() => openProductTracked(p.id)}
                    onOpenStore={() => st && openStore(st.id)}
                  />
                );
              })}
            </div>
          )
        ) : matchedStores.length === 0 ? (
          <EmptyState
            title="لا توجد متاجر مطابقة"
            description="جرّب البحث باسم مختلف أو اختر كل المناطق."
            actionLabel="عرض كل المتاجر"
            onAction={() => {
              setSearchQuery('');
              setSelectedRegion('الكل');
            }}
          />
        ) : (
          <div className="space-y-2.5">
            {matchedStores.map((st) => (
              <StoreCard key={st.id} store={st} onOpenStore={() => openStore(st.id)} />
            ))}
          </div>
        )}
      </div>
    );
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

  // SCREEN 4: PRODUCT DETAILS
  const renderProductDetail = () => {
    const product = products.find((p) => p.id === selectedProductId) || products[0];
    if (!product) return null;
    const store = storeMap.get(product.storeId);
    const hasVariants = product.variants.length > 0;
    const colorOptions = hasVariants ? variantColors(product) : product.colors;
    const chosenColor = selectedColor || colorOptions[0] || '';
    const sizeOptions = hasVariants ? variantSizesForColor(product, chosenColor) : product.sizes;
    const chosenSize =
      selectedSize && sizeOptions.includes(selectedSize) ? selectedSize : sizeOptions[0] || '';
    const chosenVariant = hasVariants ? findVariant(product, chosenColor, chosenSize) : undefined;
    const galleryImages = imagesForColor(product, chosenColor);
    const salePrice = activeSalePrice(product);
    const shownPrice = chosenVariant ? effectiveVariantPrice(product, chosenVariant) : effectiveProductPrice(product);
    const shownStock = hasVariants
      ? displayStock(product, chosenColor, chosenSize)
      : product.stock;
    const canBuy = product.available && shownStock > 0 && (!hasVariants || Boolean(chosenVariant));
    const similar = products.filter(
      (p) => p.id !== product.id && p.categoryId === product.categoryId && !p.archived && !p.pausedByPlan
    );
    // Reviews are limited to buyers with a completed order containing this product.
    const reviewEligibleOrder = orders.find(
      (o) => o.status === 'completed' && o.items.some((i) => i.productId === product.id)
    );

    const handleAdd = (goCheckout = false) => {
      if (!canBuy) return;
      addToCart({
        productId: product.id,
        storeId: product.storeId,
        name: product.name,
        price: shownPrice,
        image: galleryImages[0] || product.images[0] || '',
        quantity: 1,
        selectedSize: chosenSize || undefined,
        selectedColor: chosenColor || undefined,
        variantId: chosenVariant?.id,
      });
      if (goCheckout) {
        startCheckoutForStore(product.storeId);
      } else {
        setJustAddedDetail(true);
      }
    };

    return (
      <div className="pb-28 space-y-4">
        {/* Top bar */}
        <div className="px-4 pt-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setBuyerScreen('home')}
            className="min-h-[40px] px-3 rounded-xl bg-white border border-[#E4E7E2] inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            العودة
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}/?product=${product.id}`;
                const shareData = { title: product.name, text: `${product.name} — ${store?.name ?? 'سوقنا'}`, url };
                if (navigator.share) {
                  navigator.share(shareData).catch(() => {});
                } else {
                  navigator.clipboard
                    ?.writeText(url)
                    .then(() => showToast('تم نسخ رابط المنتج', 'success'))
                    .catch(() => showToast(url, 'info'));
                }
              }}
              aria-label="مشاركة المنتج"
              className="w-10 h-10 rounded-xl bg-white border border-[#E4E7E2] flex items-center justify-center cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[#252A28]" />
            </button>
          <button
            type="button"
            onClick={() => toggleFavorite(product.id)}
            aria-label="إضافة للمفضلة"
            className="w-10 h-10 rounded-xl bg-white border border-[#E4E7E2] flex items-center justify-center cursor-pointer"
          >
            <Heart
              className={`w-4 h-4 ${
                favorites.includes(product.id) ? 'fill-[#B54747] text-[#B54747]' : 'text-[#252A28]'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => toggleCompare(product.id)}
            aria-label="إضافة للمقارنة"
            className="w-10 h-10 rounded-xl bg-white border border-[#E4E7E2] flex items-center justify-center cursor-pointer"
          >
            <GitCompareArrows
              className={`w-4 h-4 ${compareIds.includes(product.id) ? 'text-[#2F7D58]' : 'text-[#252A28]'}`}
            />
          </button>
          </div>
        </div>

        {/* Gallery with Hover Zoom & Interactive Lightbox */}
        <div className="px-4 space-y-2">
          <div className="group relative aspect-[4/3] rounded-2xl overflow-hidden border border-[#E4E7E2] bg-white">
            <button
              type="button"
              onClick={() => setZoomModalOpen(true)}
              aria-label={`تكبير صورة ${product.name}`}
              className="w-full h-full block cursor-zoom-in overflow-hidden"
            >
              <ImageWithFallback
                src={galleryImages[activeImageIdx] || galleryImages[0]}
                alt={product.name}
                className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.07]"
                fallbackTitle={product.name}
              />
            </button>
            <button
              type="button"
              onClick={() => setZoomModalOpen(true)}
              aria-label="معاينة مكبرة للصورة"
              className="absolute bottom-2.5 left-2.5 h-8 px-2.5 rounded-xl bg-white/95 border border-[#E4E7E2] text-[11px] font-bold text-[#153D35] inline-flex items-center gap-1 cursor-pointer shadow-xs"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              تكبير
            </button>
          </div>
          {galleryImages.length > 1 && (
            <div className="flex gap-2">
              {galleryImages.map((img, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setActiveImageIdx(i)}
                  className={`w-16 h-12 rounded-xl overflow-hidden border-2 cursor-pointer transition-transform hover:scale-105 ${
                    activeImageIdx === i ? 'border-[#153D35]' : 'border-[#E4E7E2]'
                  }`}
                >
                  <ImageWithFallback src={img} alt={`${product.name} ${i + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Core Product Details */}
        <div className="px-4 space-y-4">
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <StatusBadge
                tone={canBuy ? 'success' : 'danger'}
                label={canBuy ? `متوفر (${shownStock} قطعة)` : 'غير متوفر حالياً'}
              />
            </div>

            <h1 className="text-lg font-extrabold text-[#252A28] leading-snug">
              <TextMaskReveal trigger="mount">{product.name}</TextMaskReveal>
            </h1>

            <div className="flex items-center gap-2.5 tabular-nums flex-wrap">
              <span className="text-2xl font-extrabold text-[#153D35]">{shownPrice} ₪</span>
              {salePrice != null && !chosenVariant && (
                <span className="text-sm text-[#78827D] line-through">{product.price} ₪</span>
              )}
              {product.compareAtPrice && (
                <span className="text-sm text-[#78827D] line-through">{product.compareAtPrice} ₪</span>
              )}
              {salePrice != null && !chosenVariant && (
                <span className="text-[11px] font-bold text-white bg-[#B54747] rounded-full px-2 py-0.5">عرض خاص</span>
              )}
            </div>

            {store && (
              <div className="pt-2 border-t border-[#E4E7E2] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openStore(store.id)}
                  className="flex items-center gap-2 text-right cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#153D35] text-white font-bold flex items-center justify-center">
                    {store.logoText}
                  </span>
                  <div>
                    <div className="text-xs font-bold text-[#252A28]">{store.name}</div>
                    <div className="text-[11px] text-[#78827D]">{store.region}</div>
                  </div>
                </button>
                <VerifiedBadge verified={store.verified} />
              </div>
            )}
          </div>

          {/* Options */}
          {(sizeOptions.length > 0 || colorOptions.length > 0) && (
            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
              {colorOptions.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-bold text-[#252A28]">اللون / النوع</span>
                  <div className="flex flex-wrap gap-2">
                    {colorOptions.map((cl) => (
                      <button
                        key={cl}
                        type="button"
                        onClick={() => {
                          setSelectedColor(cl);
                          setSelectedSize('');
                          setActiveImageIdx(0);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                          chosenColor === cl
                            ? 'bg-[#153D35] text-white border-[#153D35]'
                            : 'bg-[#F6F4EE] text-[#252A28] border-[#E4E7E2]'
                        }`}
                      >
                        {cl}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {sizeOptions.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-bold text-[#252A28]">الحجم / المقاس</span>
                  <div className="flex flex-wrap gap-2">
                    {sizeOptions.map((sz) => {
                      const combo = hasVariants ? findVariant(product, chosenColor, sz) : undefined;
                      const soldOut = hasVariants && (!combo || combo.stock <= 0);
                      return (
                        <button
                          key={sz}
                          type="button"
                          disabled={soldOut}
                          onClick={() => setSelectedSize(sz)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                            chosenSize === sz
                              ? 'bg-[#153D35] text-white border-[#153D35]'
                              : soldOut
                                ? 'bg-[#F6F4EE] text-[#B7BDB9] border-[#E4E7E2] line-through cursor-not-allowed'
                                : 'bg-[#F6F4EE] text-[#252A28] border-[#E4E7E2]'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {hasVariants && chosenVariant && chosenVariant.stock > 0 && chosenVariant.stock <= 3 && (
                <p className="text-[11px] font-bold text-[#B54747]">باقي {chosenVariant.stock} فقط من هذا الخيار</p>
              )}
            </div>
          )}

          {/* Description */}
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-1.5">
            <h2 className="text-xs font-bold text-[#252A28]">وصف المنتج</h2>
            <p className="text-xs text-[#78827D] leading-relaxed">{product.description}</p>
          </div>

          {/* WhatsApp Direct Contact */}
          {store && (
            <Button
              variant="outline"
              className="w-full"
              onClick={() =>
                openWhatsAppSheet(
                  store.name,
                  store.whatsapp,
                  buildWhatsAppProductMessage({
                    storeName: store.name,
                    productName: product.name,
                    price: product.price,
                    selectedSize: chosenSize,
                    selectedColor: chosenColor,
                  })
                )
              }
            >
              <MessageCircle className="w-4 h-4 text-[#2F7D58]" />
              التواصل مع المتجر عبر واتساب
            </Button>
          )}

          {/* Reviews */}
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-[#252A28]">التقييمات</h2>
              <span className="text-xs font-bold text-[#153D35] tabular-nums">
                {product.reviewCount > 0
                  ? `★ ${formatRating(product.rating, product.reviewCount)} (${product.reviewCount})`
                  : 'لا توجد تقييمات بعد'}
              </span>
            </div>
            {product.reviews.length === 0 ? (
              <p className="text-xs text-[#78827D]">لا توجد تعليقات مكتوبة بعد.</p>
            ) : (
              <div className="space-y-2.5 divide-y divide-[#E4E7E2]">
                {product.reviews.map((rev) => (
                  <div key={rev.id} className="pt-2 first:pt-0 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#252A28]">{rev.author}</span>
                      <span className="text-[#D5A64A] tabular-nums">★ {rev.rating}</span>
                    </div>
                    <p className="text-xs text-[#78827D]">{rev.comment}</p>
                    {(rev.images ?? []).length > 0 && (
                      <div className="flex gap-1.5 flex-wrap">
                        {(rev.images ?? []).map((img) => (
                          <img
                            key={img}
                            src={img}
                            alt="صورة من المراجعة"
                            className="w-14 h-14 rounded-lg object-cover border border-[#E4E7E2]"
                            loading="lazy"
                          />
                        ))}
                      </div>
                    )}
                    {rev.merchantReply && (
                      <div className="rounded-xl bg-[#E6EFEA] border border-[#153D35]/15 p-2 space-y-0.5">
                        <span className="block text-[10px] font-bold text-[#153D35]">رد المتجر</span>
                        <p className="text-xs text-[#252A28]">{rev.merchantReply}</p>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={reportingReviewId === rev.id}
                      onClick={() => {
                        setReportingReviewId(rev.id);
                        void reportReview(rev.id, `مراجعة على ${product.name}`, 'مراجعة مسيئة أو مخالفة')
                          .finally(() => setReportingReviewId(null));
                      }}
                      className="text-[10px] text-[#B54747] hover:underline cursor-pointer"
                    >
                      إبلاغ عن المراجعة
                    </button>
                  </div>
                ))}
              </div>
            )}

            {reviewEligibleOrder ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!reviewComment.trim() || reviewBusy) return;
                setReviewBusy(true);
                void addProductReview(product.id, {
                  author: reviewAuthor.trim(),
                  rating: reviewRating,
                  comment: reviewComment.trim(),
                  images: reviewImages,
                })
                  .then((res) => {
                    if (res.ok) {
                      setReviewComment('');
                      setReviewRating(5);
                      setReviewImages([]);
                    } else if (res.error === 'already_reviewed') {
                      showToast('لقد قيّمت هذا المنتج من قبل', 'info');
                    } else {
                      showToast('تعذر إرسال التقييم — حاول لاحقاً', 'danger');
                    }
                  })
                  .finally(() => setReviewBusy(false));
              }}
              className="pt-3 border-t border-[#E4E7E2] space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#153D35]">أضف تقييمك للمنتج</span>
                <div className="flex items-center gap-1" role="radiogroup" aria-label="اختر التقييم">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center border cursor-pointer tabular-nums ${
                        star <= reviewRating
                          ? 'bg-[#FAF1DC] text-[#9A6E1B] border-[#D5A64A]'
                          : 'bg-[#F6F4EE] text-[#78827D] border-[#E4E7E2]'
                      }`}
                      aria-label={`تقييم ${star} من 5`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>
              <TextInput
                label="الاسم"
                value={reviewAuthor}
                onChange={(e) => setReviewAuthor(e.target.value)}
                placeholder="اسمك أو اتركه فارغاً كمشتري ضيف"
              />
              <TextInput
                label="تعليقك على المنتج"
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="شارك تجربتك حول الجودة والتغليف..."
                required
              />
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-[#252A28]">صور مع التقييم (اختياري، حتى 3)</span>
                <div className="flex items-center gap-2 flex-wrap">
                  {reviewImages.map((img) => (
                    <div key={img} className="relative">
                      <img src={img} alt="" className="w-14 h-14 rounded-lg object-cover border border-[#E4E7E2]" />
                      <button
                        type="button"
                        aria-label="إزالة الصورة"
                        onClick={() => setReviewImages((prev) => prev.filter((u) => u !== img))}
                        className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-[#B54747] text-white text-[10px] flex items-center justify-center cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {reviewImages.length < 3 && (
                    <label className="w-14 h-14 rounded-lg border border-dashed border-[#C4CCC7] flex items-center justify-center text-[#78827D] cursor-pointer">
                      <ImagePlus className="w-4 h-4" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          void uploadMediaImage(file, 'proofs').then((res) => {
                            if (res.ok && res.url) {
                              setReviewImages((prev) => [...prev, res.url as string].slice(0, 3));
                            } else {
                              showToast(res.error || 'تعذر رفع الصورة', 'danger');
                            }
                          });
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
              <Button type="submit" variant="secondary" size="sm" className="w-full" disabled={reviewBusy}>
                {reviewBusy ? 'جارِ الإرسال...' : 'إرسال التقييم'}
              </Button>
            </form>
            ) : (
              <p className="pt-3 border-t border-[#E4E7E2] text-[11px] text-[#78827D]">
                التقييم متاح فقط للمشترين بعد اكتمال طلب يشمل هذا المنتج.
              </p>
            )}
          </div>

          {/* Similar */}
          {similar.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-sm font-bold text-[#252A28]">منتجات مشابهة</h2>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {similar.slice(0, 4).map((sp) => (
                  <ProductCard
                    key={sp.id}
                    product={sp}
                    sponsored={Boolean(sponsoredCampaignFor(sp))}
                    store={storeMap.get(sp.storeId)}
                    isFavorite={favorites.includes(sp.id)}
                    onToggleFavorite={() => toggleFavorite(sp.id)}
                    onOpenProduct={() => openProduct(sp.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Purchase Action Module (Thumb Zone) */}
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-3 flex items-center gap-2">
            <Button
              variant={justAddedDetail ? 'primary' : 'secondary'}
              className="flex-1"
              disabled={!canBuy}
              onClick={() => handleAdd(false)}
            >
              {justAddedDetail ? (
                <>
                  <Check className="w-4 h-4" />
                  تمت الإضافة للسلة
                </>
              ) : (
                'إضافة للسلة'
              )}
            </Button>
            <Button
              variant="primary"
              className="flex-1"
              disabled={!canBuy}
              onClick={() => handleAdd(true)}
            >
              اشتر الآن
            </Button>
          </div>
        </div>

        {/* Image Zoom Lightbox Modal */}
        <ModalDialog
          open={zoomModalOpen}
          title={product.name}
          onClose={() => setZoomModalOpen(false)}
        >
          <div className="aspect-[4/3] rounded-xl overflow-hidden border border-[#E4E7E2] bg-[#F6F4EE]">
            <ImageWithFallback
              src={product.images[activeImageIdx] || product.images[0]}
              alt={product.name}
              className="w-full h-full object-cover scale-105"
            />
          </div>
        </ModalDialog>
      </div>
    );
  };

  // SCREEN 5: STOREFRONT
  const renderStorefront = () => {
    // Only approved stores are public; a signed-in merchant's own pending store is not.
    const store =
      stores.find((s) => s.id === selectedStoreId && s.status === 'approved') ||
      stores.find((s) => s.status === 'approved');
    if (!store) return null;
    const storeProducts = products.filter(
      (p) =>
        p.storeId === store.id &&
        !p.archived && !p.pausedByPlan &&
        (storeCatFilter === 'all' || p.categoryId === storeCatFilter)
    );
    const storeCategories = categories.filter((c) =>
      products.some((p) => p.storeId === store.id && p.categoryId === c.id && !p.archived && !p.pausedByPlan)
    );

    return (
      <div className="pb-24 space-y-4">
        <div className="relative h-44 bg-[#153D35] overflow-hidden">
          <ParallaxImage className="w-full h-full" intensity={18}>
            <ImageWithFallback
              src={store.coverImage}
              alt={store.name}
              className="w-full h-full object-cover opacity-85"
            />
          </ParallaxImage>
          <button
            type="button"
            onClick={() => setBuyerScreen('home')}
            className="absolute top-3 right-3 z-10 h-9 px-3 rounded-xl bg-white/95 text-[#252A28] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            الرئيسية
          </button>
        </div>

        <div className="px-4 -mt-8 relative z-10 space-y-3">
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[#153D35] text-white text-xl font-extrabold flex items-center justify-center shrink-0">
                  {store.logoText}
                </div>
                <div>
                  <h1 className="text-base font-extrabold text-[#252A28]">
                    <TextMaskReveal trigger="mount">{store.name}</TextMaskReveal>
                  </h1>
                  <div className="text-xs text-[#78827D]" dir="ltr">
                    @{store.username}
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <VerifiedBadge verified={store.verified} />
                <Button
                  variant={followedStoreIds.includes(store.id) ? 'outline' : 'primary'}
                  size="sm"
                  onClick={() => toggleFollowStore(store.id)}
                >
                  {followedStoreIds.includes(store.id) ? 'أتابعه ✓' : 'متابعة'}
                </Button>
                {(store.followersCount ?? 0) > 0 && (
                  <span className="text-[11px] text-[#78827D] tabular-nums">{store.followersCount} متابع</span>
                )}
              </div>
            </div>

            {!store.verified && (
              <div className="bg-[#F6F4EE] border border-[#E4E7E2] rounded-xl p-2.5 text-[11px] text-[#78827D]">
                هذا المتجر معتمد للبيع على المنصة ولم يُمنح شارة التوثيق الرسمية بعد.
              </div>
            )}

            <p className="text-xs text-[#252A28] leading-relaxed">{store.description}</p>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E4E7E2] text-[11px] text-[#78827D]">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#153D35]" />
                <span>{store.region}</span>
              </div>
              <div className="flex items-center gap-1.5 tabular-nums">
                <Star className="w-3.5 h-3.5 text-[#D5A64A]" />
                <span>
                  {store.reviewCount > 0
                    ? `${formatRating(store.rating, store.reviewCount)} (${store.reviewCount} تقييم)`
                    : 'متجر جديد · لا توجد تقييمات بعد'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 col-span-2">
                <Clock className="w-3.5 h-3.5 text-[#153D35]" />
                <span>{store.workingHours}</span>
              </div>
              <div className="flex items-center gap-1.5 col-span-2">
                <Phone className="w-3.5 h-3.5 text-[#153D35]" />
                <span className="tabular-nums">{store.phone}</span>
              </div>
            </div>

            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={() =>
                  openWhatsAppSheet(
                    store.name,
                    store.whatsapp,
                    `مرحباً ${store.name}، أتواصل معكم عبر متجركم على منصة سوقنا.`
                  )
                }
              >
                <MessageCircle className="w-4 h-4" />
                مراسلة المتجر عبر واتساب
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  const link = `${window.location.origin}/store/${store.username}`;
                  const shared = typeof navigator.share === 'function'
                    ? await navigator.share({ title: store.name, text: `تسوّق من ${store.name} عبر سوقنا`, url: link }).then(() => true).catch(() => false)
                    : false;
                  if (!shared) {
                    try {
                      await navigator.clipboard.writeText(link);
                      showToast('تم نسخ رابط المتجر', 'success');
                    } catch {
                      showToast(link, 'info');
                    }
                  }
                }}
                aria-label="مشاركة رابط المتجر"
              >
                <Share2 className="w-4 h-4" />
                مشاركة
              </Button>
            </div>
          </div>

          {/* Store Categories */}
          <div className="flex gap-2 overflow-x-auto pb-1 thin-scroll">
            <button
              type="button"
              onClick={() => setStoreCatFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                storeCatFilter === 'all'
                  ? 'bg-[#153D35] text-white border-[#153D35]'
                  : 'bg-white text-[#252A28] border-[#E4E7E2]'
              }`}
            >
              جميع المنتجات
            </button>
            {storeCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setStoreCatFilter(c.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                  storeCatFilter === c.id
                    ? 'bg-[#153D35] text-white border-[#153D35]'
                    : 'bg-white text-[#252A28] border-[#E4E7E2]'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          {/* Store Products */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {storeProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                sponsored={Boolean(sponsoredCampaignFor(p))}
                store={store}
                isFavorite={favorites.includes(p.id)}
                onToggleFavorite={() => toggleFavorite(p.id)}
                onOpenProduct={() => openProductTracked(p.id)}
                onQuickAdd={() => addToCart(quickAddPayload(p))}
              />
            ))}
          </div>
        </div>
      </div>
    );
  };

  // SCREEN 6: PER-STORE CART
  const renderCart = () => {
    const storeEntries = Object.entries(cartsByStore).filter(([, items]) => items.length > 0);
    const activeRegionForCalc: GazaRegion =
      selectedRegion === 'الكل' ? 'مدينة غزة' : selectedRegion;

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="space-y-1">
          <h1 className="text-base font-extrabold text-[#252A28]">سلة المشتريات</h1>
          <p className="text-xs text-[#78827D]">
            لكل متجر سلة وطلب مستقل لضمان وضوح التوصيل والتواصل المباشر.
          </p>
        </div>

        {storeEntries.length === 0 ? (
          <EmptyState
            title="سلتك فارغة حالياً"
            description="أضف منتجات من المتاجر المحلية وستظهر هنا مرتبة حسب كل متجر."
            actionLabel="تصفح المنتجات"
            onAction={() => setBuyerScreen('home')}
          />
        ) : (
          <div className="space-y-4">
            {storeEntries.map(([storeId, items]) => {
              const store = storeMap.get(storeId);
              const totals = calculateStoreCartTotals(items, store, activeRegionForCalc);
              return (
                <div
                  key={storeId}
                  className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E4E7E2]">
                    <button
                      type="button"
                      onClick={() => openStore(storeId)}
                      className="flex items-center gap-2 font-bold text-sm text-[#153D35] cursor-pointer"
                    >
                      <StoreIcon className="w-4 h-4" />
                      <span>{store?.name ?? 'متجر'}</span>
                    </button>
                    {store && <VerifiedBadge verified={store.verified} />}
                  </div>

                  <div className="divide-y divide-[#E4E7E2]">
                    {items.map((item) => (
                      <div
                        key={`${item.productId}-${item.selectedSize}-${item.selectedColor}`}
                        className="py-3 flex gap-3"
                      >
                        <ImageWithFallback
                          src={item.image}
                          alt={item.name}
                          className="w-16 h-16 rounded-xl object-cover shrink-0 border border-[#E4E7E2]"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="text-xs font-bold text-[#252A28] line-clamp-2">
                            {item.name}
                          </div>
                          {(item.selectedSize || item.selectedColor) && (
                            <div className="text-[11px] text-[#78827D]">
                              {[item.selectedSize, item.selectedColor].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-xs font-extrabold text-[#153D35] tabular-nums">
                              {item.price * item.quantity} ₪
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label={`إنقاص كمية ${item.name}`}
                                onClick={() =>
                                  updateCartQty(
                                    storeId,
                                    item.productId,
                                    -1,
                                    item.selectedSize,
                                    item.selectedColor
                                  )
                                }
                                className="w-7 h-7 rounded-lg bg-[#F6F4EE] border border-[#E4E7E2] flex items-center justify-center cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="text-xs font-bold w-5 text-center tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label={`زيادة كمية ${item.name}`}
                                onClick={() =>
                                  updateCartQty(
                                    storeId,
                                    item.productId,
                                    1,
                                    item.selectedSize,
                                    item.selectedColor
                                  )
                                }
                                className="w-7 h-7 rounded-lg bg-[#F6F4EE] border border-[#E4E7E2] flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={`حذف ${item.name}`}
                                onClick={() =>
                                  removeCartItem(
                                    storeId,
                                    item.productId,
                                    item.selectedSize,
                                    item.selectedColor
                                  )
                                }
                                className="w-7 h-7 rounded-lg text-[#B54747] hover:bg-[#B54747]/10 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="bg-[#F6F4EE] rounded-xl p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#78827D]">المجموع الفرعي</span>
                      <span className="font-bold tabular-nums">{totals.subtotal} ₪</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#78827D]">رسوم التوصيل ({activeRegionForCalc})</span>
                      <span className="font-semibold tabular-nums">
                        {totals.deliveryFee !== null ? (totals.deliveryFee === 0 ? 'مجاني' : `${totals.deliveryFee} ₪`) : 'تُحدد من المتجر'}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-[#E4E7E2] text-sm font-extrabold text-[#153D35]">
                      <span>الإجمالي</span>
                      <span className="tabular-nums">{totals.total} ₪</span>
                    </div>
                  </div>

                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() => startCheckoutForStore(storeId)}
                  >
                    إتمام الطلب من {store?.name}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // SCREEN 7: GUEST CHECKOUT
  const renderCheckout = () => {
    const store = storeMap.get(checkoutStoreId);
    const items = cartsByStore[checkoutStoreId] ?? [];
    const totals = calculateStoreCartTotals(items, store, guestRegion);

    const couponOff = couponApplied?.discountAmount ?? 0;
    const maxPointsUse = Math.max(
      0,
      Math.min(
        Math.floor((myPoints?.balance ?? 0) / 10) * 10,
        Math.floor(Math.max(0, totals.subtotal - couponOff)) * 10
      )
    );
    const pointsToUse = usePoints && authProfile ? maxPointsUse : 0;
    const pointsOff = pointsToUse / 10;

    const showCheckoutError = (msg: string) => {
      setCheckoutError(msg);
      window.setTimeout(() => {
        document.getElementById('checkout-error-bottom')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 50);
    };
    const handleSubmitOrder = (channel: 'platform' | 'whatsapp') => {
      if (!guestName.trim() || !guestPhone.trim() || !guestAddress.trim()) {
        showCheckoutError('يرجى إدخال الاسم ورقم الهاتف والعنوان التفصيلي لإرسال الطلب.');
        return;
      }
      const phoneOk = normalizePalestinePhone(guestPhone);
      if (!phoneOk) {
        showCheckoutError('رقم الجوال غير صحيح. اكتب رقماً مثل 0599123456 (يبدأ بـ 059 أو 056) حتى يقدر التاجر يتصل بك.');
        return;
      }
      setCheckoutError(null);
      setOrderFailedBanner(false);

      const created = placeOrder({
        storeId: checkoutStoreId,
        customerName: guestName.trim(),
        customerPhone: normalizePalestinePhone(guestPhone) ?? guestPhone.trim(),
        region: guestRegion,
        address: guestAddress.trim(),
        notes: guestNotes.trim(),
        channel,
        deliveryFee: totals.deliveryFee,
        subtotal: totals.subtotal,
        total: totals.total - couponOff - pointsOff,
        couponCode: couponApplied?.code,
        pointsUsed: pointsToUse,
      });

      if (channel === 'whatsapp' && store) {
        const msg = buildWhatsAppOrderMessage({
          storeName: store.name,
          orderNumber: created.orderNumber,
          customerName: guestName.trim(),
          customerPhone: normalizePalestinePhone(guestPhone) ?? guestPhone.trim(),
          region: guestRegion,
          address: guestAddress.trim(),
          items,
          subtotal: totals.subtotal,
          deliveryFee: totals.deliveryFee,
          total: totals.total,
          notes: guestNotes,
        });
        openWhatsAppSheet(store.name, store.whatsapp, msg);
      }
    };

    if (items.length === 0) {
      return (
        <div className="p-4">
          <EmptyState
            title="لا توجد منتجات في سلة هذا المتجر"
            description="أضف منتجات أولاً ثم ابدأ إتمام الطلب."
            actionLabel="العودة للسلة"
            onAction={() => setBuyerScreen('cart')}
          />
        </div>
      );
    }

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBuyerScreen('cart')}
              className="w-9 h-9 rounded-xl bg-white border border-[#E4E7E2] flex items-center justify-center cursor-pointer"
              aria-label="العودة للسلة"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <h1 className="text-base font-extrabold text-[#252A28]">إتمام الطلب</h1>
          </div>
          <StatusBadge tone="info" label={authProfile ? 'طلب بحسابك المسجل' : 'طلب كضيف بدون تسجيل'} />
        </div>

        {orderFailedBanner && (
          <div className="bg-[#B54747]/10 border border-[#B54747]/30 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-[#B54747]">
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">تعذر إرسال الطلب مؤقتاً</div>
              <p className="text-[#252A28]">يرجى التحقق من الاتصال أو تجربة الإرسال عبر واتساب مباشرة.</p>
            </div>
          </div>
        )}

        {/* Buyer info form */}
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <h2 className="text-xs font-bold text-[#153D35]">بيانات الاستلام</h2>
          {buyerAccount.addresses.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#78827D]">اختيار سريع من العناوين المحفوظة:</div>
              <div className="flex flex-wrap gap-1.5">
                {buyerAccount.addresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => {
                      setGuestRegion(addr.region);
                      setGuestAddress(addr.address);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-[#F6F4EE] hover:bg-[#E6EFEA] border border-[#E4E7E2] text-[11px] font-semibold text-[#153D35] text-right cursor-pointer"
                  >
                    {addr.region} — {addr.address}
                  </button>
                ))}
              </div>
            </div>
          )}
          <TextInput
            label="الاسم الكامل"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="مثال: خالد محمود"
          />
          <TextInput
            label="رقم الهاتف / الجوال"
            value={guestPhone}
            onChange={(e) => setGuestPhone(e.target.value)}
            inputMode="tel"
            placeholder="0599XXXXXX"
          />
          <SelectInput
            label="المنطقة"
            value={guestRegion}
            onChange={(e) => setGuestRegion(e.target.value as GazaRegion)}
          >
            {GAZA_REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </SelectInput>
          <TextInput
            label="العنوان التفصيلي"
            value={guestAddress}
            onChange={(e) => setGuestAddress(e.target.value)}
            placeholder="الحي، الشارع، أقرب معلم واضح"
          />
          <TextInput
            label="ملاحظات الطلب (اختياري)"
            value={guestNotes}
            onChange={(e) => setGuestNotes(e.target.value)}
            placeholder="مثال: التوصيل بعد الساعة 2 ظهراً"
          />
        </div>

        {/* Summary */}
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <h2 className="text-xs font-bold text-[#153D35]">ملخص الطلب — {store?.name}</h2>
          <div className="space-y-2 text-xs">
            {items.map((i) => (
              <div key={`${i.productId}-${i.variantId ?? ''}`} className="flex justify-between gap-2">
                <span className="text-[#252A28]">
                  {i.name} × {i.quantity}
                </span>
                <span className="font-bold tabular-nums shrink-0">{i.price * i.quantity} ₪</span>
              </div>
            ))}
          </div>

          {/* Coupon */}
          <div className="pt-2 border-t border-[#E4E7E2] space-y-1.5">
            <label className="text-xs font-bold text-[#252A28]">كوبون خصم (اختياري)</label>
            <div className="flex gap-1.5">
              <input
                className="flex-1 h-10 rounded-xl border border-[#E4E7E2] px-3 text-xs tabular-nums"
                placeholder="أدخل الكود"
                dir="ltr"
                value={couponInput}
                onChange={(e) => {
                  setCouponInput(e.target.value);
                  setCouponApplied(null);
                  setCouponError(null);
                }}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={couponBusy || !couponInput.trim()}
                onClick={async () => {
                  setCouponBusy(true);
                  setCouponError(null);
                  const result = await validateCouponInSupabase(
                    couponInput.trim(),
                    checkoutStoreId,
                    items.map((i) => ({ productId: i.productId, variantId: i.variantId, quantity: i.quantity })),
                    authProfile?.id ?? null,
                    normalizePalestinePhone(guestPhone) ?? null
                  );
                  setCouponBusy(false);
                  if (result.ok && result.discountAmount != null && result.code) {
                    setCouponApplied({ code: result.code, discountAmount: result.discountAmount });
                  } else {
                    setCouponError(couponRejectionMessage(result.reason));
                  }
                }}
              >
                {couponBusy ? '...' : 'تطبيق'}
              </Button>
            </div>
            {couponError && <p className="text-[11px] font-bold text-[#B54747]">{couponError}</p>}
            {couponApplied && (
              <p className="text-[11px] font-bold text-[#2F7D58]">
                تم تطبيق {couponApplied.code}: خصم {couponApplied.discountAmount} ₪
              </p>
            )}
          </div>

          {authProfile && maxPointsUse >= 10 && (
            <label className="flex items-center gap-2 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] p-2.5 text-xs cursor-pointer">
              <input type="checkbox" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} />
              <span className="font-bold text-[#252A28]">
                استخدم نقاطك: {maxPointsUse} نقطة = خصم {maxPointsUse / 10} ₪
              </span>
            </label>
          )}

          <div className="pt-2 border-t border-[#E4E7E2] space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-[#78827D]">المجموع الفرعي</span>
              <span className="tabular-nums">{totals.subtotal} ₪</span>
            </div>
            {couponApplied && (
              <div className="flex justify-between text-[#2F7D58]">
                <span>الخصم ({couponApplied.code})</span>
                <span className="tabular-nums">-{couponApplied.discountAmount} ₪</span>
              </div>
            )}
            {pointsOff > 0 && (
              <div className="flex justify-between text-[#2F7D58]">
                <span>خصم النقاط ({pointsToUse} نقطة)</span>
                <span className="tabular-nums">-{pointsOff} ₪</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#78827D]">رسوم التوصيل ({guestRegion})</span>
              <span className="tabular-nums">
                {totals.deliveryFee !== null ? (totals.deliveryFee === 0 ? 'مجاني' : `${totals.deliveryFee} ₪`) : 'تُحدد بالتنسيق مع المتجر'}
              </span>
            </div>
            <div className="flex justify-between text-sm font-extrabold text-[#153D35]">
              <span>الإجمالي التقديري</span>
              <span className="tabular-nums">
                {totals.total - couponOff - pointsOff} ₪
              </span>
            </div>
          </div>
          <div className="bg-[#E6EFEA]/70 rounded-xl p-2.5 text-[11px] text-[#153D35]">
            الدفع يتم مباشرة بالتنسيق مع المتجر (نقداً عند الاستلام أو حسب الاتفاق) دون بوابة دفع إلكترونية.
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-2">
          {checkoutError && (
            <div
              id="checkout-error-bottom"
              role="alert"
              className="bg-[#B54747]/10 border border-[#B54747]/30 rounded-xl p-3 text-xs font-semibold text-[#B54747]"
            >
              {checkoutError}
            </div>
          )}
          <Button variant="primary" className="w-full" onClick={() => handleSubmitOrder('platform')}>
            إرسال الطلب داخل المنصة
          </Button>
          <Button variant="secondary" className="w-full" onClick={() => handleSubmitOrder('whatsapp')}>
            <MessageCircle className="w-4 h-4" />
            إرسال الطلب عبر واتساب برسالة مجهزة
          </Button>
          <button
            type="button"
            onClick={() => setOrderFailedBanner(true)}
            className="w-full text-[11px] text-[#78827D] underline py-1 cursor-pointer"
          >
            معاينة حالة فشل إرسال الطلب
          </button>
        </div>
      </div>
    );
  };

  // SCREEN 8: ORDER SUCCESS & GUEST TRACKING
  const renderOrderTracking = () => {
    const lookup = trackingLookup.trim();
    // With a lookup entered, only a real match counts - silently falling back
    // to the newest order misleads the guest (audit fix Dec 2026).
    const order =
      orders.find(
        (o) =>
          o.id === activeOrderId ||
          (lookup &&
            (o.orderNumber.toLowerCase().includes(lookup.toLowerCase()) ||
              o.customerPhone.includes(lookup)))
      ) || (!lookup && !trackingGuest ? orders[0] : undefined);

    const handleTrackGuest = async () => {
      if (!lookup || !trackingPhone.trim() || trackingGuestBusy) return;
      setTrackingGuestBusy(true);
      setTrackingGuestError(null);
      const result = await trackGuestOrder(lookup, trackingPhone.trim());
      setTrackingGuestBusy(false);
      if (result.error || !result.order) {
        setTrackingGuestError(result.error || 'تعذر البحث عن الطلب.');
        return;
      }
      setTrackingGuest(result.order);
    };

    const store = order ? storeMap.get(order.storeId) : undefined;
    const statusMeta = order ? ORDER_STATUS_META[order.status] : ORDER_STATUS_META.new;

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="bg-[#E6EFEA] border border-[#2F7D58]/20 rounded-2xl p-4 flex items-center gap-3">
          <CheckCircle2 className="w-8 h-8 text-[#2F7D58] shrink-0" />
          <div>
            <h1 className="text-sm font-extrabold text-[#153D35]">تم تسجيل ومتابعة الطلب</h1>
            <p className="text-xs text-[#252A28]">
              يمكنك متابعة حالة طلبك في أي وقت كضيف عبر رقم الطلب أو رقم الهاتف.
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <SearchInputBar
            value={trackingLookup}
            onChange={(value) => {
              setTrackingLookup(value);
              setTrackingGuest(null);
              setTrackingGuestError(null);
            }}
            placeholder="أدخل رقم الطلب مثل #SG-1047 أو الهاتف..."
          />
        </div>

        {!order && lookup && !trackingGuest && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <p className="text-xs font-semibold text-[#252A28]">
              الطلب غير موجود على هذا الجهاز. أدخل رقم الهاتف المستخدم في الطلب لعرض حالته:
            </p>
            <TextInput
              label="رقم الهاتف"
              required
              value={trackingPhone}
              onChange={(event) => setTrackingPhone(event.target.value)}
              placeholder="05XXXXXXXX"
              dir="ltr"
              inputMode="tel"
            />
            {trackingGuestError && (
              <p className="text-xs font-semibold text-red-600">{trackingGuestError}</p>
            )}
            <Button
              variant="primary"
              disabled={trackingGuestBusy || !trackingPhone.trim()}
              onClick={handleTrackGuest}
            >
              {trackingGuestBusy ? 'جاري البحث...' : 'عرض حالة الطلب'}
            </Button>
          </div>
        )}

        {trackingGuest && !order && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E4E7E2]">
              <div>
                <div className="text-xs text-[#78827D]">رقم الطلب</div>
                <div className="text-base font-extrabold text-[#153D35] tabular-nums">
                  {trackingGuest.orderNumber}
                </div>
              </div>
              <StatusBadge
                tone={(ORDER_STATUS_META[trackingGuest.status as OrderStatus] || ORDER_STATUS_META.new).tone}
                label={(ORDER_STATUS_META[trackingGuest.status as OrderStatus] || ORDER_STATUS_META.new).label}
              />
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-[#78827D]">المتجر</span>
              <span className="font-bold text-[#252A28]">{trackingGuest.storeName}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-[#78827D]">الإجمالي</span>
              <span className="font-extrabold text-[#153D35] tabular-nums">
                {trackingGuest.total} ₪
              </span>
            </div>
            {trackingGuest.timeline.length > 0 && (
              <div className="pt-3 border-t border-[#E4E7E2] space-y-2">
                {trackingGuest.timeline.map((entry, index) => (
                  <div key={`${entry.timestamp || index}-${index}`} className="flex justify-between text-xs">
                    <span className="font-semibold text-[#252A28]">
                      {entry.label || ORDER_STATUS_META[entry.status as OrderStatus]?.label || entry.status || ''}
                    </span>
                    {entry.timestamp && (
                      <span className="text-[#78827D] tabular-nums">
                        {/* Older orders store preformatted Arabic timestamps;
                            show those as-is instead of "Invalid Date". */}
                        {Number.isNaN(new Date(entry.timestamp).getTime())
                          ? entry.timestamp
                          : new Date(entry.timestamp).toLocaleString('ar-PS')}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {order && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E4E7E2]">
              <div>
                <div className="text-xs text-[#78827D]">رقم الطلب</div>
                <div className="text-base font-extrabold text-[#153D35] tabular-nums">
                  {order.orderNumber}
                </div>
              </div>
              <StatusBadge tone={statusMeta.tone} label={statusMeta.label} />
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#78827D]">المتجر</span>
                <button
                  type="button"
                  onClick={() => store && openStore(store.id)}
                  className="font-bold text-[#153D35] underline cursor-pointer"
                >
                  {order.storeName}
                </button>
              </div>
              <div className="flex justify-between">
                <span className="text-[#78827D]">المستلم</span>
                <span className="font-semibold">{order.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#78827D]">العنوان</span>
                <span className="font-semibold">
                  {order.region} — {order.address}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#78827D]">الإجمالي</span>
                <span className="font-extrabold text-[#153D35] tabular-nums">{order.total} ₪</span>
              </div>
            </div>

            {/* Timeline */}
            <div className="space-y-2.5 pt-2 border-t border-[#E4E7E2]">
              <h2 className="text-xs font-bold text-[#252A28]">التسلسل الزمني لتحديثات الطلب</h2>
              <div className="space-y-3">
                {order.timeline.map((step, i) => (
                  <div key={i} className="flex items-start gap-2.5">
                    <div className="w-5 h-5 rounded-full bg-[#E6EFEA] text-[#153D35] flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5 tabular-nums">
                      {i + 1}
                    </div>
                    <div className="flex-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#252A28]">{step.label}</span>
                        <span className="text-[11px] text-[#78827D] tabular-nums">{step.timestamp}</span>
                      </div>
                      {step.note && <p className="text-[11px] text-[#78827D] mt-0.5">{step.note}</p>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {store && (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() =>
                  openWhatsAppSheet(
                    store.name,
                    store.whatsapp,
                    `مرحباً ${store.name}، أستفسر عن حالة طلبي رقم ${order.orderNumber}.`
                  )
                }
              >
                <MessageCircle className="w-4 h-4" />
                التواصل مع المتجر بخصوص الطلب
              </Button>
            )}

            {/* Verified store rating: only for completed orders, once per order */}
            {order.status === 'completed' && (
              <div className="pt-3 border-t border-[#E4E7E2] space-y-2.5">
                {ratedOrderIds.includes(order.id) ? (
                  <p className="text-xs text-[#2F7D58] font-bold text-center">
                    شكراً لك — تم تسجيل تقييمك لهذا المتجر.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#153D35]">قيّم تجربتك مع المتجر</span>
                      <div className="flex items-center gap-1" role="radiogroup" aria-label="تقييم المتجر">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setStoreRatingValue(star)}
                            className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center border cursor-pointer tabular-nums ${
                              star <= storeRatingValue
                                ? 'bg-[#FAF1DC] text-[#9A6E1B] border-[#D5A64A]'
                                : 'bg-[#F6F4EE] text-[#78827D] border-[#E4E7E2]'
                            }`}
                            aria-label={`تقييم ${star} من 5`}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                    </div>
                    <TextInput
                      label="تعليق (اختياري)"
                      value={storeRatingComment}
                      onChange={(e) => setStoreRatingComment(e.target.value)}
                      placeholder="كيف كانت تجربة الطلب والتعامل؟"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      className="w-full"
                      disabled={storeRatingBusy}
                      onClick={() => {
                        setStoreRatingBusy(true);
                        void submitStoreRating(order.id, storeRatingValue, storeRatingComment.trim())
                          .then((res) => {
                            if (!res.ok && res.error !== 'already_rated') {
                              showToast('تعذر تسجيل التقييم — حاول لاحقاً', 'danger');
                            }
                          })
                          .finally(() => setStoreRatingBusy(false));
                      }}
                    >
                      {storeRatingBusy ? 'جارِ الإرسال...' : 'إرسال تقييم المتجر'}
                    </Button>
                  </>
                )}
              </div>
            )}

            {order.status === 'new' && (
              <Button
                variant="danger"
                size="sm"
                className="w-full"
                onClick={() =>
                  updateOrderStatus(
                    order.id,
                    'cancelled',
                    'المشتري',
                    'تم إلغاء الطلب من المشتري قبل التجهيز'
                  )
                }
              >
                <XCircle className="w-4 h-4" />
                إلغاء الطلب قبل التجهيز
              </Button>
            )}
          </div>
        )}
      </div>
    );
  };

  // SCREEN 9: OPTIONAL ACCOUNT
  const renderAccount = () => {
    const favoriteProducts = products.filter((p) => favorites.includes(p.id));

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E6EFEA] text-[#153D35] flex items-center justify-center font-bold text-lg">
                <User className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-sm font-extrabold text-[#252A28]">
                  {buyerAccount.signedIn ? buyerAccount.name : 'تصفح وشراء كضيف'}
                </h1>
                <p className="text-[11px] text-[#78827D]">
                  {buyerAccount.signedIn
                    ? buyerAccount.phone
                    : 'التسجيل اختياري — يمكنك الطلب والمتابعة دون إنشاء حساب.'}
                </p>
              </div>
            </div>
            {authProfile && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void signOut().then(() => showToast('تم تسجيل الخروج والعودة لوضع الضيف', 'info'));
                }}
              >
                تسجيل الخروج
              </Button>
            )}
          </div>
        </div>

        {/* Entry point for guest order tracking (order number + phone), so a
            guest on a new device can reach the tracking screen at all. */}
        <button
          type="button"
          onClick={() => setBuyerScreen('order-tracking')}
          className="w-full bg-white border border-[#E4E7E2] rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer text-right"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E6EFEA] text-[#153D35] flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-[#252A28]">تتبع طلبك</div>
              <div className="text-[11px] text-[#78827D]">برقم الطلب ورقم الهاتف، حتى بدون حساب.</div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-[#78827D]" />
        </button>

        <button
          type="button"
          onClick={() => setBuyerScreen('report-problem')}
          className="w-full bg-white border border-[#E4E7E2] rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer text-right"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E6EFEA] text-[#153D35] flex items-center justify-center">
              <Flag className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-[#252A28]">الإبلاغ عن مشكلة</div>
              <div className="text-[11px] text-[#78827D]">أخبر الإدارة عن أي مشكلة تواجهك في المنصة.</div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-[#78827D]" />
        </button>

        {!authProfile && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-[11px]">
              {(
                [
                  { id: 'login', label: 'تسجيل الدخول' },
                  { id: 'signup', label: 'حساب جديد' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setAuthMode(m.id);
                    setAuthError('');
                  }}
                  className={`py-2 rounded-lg font-bold cursor-pointer ${
                    authMode === m.id ? 'bg-white text-[#153D35]' : 'text-[#78827D]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {authMode === 'signup' && (
              <input
                type="text"
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                placeholder="الاسم الكامل"
                className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] px-3 py-2.5 text-sm outline-none focus:border-[#153D35]"
              />
            )}
            <input
              type="email"
              dir="ltr"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="البريد الإلكتروني"
              className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] px-3 py-2.5 text-sm outline-none focus:border-[#153D35] text-left"
            />
            <input
              type="password"
              dir="ltr"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder="كلمة المرور"
              className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] px-3 py-2.5 text-sm outline-none focus:border-[#153D35] text-left"
            />
            {authMode === 'signup' && (
              <input
                type="tel"
                dir="ltr"
                value={authPhone}
                onChange={(e) => setAuthPhone(e.target.value)}
                placeholder="رقم الجوال (اختياري)"
                className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] px-3 py-2.5 text-sm outline-none focus:border-[#153D35] text-left"
              />
            )}
            {authError ? <p className="text-xs font-bold text-[#B54747]">{authError}</p> : null}
            <Button
              variant="primary"
              className="w-full"
              disabled={authBusy}
              onClick={() => void submitBuyerAuth()}
            >
              {authBusy ? 'جارٍ المعالجة...' : authMode === 'login' ? 'تسجيل الدخول' : 'إنشاء الحساب'}
            </Button>
          </div>
        )}

        {/* Account tabs */}
        {buyerAccount.signedIn && myReferralCode && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-[#252A28]">كود الإحالة الخاص بك</h3>
              <span className="text-[11px] text-[#78827D] tabular-nums">أحلت {myReferralCount}</span>
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-center rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] py-2 text-sm font-extrabold tracking-widest text-[#153D35]">
                {myReferralCode}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const url = `${window.location.origin}/?ref=${myReferralCode}`;
                  navigator.clipboard
                    ?.writeText(url)
                    .then(() => showToast('نُسخ رابط الإحالة', 'success'))
                    .catch(() => showToast(url, 'info'));
                }}
              >
                نسخ الرابط
              </Button>
            </div>
            <p className="text-[10px] text-[#78827D]">
              ادعُ صديقاً: عندما يكمل أول طلب لك 5 ₪ نقاط. <LearnMoreLink topic="invite" />
            </p>
          </div>
        )}

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-[11px]">
          {[
            { id: 'orders', label: 'الطلبات' },
            { id: 'points', label: 'نقاطي' },
            { id: 'favorites', label: 'المفضلة' },
            { id: 'followed', label: 'أتابعها' },
            { id: 'addresses', label: 'العناوين' },
            { id: 'notifications', label: 'الإشعارات' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAccountTab(t.id as typeof accountTab)}
              className={`py-2 rounded-lg font-bold cursor-pointer ${
                accountTab === t.id ? 'bg-white text-[#153D35]' : 'text-[#78827D]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {accountTab === 'orders' && (
          <div className="space-y-2.5">
            {orders.length === 0 && (
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">
                لا توجد طلبات بعد. عند إتمام أول طلب سيظهر هنا مع حالته.
              </div>
            )}
            {orders.map((ord) => (
              <button
                key={ord.id}
                type="button"
                onClick={() => openOrderTracking(ord.id)}
                className="w-full text-right bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2 cursor-pointer hover:border-[#153D35]/40"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#153D35] tabular-nums">
                    {ord.orderNumber}
                  </span>
                  <StatusBadge
                    tone={ORDER_STATUS_META[ord.status].tone}
                    label={ORDER_STATUS_META[ord.status].label}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-[#78827D]">
                  <span>{ord.storeName}</span>
                  <span className="font-bold text-[#252A28] tabular-nums">{ord.total} ₪</span>
                </div>
              </button>
            ))}
          </div>
        )}

        {accountTab === 'points' && (
          <div className="space-y-2.5">
            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
              <p className="text-[11px] text-[#78827D]">رصيدك</p>
              <p className="text-2xl font-extrabold text-[#153D35] tabular-nums">
                {myPoints?.balance ?? 0} نقطة
                <span className="text-xs font-bold text-[#78827D] mr-2">
                  = {Math.floor((myPoints?.balance ?? 0) / (myPoints?.pointsPerIls ?? 10))} ₪
                </span>
              </p>
              {(myPoints?.pending ?? 0) > 0 && (
                <p className="text-[11px] text-[#9A6E1B]">{myPoints?.pending} نقطة بانتظار وصول طلباتك</p>
              )}
              <p className="text-[11px] text-[#252A28] leading-5">
                كل 20 ₪ تشتري بها = 1 ₪ نقاط. كل 10 نقاط خصم 1 ₪ على طلبك القادم. <LearnMoreLink topic="points" />
              </p>
            </div>
            {!buyerAccount.signedIn && (
              <p className="text-xs text-[#78827D] bg-white border border-[#E4E7E2] rounded-2xl p-4">سجّل الدخول لتجمع النقاط وتستخدمها.</p>
            )}
            {(myPoints?.items ?? []).map((it, i) => (
              <div key={i} className="flex items-center justify-between bg-white border border-[#E4E7E2] rounded-xl px-3 py-2 text-xs">
                <span className="text-[#252A28]">{it.note || it.kind}</span>
                <span className={`font-bold tabular-nums ${it.points >= 0 ? 'text-[#2F7D58]' : 'text-[#B54747]'}`}>
                  {it.points > 0 ? `+${it.points}` : it.points} · {it.createdAt.slice(0, 10)}
                </span>
              </div>
            ))}
          </div>
        )}

        {accountTab === 'favorites' &&
          (favoriteProducts.length === 0 ? (
            <EmptyState
              title="قائمة المفضلة فارغة"
              description="اضغط على أيقونة القلب في أي منتج لحفظه هنا."
              actionLabel="استكشاف المنتجات"
              onAction={() => setBuyerScreen('home')}
            />
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {favoriteProducts.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  sponsored={Boolean(sponsoredCampaignFor(p))}
                  store={storeMap.get(p.storeId)}
                  isFavorite={true}
                  onToggleFavorite={() => toggleFavorite(p.id)}
                  onOpenProduct={() => openProductTracked(p.id)}
                />
              ))}
            </div>
          ))}

        {accountTab === 'followed' &&
          (followedStoreIds.length === 0 ? (
            <EmptyState
              title="لا تتابع أي متجر بعد"
              description="تابع المتاجر التي تعجبك ليصلك جديد منتجاتها وعروضها."
              actionLabel="استكشاف المتاجر"
              onAction={() => setBuyerScreen('home')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {followedStoreIds
                .map((id) => stores.find((st) => st.id === id))
                .filter((st): st is NonNullable<typeof st> => Boolean(st))
                .map((store) => (
                  <StoreCard key={`fol-${store.id}`} store={store} onOpenStore={() => openStore(store.id)} />
                ))}
            </div>
          ))}

        {accountTab === 'addresses' && (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newAddrText.trim()) return;
                addBuyerAddress(newAddrRegion, newAddrText);
                setNewAddrText('');
              }}
              className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2.5"
            >
              <div className="text-xs font-bold text-[#153D35]">إضافة عنوان جديد</div>
              <SelectInput
                label="المنطقة"
                value={newAddrRegion}
                onChange={(e) => setNewAddrRegion(e.target.value as GazaRegion)}
              >
                {GAZA_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </SelectInput>
              <TextInput
                label="العنوان التفصيلي"
                value={newAddrText}
                onChange={(e) => setNewAddrText(e.target.value)}
                placeholder="مثال: الرمال — قرب مفترق السرايا"
                required
              />
              <Button type="submit" variant="primary" size="sm" className="w-full">
                <Plus className="w-4 h-4" />
                حفظ العنوان
              </Button>
            </form>

            {buyerAccount.addresses.length === 0 ? (
              <EmptyState
                title="لا توجد عناوين محفوظة"
                description="أضف عنوانك المعتاد لتسريع إتمام الطلب لاحقاً."
              />
            ) : (
              <div className="space-y-2">
                {buyerAccount.addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 flex items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-bold text-[#153D35]">{addr.region}</div>
                      <div className="text-xs text-[#252A28] break-words">{addr.address}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeBuyerAddress(addr.id)}
                      className="w-8 h-8 rounded-xl border border-[#E4E7E2] text-[#B54747] flex items-center justify-center shrink-0 hover:bg-[#B54747]/10 cursor-pointer"
                      aria-label="حذف العنوان"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {accountTab === 'notifications' && (
          <div className="space-y-3">
            {buyerAccount.signedIn && (
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2">
                <h3 className="text-xs font-extrabold text-[#252A28]">تفضيلات الإشعارات</h3>
                {(
                  [
                    ['orderUpdates', 'تحديثات الطلبات'],
                    ['newProducts', 'منتجات جديدة من متاجر أتابعها'],
                    ['offers', 'العروض والتخفيضات'],
                    ['priceDrops', 'انخفاض أسعار المفضلة'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-2 text-xs text-[#252A28] cursor-pointer">
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={notificationPrefs[key]}
                      onChange={(e) => setNotificationPref(key, e.target.checked)}
                      className="w-4 h-4 accent-[#153D35]"
                    />
                  </label>
                ))}
              </div>
            )}
            {!buyerAccount.signedIn ? (
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">
                سجّل الدخول لتصلك الإشعارات هنا.
              </div>
            ) : notifications.length === 0 ? (
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">
                لا توجد إشعارات بعد. ستصلك هنا تحديثات حالة طلباتك والعروض.
              </div>
            ) : (
              <div className="space-y-2">
                {notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => markNotificationRead(n.id)}
                    className={`w-full text-right rounded-2xl border p-3 space-y-1 cursor-pointer ${
                      n.readAt ? 'bg-white border-[#E4E7E2]' : 'bg-[#E6EFEA]/60 border-[#153D35]/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#252A28]">{n.title}</span>
                      {!n.readAt && <span className="w-2 h-2 rounded-full bg-[#2F7D58] shrink-0" />}
                    </div>
                    {n.body && <p className="text-[11px] text-[#78827D]">{n.body}</p>}
                    <span className="block text-[10px] text-[#A8B0AB] tabular-nums">
                      {n.createdAt.slice(0, 10)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-center gap-4 pt-2 text-[11px] text-[#78827D]">
          <a href="/terms" className="underline">شروط الاستخدام</a>
          <a href="/privacy" className="underline">سياسة الخصوصية</a>
        </div>
      </div>
    );
  };

  const renderScreenBody = () => {
    switch (buyerScreen) {
      case 'home':
        return renderHome();
      case 'categories':
        return renderCategories();
      case 'search':
        return renderSearch();
      case 'product':
        return renderProductDetail();
      case 'store':
        return renderStorefront();
      case 'cart':
        return renderCart();
      case 'checkout':
        return renderCheckout();
      case 'order-tracking':
        return renderOrderTracking();
      case 'account':
        return renderAccount();
      case 'report-problem':
        return (
          <div className="p-4 pb-24">
            <ProblemReportForm source="buyer" defaultEmail={authProfile?.email || ''} />
          </div>
        );
      default:
        return renderHome();
    }
  };

  // Maintenance mode gates the buyer storefront only. The merchant portal and
  // the admin panel stay reachable so the admin can always turn it back off.
  if (platformSettings.maintenanceMode) {
    return (
      <div dir="rtl" className="min-h-[80vh] flex items-center justify-center p-6 bg-[#F6F4EE]">
        <div className="text-center space-y-3 max-w-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#153D35] text-white flex items-center justify-center text-xl font-extrabold">
            س
          </div>
          <h1 className="text-lg font-extrabold text-[#252A28]">المنصة في وضع الصيانة</h1>
          <p className="text-sm text-[#78827D] leading-relaxed">
            نجري تحديثات لتحسين الخدمة. نعود إليك قريباً بإذن الله.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full flex flex-col justify-between bg-[#F6F4EE] relative max-w-6xl mx-auto w-full">
      {isOffline && (
        <div className="p-3 pb-0">
          <OfflineBanner onReconnect={() => window.location.reload()} />
        </div>
      )}

      <div className="flex-1 pb-20 md:pb-0">
        <PageTransition screenKey={buyerScreen}>{renderScreenBody()}</PageTransition>
      </div>

      {/* Compare tray (Phase 6) */}
      {compareIds.length > 0 && (
        <div className="fixed bottom-20 md:bottom-4 inset-x-0 z-40 px-4 flex justify-center pointer-events-none">
          <div className="pointer-events-auto bg-[#153D35] text-white rounded-2xl shadow-lg flex items-center gap-3 px-4 py-2.5">
            <span className="text-xs font-bold tabular-nums">المقارنة ({compareIds.length}/3)</span>
            <Button variant="secondary" size="sm" disabled={compareIds.length < 2} onClick={() => setCompareOpen(true)}>
              قارن الآن
            </Button>
            <button
              type="button"
              onClick={clearCompare}
              className="text-[11px] text-white/70 hover:text-white cursor-pointer"
            >
              مسح
            </button>
          </div>
        </div>
      )}

      <ModalDialog open={compareOpen} title="مقارنة المنتجات" onClose={() => setCompareOpen(false)}>
        {(() => {
          const compared = compareIds
            .map((id) => products.find((pr) => pr.id === id))
            .filter((pr): pr is NonNullable<typeof pr> => Boolean(pr));
          const rows: { label: string; value: (pr: (typeof compared)[number]) => React.ReactNode }[] = [
            { label: 'السعر', value: (pr) => `${effectiveProductPrice(pr)} ₪` },
            { label: 'المتجر', value: (pr) => storeMap.get(pr.storeId)?.name ?? '—' },
            { label: 'التقييم', value: (pr) => pr.reviewCount > 0 ? `${formatRating(pr.rating, pr.reviewCount)} (${pr.reviewCount})` : 'لا تقييمات' },
            { label: 'المبيعات', value: (pr) => `${pr.soldCount ?? 0} قطعة` },
            { label: 'التوفر', value: (pr) => (pr.stock > 0 || (pr.variants ?? []).some((v) => v.stock > 0) ? 'متوفر' : 'غير متوفر') },
            { label: 'الألوان', value: (pr) => (pr.colors ?? []).join('، ') || '—' },
            { label: 'المقاسات', value: (pr) => (pr.sizes ?? []).join('، ') || '—' },
          ];
          return (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="text-right p-2 text-[#78827D] font-bold">البند</th>
                    {compared.map((pr) => (
                      <th key={pr.id} className="text-right p-2 min-w-[120px]">
                        <div className="font-bold text-[#252A28]">{pr.name}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.label} className="border-t border-[#E4E7E2]">
                      <td className="p-2 text-[#78827D] font-semibold">{row.label}</td>
                      {compared.map((pr) => (
                        <td key={pr.id} className="p-2 text-[#252A28]">{row.value(pr)}</td>
                      ))}
                    </tr>
                  ))}
                  <tr className="border-t border-[#E4E7E2]">
                    <td className="p-2" />
                    {compared.map((pr) => (
                      <td key={pr.id} className="p-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setCompareOpen(false);
                            openProduct(pr.id);
                          }}
                        >
                          عرض
                        </Button>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          );
        })()}
      </ModalDialog>

      {/* Mobile Bottom Navigation (fixed so it never floats mid-page) */}
      <nav
        aria-label="تنقل المشتري السفلي"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E4E7E2]"
      >
        <div className="grid grid-cols-5 h-16 px-1 max-w-6xl mx-auto w-full">
        {[
          { id: 'home', label: 'الرئيسية', icon: Home },
          { id: 'categories', label: 'التصنيفات', icon: LayoutGrid },
          { id: 'search', label: 'البحث', icon: Search },
          { id: 'cart', label: 'السلة', icon: ShoppingBag, badge: totalCartItems },
          { id: 'account', label: 'حسابي', icon: User },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = buyerScreen === tab.id;
          const isCartTab = tab.id === 'cart';
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBuyerScreen(tab.id as typeof buyerScreen)}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer transition-colors ${
                active ? 'text-[#153D35] font-extrabold' : 'text-[#78827D] font-medium'
              }`}
            >
              <motion.span
                key={isCartTab ? `nav-cart-${cartFeedbackCount}` : tab.id}
                initial={isCartTab && cartFeedbackCount > 0 ? { scale: 0.9 } : false}
                animate={
                  isCartTab && cartFeedbackCount > 0
                    ? { scale: [0.9, 1.24, 1] }
                    : { scale: 1 }
                }
                transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
                className="relative"
              >
                <Icon className="w-5 h-5" />
                {tab.badge && tab.badge > 0 ? (
                  <motion.span
                    key={isCartTab ? `nav-badge-${tab.badge}-${cartFeedbackCount}` : undefined}
                    initial={isCartTab && cartFeedbackCount > 0 ? { scale: 0.5 } : false}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 18 }}
                    className="absolute -top-1.5 -left-2 min-w-[16px] h-4 px-1 rounded-full bg-[#D5A64A] text-[#252A28] text-[9px] font-bold flex items-center justify-center tabular-nums"
                  >
                    {tab.badge}
                  </motion.span>
                ) : null}
              </motion.span>
              <span>{tab.label}</span>
            </button>
          );
        })}
        </div>
      </nav>

      {/* WhatsApp Prefilled Message Modal */}
      <ModalDialog
        open={whatsappPreview.open}
        title={`رسالة واتساب مجهزة — ${whatsappPreview.storeName}`}
        onClose={() => setWhatsappPreview((p) => ({ ...p, open: false }))}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setWhatsappPreview((p) => ({ ...p, open: false }))}
            >
              إغلاق
            </Button>
            <a
              href={`https://wa.me/${whatsappPreview.phone}?text=${encodeURIComponent(
                whatsappPreview.message
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F7D58] text-white text-xs font-bold"
            >
              <MessageCircle className="w-4 h-4" />
              فتح واتساب بالرسالة
            </a>
          </>
        }
      >
        <p className="text-xs text-[#78827D]">
          ستُفتح محادثة واتساب مع المتجر مع تعبئة الرسالة التالية تلقائياً:
        </p>
        <pre className="bg-[#F6F4EE] border border-[#E4E7E2] rounded-xl p-3 text-xs text-[#252A28] whitespace-pre-wrap font-sans leading-relaxed">
          {whatsappPreview.message}
        </pre>
      </ModalDialog>
    </div>
  );
}
