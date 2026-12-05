import { CheckCircle2, MessageCircle, XCircle } from 'lucide-react';
import { trackGuestOrder } from '../../../lib/supabaseClient';
import { OrderStatus } from '../../../types/marketplace';
import { ORDER_STATUS_META } from '../../../utils/marketplace';
import { Button, SearchInputBar, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import type { BuyerCtx } from '../useBuyerState';

export function renderOrderTracking(ctx: BuyerCtx) {
  const {
    trackingLookup,
    orders,
    activeOrderId,
    trackingGuest,
    trackingPhone,
    trackingGuestBusy,
    setTrackingGuestBusy,
    setTrackingGuestError,
    setTrackingGuest,
    storeMap,
    setTrackingLookup,
    setTrackingPhone,
    trackingGuestError,
    openStore,
    openWhatsAppSheet,
    ratedOrderIds,
    setStoreRatingValue,
    storeRatingValue,
    storeRatingComment,
    setStoreRatingComment,
    storeRatingBusy,
    setStoreRatingBusy,
    submitStoreRating,
    showToast,
    setConfirmCancelOrderId,
  } = ctx;
  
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
                onClick={() => setConfirmCancelOrderId(order.id)}
              >
                <XCircle className="w-4 h-4" />
                إلغاء الطلب قبل التجهيز
              </Button>
            )}
          </div>
        )}
      </div>
    );
  
}
