import { Minus, Plus, Store as StoreIcon, Trash2 } from 'lucide-react';
import { GazaRegion } from '../../../types/marketplace';
import { calculateStoreCartTotals } from '../../../utils/marketplace';
import { Button, EmptyState, ImageWithFallback, VerifiedBadge } from '../../ui/DesignSystemKit';
import type { BuyerCtx } from '../useBuyerState';
import { renderCartNotices } from './CartNoticesScreen';

export function renderCart(ctx: BuyerCtx) {
  const {
    cartsByStore,
    selectedRegion,
    setBuyerScreen,
    storeMap,
    openStore,
    updateCartQty,
    removeCartItem,
    startCheckoutForStore,
  } = ctx;
  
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
        {renderCartNotices(ctx)}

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
  
}
