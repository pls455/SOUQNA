import { ArrowRight, MessageCircle, XCircle } from 'lucide-react';
import { GAZA_REGIONS } from '../../../data/seedData';
import { GazaRegion } from '../../../types/marketplace';
import { couponRejectionMessage, validateCouponInSupabase } from '../../../services/supabaseRepository';
import { buildWhatsAppOrderMessage, calculateStoreCartTotals, normalizePalestinePhone } from '../../../utils/marketplace';
import { Button, EmptyState, SelectInput, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import type { BuyerCtx } from '../useBuyerState';
import { renderCartNotices } from './CartNoticesScreen';

export function renderCheckout(ctx: BuyerCtx) {
  const {
    storeMap,
    checkoutStoreId,
    cartsByStore,
    guestRegion,
    couponApplied,
    setCheckoutError,
    guestName,
    guestPhone,
    guestAddress,
    setOrderFailedBanner,
    placeOrder,
    guestNotes,
    openWhatsAppSheet,
    setBuyerScreen,
    authProfile,
    orderFailedBanner,
    buyerAccount,
    setGuestRegion,
    setGuestAddress,
    setGuestName,
    setGuestPhone,
    setGuestNotes,
    couponInput,
    setCouponInput,
    setCouponApplied,
    setCouponError,
    couponBusy,
    setCouponBusy,
    couponError,
    checkoutError,
  } = ctx;
  
    const store = storeMap.get(checkoutStoreId);
    const items = cartsByStore[checkoutStoreId] ?? [];
    const totals = calculateStoreCartTotals(items, store, guestRegion);

    const couponOff = couponApplied?.discountAmount ?? 0;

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
        total: totals.total - couponOff,
        couponCode: couponApplied?.code,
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

        {renderCartNotices(ctx)}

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
            <div className="flex justify-between">
              <span className="text-[#78827D]">رسوم التوصيل ({guestRegion})</span>
              <span className="tabular-nums">
                {totals.deliveryFee !== null ? (totals.deliveryFee === 0 ? 'مجاني' : `${totals.deliveryFee} ₪`) : 'تُحدد بالتنسيق مع المتجر'}
              </span>
            </div>
            <div className="flex justify-between text-sm font-extrabold text-[#153D35]">
              <span>الإجمالي التقديري</span>
              <span className="tabular-nums">
                {totals.total - couponOff} ₪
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
        </div>
      </div>
    );
  
}
