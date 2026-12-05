import { ArrowRight, Clock, MapPin, MessageCircle, Phone, Share2, Star } from 'lucide-react';
import { formatRating } from '../../../utils/marketplace';
import { Button, ImageWithFallback, ProductCard, VerifiedBadge } from '../../ui/DesignSystemKit';
import { ParallaxImage, TextMaskReveal } from '../../ui/MotionPrimitives';
import type { BuyerCtx } from '../useBuyerState';

export function renderStorefront(ctx: BuyerCtx) {
  const {
    stores,
    selectedStoreId,
    products,
    storeCatFilter,
    categories,
    setBuyerScreen,
    followedStoreIds,
    toggleFollowStore,
    openWhatsAppSheet,
    showToast,
    setStoreCatFilter,
    sponsoredCampaignFor,
    favorites,
    toggleFavorite,
    openProductTracked,
    addToCart,
    quickAddPayload,
  } = ctx;
  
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
              {store.workingHours?.trim() ? (
                <div className="flex items-center gap-1.5 col-span-2">
                  <Clock className="w-3.5 h-3.5 text-[#153D35]" />
                  <span>{store.workingHours}</span>
                </div>
              ) : null}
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
  
}
