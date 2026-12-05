import { Search, SlidersHorizontal } from 'lucide-react';
import { GAZA_REGIONS } from '../../../data/seedData';
import { GazaRegion } from '../../../types/marketplace';
import { sessionAdSeed, filterAndSortProducts, normalizeArabic, type ProductSortOption } from '../../../utils/marketplace';
import { EmptyState, ProductCard, SearchInputBar, SelectInput, StoreCard, TextInput } from '../../ui/DesignSystemKit';
import type { BuyerCtx } from '../useBuyerState';

export function renderSearch(ctx: BuyerCtx) {
  const {
    searchQuery,
    products,
    stores,
    searchCategoryId,
    selectedRegion,
    minPrice,
    maxPrice,
    filterColor,
    filterSize,
    minRating,
    approvedStores,
    setSearchQuery,
    addSearchHistory,
    openProduct,
    searchHistory,
    clearSearchHistory,
    setSearchTab,
    searchTab,
    setShowSearchFilters,
    showSearchFilters,
    setSearchCategoryId,
    categories,
    setSelectedRegion,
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
  } = ctx;
  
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
      isSponsored: (p) => Boolean(sponsoredCampaignFor(p)),
      adSeed: sessionAdSeed(),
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
  
}
