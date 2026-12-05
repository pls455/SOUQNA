import { motion } from 'motion/react';
import { Heart, Search, Sparkles } from 'lucide-react';
import { GAZA_REGIONS } from '../../../data/seedData';
import { GazaRegion } from '../../../types/marketplace';
import { SnapCarousel } from '../../ui/SnapCarousel';
import { EmptyState, ProductCard, StoreCard } from '../../ui/DesignSystemKit';
import { EASE_OUT_EXPO, HeroReveal, ParallaxImage, ScrollReveal, TextMaskReveal } from '../../ui/MotionPrimitives';
import { adRotationKey, isDiscounted, pickFeaturedRotation, sessionAdSeed } from '../../../utils/marketplace';
import { buildMockHomeProducts, mockHomeEnabled } from '../../../utils/mockHomeProducts';
import { HomeProductSlider } from '../HomeProductSlider';
import type { BuyerCtx } from '../useBuyerState';

export function renderHome(ctx: BuyerCtx) {
  const {
    visibleProducts,
    activeAdCampaigns,
    approvedStores,
    selectedRegion,
    setBuyerScreen,
    setSelectedRegion,
    setAccountTab,
    favorites,
    recordAdEvent,
    openStore,
    platformSettings,
    setSelectedCategoryId,
    categories,
    dataLoading,
    storeMap,
    sponsoredCampaignFor,
    toggleFavorite,
    openProductTracked,
    addToCart,
    quickAddPayload,
    setSortBy,
    setDiscountedOnly,
  } = ctx;
  
    const supportDigits = (platformSettings?.supportWhatsapp || '').replace(/\D/g, '');
    const mock = mockHomeEnabled();
    const mockProducts = mock ? buildMockHomeProducts() : [];
    const pool = [...visibleProducts, ...mockProducts];
    const isMock = (id: string) => id.startsWith('mock-');
    const recentProducts = [...pool].sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, 10);
    const discounted = pool.filter((p) => isDiscounted(p)).slice(0, 10);
    const showAll = (sort: 'newest' | 'best_selling', onlyDiscounted = false) => {
      setSortBy(sort);
      setDiscountedOnly(onlyDiscounted);
      setSelectedCategoryId('all');
      setBuyerScreen('categories');
    };
    const sliderCard = (p: (typeof pool)[number], prefix: string) => {
      const st = storeMap.get(p.storeId);
      const fake = isMock(p.id);
      return (
        <ProductCard
          key={`${prefix}-${p.id}`}
          product={p}
          sponsored={!fake && Boolean(sponsoredCampaignFor(p))}
          store={st}
          isFavorite={favorites.includes(p.id)}
          onToggleFavorite={() => !fake && toggleFavorite(p.id)}
          onOpenProduct={() => !fake && openProductTracked(p.id)}
          onOpenStore={() => st && openStore(st.id)}
          onQuickAdd={fake ? undefined : () => addToCart(quickAddPayload(p))}
        />
      );
    };
    const adSeed = sessionAdSeed();
    const adStoreIds = new Set(activeAdCampaigns.filter((c) => c.kind === 'store').map((c) => c.storeId));
    const featuredStores = [
      ...approvedStores
        .filter((s) => adStoreIds.has(s.id))
        .sort((a, b) => adRotationKey(adSeed, a.id) - adRotationKey(adSeed, b.id)),
      ...approvedStores.filter((s) => s.featured && !adStoreIds.has(s.id)),
    ];
    const featuredProducts = pickFeaturedRotation(
      visibleProducts.filter((p) => sponsoredCampaignFor(p)),
      adSeed,
      8
    );
    const storeAdIdOf = (storeId: string) => activeAdCampaigns.find((c) => c.kind === 'store' && c.storeId === storeId)?.id;
    const topRatedStores = [...approvedStores].filter((s) => s.reviewCount > 0).sort((a, b) => b.rating - a.rating).slice(0, 3);
    const regionStoreIds = new Set(
      approvedStores
        .filter((st) => selectedRegion === 'الكل' || st.region === selectedRegion)
        .map((st) => st.id)
    );
    const bestSellersInRegion = pool
      .filter((pr) => (isMock(pr.id) || regionStoreIds.has(pr.storeId)) && (pr.soldCount ?? 0) > 0)
      .sort((a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0))
      .slice(0, 10);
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

        {/* Paid homepage banners (kind = banner): static when one, center-snap carousel when several */}
        {(() => {
          const seed = sessionAdSeed();
          const banners = activeAdCampaigns
            .filter((c) => c.kind === 'banner' && approvedStores.some((st) => st.id === c.storeId))
            .sort((a, b) => adRotationKey(seed, a.id) - adRotationKey(seed, b.id));
          if (banners.length === 0) return null;
          return (
            <div className={banners.length === 1 ? 'px-4' : ''}>
              <SnapCarousel
                testId="banner-carousel"
                label="إعلانات"
                itemWidthPct={80}
                onActive={(i) => banners[i] && recordAdEvent(banners[i].id, 'impression')}
              >
                {banners.map((banner) => {
                  const bStore = approvedStores.find((st) => st.id === banner.storeId)!;
                  return (
                    <button
                      key={banner.id}
                      type="button"
                      data-testid="banner-slide"
                      onClick={() => {
                        recordAdEvent(banner.id, 'click');
                        openStore(bStore.id);
                      }}
                      className="relative w-full h-28 md:h-36 rounded-2xl overflow-hidden border border-[#D5A64A]/40 bg-[#153D35] text-right cursor-pointer"
                    >
                      {bStore.coverImage && <img src={bStore.coverImage} alt="" className="absolute inset-0 w-full h-full object-cover opacity-45" loading="lazy" />}
                      <span className="absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#D5A64A] text-[#252A28]">إعلان ممول</span>
                      <span className="absolute inset-0 p-4 flex flex-col justify-end text-white">
                        <span className="text-base md:text-xl font-extrabold">{bStore.name}</span>
                        <span className="text-[11px] md:text-xs text-white/85 line-clamp-1">{bStore.description}</span>
                      </span>
                    </button>
                  );
                })}
              </SnapCarousel>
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

        {/* Slider sections: each hides itself when it has fewer than 6 items */}
        {!dataLoading && (
          <>
            <HomeProductSlider
              testId="slider-bestsellers"
              title={selectedRegion === 'الكل' ? 'الأكثر مبيعاً' : `الأكثر مبيعاً في ${selectedRegion}`}
              items={bestSellersInRegion}
              onShowAll={() => showAll('best_selling')}
              renderItem={(p) => sliderCard(p, 'bs')}
            />
            <HomeProductSlider
              testId="slider-discounts"
              title="تخفيضات"
              items={discounted}
              onShowAll={() => showAll('newest', true)}
              renderItem={(p) => sliderCard(p, 'ds')}
            />
            <HomeProductSlider
              testId="slider-recent"
              title="أحدث المنتجات"
              items={recentProducts}
              onShowAll={() => showAll('newest')}
              renderItem={(p) => sliderCard(p, 'rc')}
            />
          </>
        )}

        {/* Explore more: leads to the full categories page */}
        {!dataLoading && pool.length > 0 && (
          <div className="px-4">
            <button
              type="button"
              data-testid="home-explore-more"
              onClick={() => showAll('newest')}
              className="w-full min-h-[48px] rounded-2xl border border-[#153D35]/25 bg-white text-sm font-bold text-[#153D35] cursor-pointer"
            >
              استكشف المزيد من المنتجات
            </button>
          </div>
        )}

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
                <StoreCard
                  key={store.id}
                  store={store}
                  onOpenStore={() => {
                    const adId = storeAdIdOf(store.id);
                    if (adId) recordAdEvent(adId, 'click');
                    openStore(store.id);
                  }}
                />
              ))}
            </div>
          </section>
        </ScrollReveal>
        )}

        {/* Featured (sponsored) products: swipeable carousel, fair rotation per session */}
        {!dataLoading && featuredProducts.length > 0 && (
        <ScrollReveal delay={0.04}>
          <section
            className="mx-4 rounded-3xl border border-[#D5A64A]/50 bg-gradient-to-b from-[#FBF3DC] to-[#F6F4EE] py-3 space-y-2.5 shadow-[0_6px_20px_-10px_rgba(213,166,74,0.6)]"
            data-testid="featured-products"
          >
            <div className="flex items-center justify-between px-3.5">
              <h2 className="text-sm md:text-base font-extrabold text-[#153D35] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#D5A64A]" aria-hidden="true" />
                منتجات مميزة
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#D5A64A] text-[#252A28]">ممول</span>
            </div>
            <SnapCarousel testId="featured-carousel" label="منتجات مميزة" itemWidthPct={62}>
              {featuredProducts.map((p) => {
                const st = storeMap.get(p.storeId);
                return (
                  <ProductCard
                    key={`feat-${p.id}`}
                    product={p}
                    sponsored
                    store={st}
                    isFavorite={favorites.includes(p.id)}
                    onToggleFavorite={() => toggleFavorite(p.id)}
                    onOpenProduct={() => openProductTracked(p.id)}
                    onOpenStore={() => st && openStore(st.id)}
                    onQuickAdd={() => addToCart(quickAddPayload(p))}
                  />
                );
              })}
            </SnapCarousel>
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

        {/* Footer: report a problem (existing form), legal links, contact, copyright */}
        <footer className="mt-4 px-4 pb-24 pt-5 border-t border-[#E4E7E2] text-center space-y-3" data-testid="home-footer">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-bold text-[#153D35]">
            <button type="button" data-testid="footer-report" onClick={() => setBuyerScreen('report-problem')} className="cursor-pointer underline-offset-2 hover:underline">
              إبلاغ عن مشكلة
            </button>
            <a href="/terms" className="hover:underline">الشروط</a>
            <a href="/privacy" className="hover:underline">الخصوصية</a>
          </div>
          {supportDigits && (
            <a
              href={`https://wa.me/${supportDigits}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="footer-contact"
              className="inline-block text-xs text-[#4B5753]"
            >
              تواصل واتساب:{' '}
              <bdi dir="ltr" className="tabular-nums">
                +{supportDigits.replace(/^(\d{3})(\d{2})(\d{3})(\d+)$/, '$1 $2 $3 $4')}
              </bdi>
            </a>
          )}
          <p className="text-[11px] text-[#78827D]">© {new Date().getFullYear()} سوقنا. جميع الحقوق محفوظة.</p>
        </footer>
      </div>
    );
  
}
