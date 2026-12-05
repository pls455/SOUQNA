import { ArrowRight, SlidersHorizontal } from 'lucide-react';
import { GAZA_REGIONS } from '../../../data/seedData';
import { GazaRegion } from '../../../types/marketplace';
import { sessionAdSeed, filterAndSortProducts, type ProductSortOption } from '../../../utils/marketplace';
import { EmptyState, ProductCard, SelectInput, TextInput } from '../../ui/DesignSystemKit';
import type { BuyerCtx } from '../useBuyerState';

export function renderCategories(ctx: BuyerCtx) {
  const {
    categories,
    selectedCategoryId,
    products,
    stores,
    selectedRegion,
    filterStoreId,
    discountedOnly,
    setDiscountedOnly,
    minPrice,
    maxPrice,
    filterColor,
    filterSize,
    minRating,
    setSelectedCategoryId,
    setShowFilters,
    showFilters,
    setSelectedRegion,
    setFilterStoreId,
    approvedStores,
    setMinPrice,
    setMaxPrice,
    setFilterColor,
    availableColors,
    setFilterSize,
    availableSizes,
    setMinRating,
    inStockOnly,
    setInStockOnly,
    sortBy,
    setSortBy,
    storeMap,
    sponsoredCampaignFor,
    favorites,
    toggleFavorite,
    openProductTracked,
    openStore,
    addToCart,
    quickAddPayload,
  } = ctx;
  
    const activeCat = categories.find((c) => c.id === selectedCategoryId);
    const filtered = filterAndSortProducts(products, stores, {
      categoryId: selectedCategoryId,
      region: selectedRegion,
      storeId: filterStoreId === 'all' ? undefined : filterStoreId,
      minPrice: minPrice ? Number(minPrice) : undefined,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
      sortBy,
      isSponsored: (p) => Boolean(sponsoredCampaignFor(p)),
      adSeed: sessionAdSeed(),
      colors: filterColor ? [filterColor] : undefined,
      sizes: filterSize ? [filterSize] : undefined,
      inStockOnly,
      discountedOnly,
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

        {/* Category chips: one horizontally scrollable strip, any number of categories */}
        <div
          className="-mx-4 px-4 flex gap-2 overflow-x-auto pb-1 snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          data-testid="category-chips"
        >
          <button
            type="button"
            aria-pressed={discountedOnly}
            onClick={() => setDiscountedOnly(!discountedOnly)}
            className={`snap-start shrink-0 min-h-[40px] px-4 rounded-full border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              discountedOnly ? 'bg-[#B54747] text-white border-[#B54747]' : 'bg-white text-[#B54747] border-[#B54747]/40'
            }`}
          >
            تخفيضات
          </button>
          {[{ id: 'all', name: 'الكل' }, ...categories.filter((c) => c.active)].map((cat) => {
            const isSelected = selectedCategoryId === cat.id;
            const count =
              cat.id === 'all'
                ? null
                : products.filter((p) => p.categoryId === cat.id && !p.archived && !p.pausedByPlan).length;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`snap-start shrink-0 min-h-[40px] px-4 rounded-full border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#153D35] text-white border-[#153D35]'
                    : 'bg-white text-[#252A28] border-[#E4E7E2]'
                }`}
              >
                {cat.name}
                {count !== null && (
                  <span className={`mr-1.5 tabular-nums font-semibold ${isSelected ? 'text-white/80' : 'text-[#78827D]'}`}>
                    {count}
                  </span>
                )}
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
  
}
