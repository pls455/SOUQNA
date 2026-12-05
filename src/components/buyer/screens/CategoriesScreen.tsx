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
  
}
