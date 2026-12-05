import { ArrowRight, Check, GitCompareArrows, Heart, ImagePlus, MessageCircle, Share2, ZoomIn } from 'lucide-react';
import { uploadMediaImage } from '../../../services/cloudflareMedia';
import { Product } from '../../../types/marketplace';
import { activeSalePrice, buildWhatsAppProductMessage, displayStock, effectiveProductPrice, effectiveVariantPrice, findVariant, formatRating, imagesForColor, variantColors, variantSizesForColor } from '../../../utils/marketplace';
import { Button, ImageWithFallback, ModalDialog, ProductCard, StatusBadge, TextInput, VerifiedBadge } from '../../ui/DesignSystemKit';
import { TextMaskReveal } from '../../ui/MotionPrimitives';
import type { BuyerCtx } from '../useBuyerState';

export function renderProductDetail(ctx: BuyerCtx) {
  const {
    products,
    selectedProductId,
    storeMap,
    selectedColor,
    selectedSize,
    orders,
    addToCart,
    startCheckoutForStore,
    setJustAddedDetail,
    setBuyerScreen,
    showToast,
    toggleFavorite,
    favorites,
    toggleCompare,
    compareIds,
    setZoomModalOpen,
    activeImageIdx,
    setActiveImageIdx,
    openStore,
    setSelectedColor,
    setSelectedSize,
    openWhatsAppSheet,
    reportingReviewId,
    setReportingReviewId,
    reportReview,
    reviewComment,
    reviewBusy,
    setReviewBusy,
    addProductReview,
    reviewAuthor,
    reviewRating,
    reviewImages,
    setReviewComment,
    setReviewRating,
    setReviewImages,
    setReviewAuthor,
    sponsoredCampaignFor,
    openProduct,
    justAddedDetail,
    zoomModalOpen,
  } = ctx;
  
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
  
}
