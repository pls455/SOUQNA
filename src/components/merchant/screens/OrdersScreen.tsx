import { getNextOrderStatuses, ORDER_STATUS_META, whatsappDigits } from '../../../utils/marketplace';
import { Button, EmptyState, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import type { MerchantCtx } from '../useMerchantState';

export function renderOrders(ctx: MerchantCtx) {
  const {
    storeOrders,
    orderTab,
    selectedOrderId,
    setOrderTab,
    setSelectedOrderId,
    setInternalNoteDraft,
    updateOrderStatus,
    internalNoteDraft,
    updateOrderInternalNote,
  } = ctx;
  
    const filtered = storeOrders.filter((o) => orderTab === 'all' || o.status === orderTab);
    const activeOrder = filtered.find((o) => o.id === selectedOrderId) || filtered[0];

    return (
      <div className="p-4 space-y-4 pb-24">
        <h1 className="text-base font-extrabold text-[#252A28]">إدارة الطلبات</h1>
        <p className="text-[11px] text-[#78827D] bg-[#F6F4EE] rounded-xl px-3 py-2" data-testid="stale-order-notice">
          الطلب الجديد الذي لا تؤكّده (بقبوله أو رفضه) خلال 48 ساعة يُلغى تلقائياً، ويرجع المخزون.
        </p>

        <div className="relative">
        <div className="flex gap-1.5 overflow-x-auto pb-1 thin-scroll">
          {[
            { id: 'all', label: 'الكل' },
            { id: 'new', label: 'الجديدة' },
            { id: 'accepted', label: 'المقبولة' },
            { id: 'preparing', label: 'قيد التجهيز' },
            { id: 'out_for_delivery', label: 'خرجت للتوصيل' },
            { id: 'completed', label: 'المكتملة' },
            { id: 'rejected', label: 'مرفوضة/ملغاة' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setOrderTab(t.id as typeof orderTab)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                orderTab === t.id
                  ? 'bg-[#153D35] text-white border-[#153D35]'
                  : 'bg-white text-[#252A28] border-[#E4E7E2]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#F6F4EE] to-transparent md:hidden" />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="لا توجد طلبات في هذه الحالة"
            description="ستظهر الطلبات هنا فور وصولها من المشترين."
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((ord) => {
              const isSelected = activeOrder?.id === ord.id;
              const nextActions = getNextOrderStatuses(ord.status);
              return (
                <div
                  key={ord.id}
                  className={`bg-white border rounded-2xl p-4 space-y-3 ${
                    isSelected ? 'border-[#153D35]' : 'border-[#E4E7E2]'
                  }`}
                >
                  {ord.status === 'new' && (
                    <p className="text-[11px] font-bold text-[#B8860B]">يُلغى تلقائياً إذا لم يُؤكَّد خلال 48 ساعة من وصوله.</p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(ord.id);
                      setInternalNoteDraft(ord.internalNote || '');
                    }}
                    className="w-full text-right flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-extrabold text-[#153D35] tabular-nums">
                        {ord.orderNumber} · {ord.customerName}
                      </div>
                      <div className="text-[11px] text-[#78827D]">
                        {ord.customerPhone} · {ord.region}
                      </div>
                    </div>
                    <StatusBadge
                      tone={ORDER_STATUS_META[ord.status].tone}
                      label={ORDER_STATUS_META[ord.status].label}
                    />
                  </button>

                  {isSelected && (
                    <div className="pt-3 border-t border-[#E4E7E2] space-y-3 text-xs">
                      <div className="bg-[#F6F4EE] rounded-xl p-3 space-y-1">
                        <div>العنوان: {ord.address}</div>
                        <div className="flex flex-wrap gap-2 pt-1.5">
                          <a
                            href={`tel:${ord.customerPhone.replace(/[^\d+]/g, '')}`}
                            className="px-3 py-2 rounded-xl bg-[#153D35] text-white font-bold"
                          >
                            اتصال بالزبون
                          </a>
                          <a
                            href={`https://wa.me/${whatsappDigits(ord.customerPhone)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-2 rounded-xl bg-[#E6EFEA] text-[#153D35] font-bold border border-[#2F7D58]/30"
                          >
                            واتساب الزبون
                          </a>
                        </div>
                        {ord.notes && <div>ملاحظة المشتري: {ord.notes}</div>}
                        <div className="font-bold text-[#153D35] tabular-nums pt-1">
                          الإجمالي: {ord.total} ₪ ({ord.channel === 'whatsapp' ? 'واتساب' : 'المنصة'})
                        </div>
                      </div>

                      {nextActions.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="font-bold text-[#252A28]">تحديث حالة الطلب:</div>
                          <div className="flex flex-wrap gap-2">
                            {nextActions.map((ns) => (
                              <Button
                                key={ns}
                                size="sm"
                                variant={ns === 'rejected' || ns === 'cancelled' ? 'danger' : 'primary'}
                                onClick={() => updateOrderStatus(ord.id, ns, 'التاجر')}
                              >
                                تحويل إلى: {ORDER_STATUS_META[ns].label}
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <TextInput
                          label="ملاحظة داخلية للتاجر"
                          value={internalNoteDraft}
                          onChange={(e) => setInternalNoteDraft(e.target.value)}
                          placeholder="ملاحظة خاصة بفريق التجهيز..."
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => updateOrderInternalNote(ord.id, internalNoteDraft)}
                        >
                          حفظ الملاحظة الداخلية
                        </Button>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-[#E4E7E2]">
                        <div className="font-bold text-[#252A28]">سجل تغييرات الحالة:</div>
                        {ord.timeline.map((t, i) => (
                          <div key={i} className="flex justify-between text-[11px] text-[#78827D]">
                            <span>
                              {t.label} ({t.actor})
                            </span>
                            <span className="tabular-nums">{t.timestamp}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  
}
