import { AlertCircle, Plus } from 'lucide-react';
import { formatMaxProducts, isUnlimitedProducts, ORDER_STATUS_META, PLAN_LIMITS } from '../../../utils/marketplace';
import { Button, StatCard, StatusBadge, VerifiedBadge } from '../../ui/DesignSystemKit';
import { MerchantStartCards } from '../MerchantStartCards';
import type { MerchantCtx } from '../useMerchantState';

export function renderDashboard(ctx: MerchantCtx) {
  const {
    currentStore,
    storeProducts,
    storeOrders,
    planLimits,
    can,
    activeProductCount,
    showToast,
    isStaffLogin,
    myStaffRecord,
    setEditingProductId,
    setProdForm,
    emptyProdForm,
    setProductModalOpen,
    setMerchantScreen,
    setSelectedOrderId,
  } = ctx;
  
    if (!currentStore) return null;
    const activeProducts = storeProducts.filter((p) => !p.archived && p.available);
    const totalSales = storeOrders
      .filter((o) => o.status !== 'rejected' && o.status !== 'cancelled')
      .reduce((s, o) => s + o.total, 0);
    const planMeta = { ...PLAN_LIMITS[currentStore.plan], maxProducts: planLimits.maxProducts };

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs text-[#78827D]">لوحة تحكم المتجر</div>
              <h1 className="text-base font-extrabold text-[#252A28] truncate">{currentStore.name}</h1>
              <div className="text-[11px] text-[#78827D]" dir="ltr">
                @{currentStore.username}
              </div>
            </div>
            <VerifiedBadge verified={currentStore.verified} />
          </div>

        </div>

        <div className="grid grid-cols-2 gap-3">
          {can.orders && <StatCard title="المبيعات المسجلة" value={`${totalSales} ₪`} subtext={`${storeOrders.length} طلبات`} />}
          <StatCard
            title="المنتجات النشطة"
            value={activeProducts.length}
            subtext={`من أصل ${activeProductCount} منتجات`}
          />
          <StatCard title="زيارات المتجر" value={currentStore.views} subtext="إجمالي مسجل" />
          {can.orders && (
            <StatCard
              title="الطلبات الجديدة"
              value={storeOrders.filter((o) => o.status === 'new').length}
              subtext="تحتاج إجراء"
            />
          )}
        </div>

        <MerchantStartCards
          store={currentStore}
          productCount={activeProductCount}
          orders={storeOrders}
          showToast={showToast}
          canSeeAnalytics={!isStaffLogin || Boolean(myStaffRecord?.permissions.viewAnalytics)}
        />

        {/* Plan usage & Quick Add */}
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-[#252A28]">حدود الخطة الحالية: {planMeta.label}</span>
            <span className="font-bold text-[#153D35] tabular-nums">
              {activeProductCount} / {formatMaxProducts(planMeta.maxProducts)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#F6F4EE] overflow-hidden">
            <div
              className="h-full bg-[#153D35] rounded-full"
              style={{
                width: `${Math.min(
                  100,
                  isUnlimitedProducts(planMeta.maxProducts) ? 0 : (activeProductCount / planMeta.maxProducts) * 100
                )}%`,
              }}
            />
          </div>
          <div className="flex gap-2">
            <Button
              variant="primary"
              size="sm"
              className="flex-1"
              onClick={() => {
                setEditingProductId(null);
                setProdForm({ ...emptyProdForm, price: '50', stock: '12' });
                setProductModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              إضافة منتج
            </Button>
            {can.ownerOnly && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setMerchantScreen('subscriptions')}
              >
                ترقية الخطة
              </Button>
            )}
          </div>
        </div>

        {/* Alerts */}
        {can.orders && storeOrders.some((o) => o.status === 'new') && (
        <div className="bg-[#E6EFEA] border border-[#2F7D58]/20 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-[#153D35]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">تنبيهات المتجر</div>
            <p className="text-[#252A28] mt-0.5">
              يوجد {storeOrders.filter((o) => o.status === 'new').length} طلب جديد بانتظار القبول أو التجهيز.
              {' '}الطلب الجديد الذي لا يُؤكَّد خلال 48 ساعة يُلغى تلقائياً.
            </p>
          </div>
        </div>

        )}

        {/* Latest Orders */}
        {can.orders && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#252A28]">آخر الطلبات</h2>
            <button
              type="button"
              onClick={() => setMerchantScreen('orders')}
              className="text-xs font-bold text-[#153D35] cursor-pointer"
            >
              إدارة الطلبات
            </button>
          </div>
          {storeOrders.slice(0, 3).map((ord) => (
            <button
              key={ord.id}
              type="button"
              onClick={() => {
                setSelectedOrderId(ord.id);
                setMerchantScreen('orders');
              }}
              className="w-full text-right bg-white border border-[#E4E7E2] rounded-2xl p-3.5 flex items-center justify-between cursor-pointer"
            >
              <div>
                <div className="text-xs font-extrabold text-[#153D35] tabular-nums">
                  {ord.orderNumber} — {ord.customerName}
                </div>
                <div className="text-[11px] text-[#78827D] mt-0.5">
                  {ord.region} · {ord.total} ₪
                </div>
              </div>
              <StatusBadge
                tone={ORDER_STATUS_META[ord.status].tone}
                label={ORDER_STATUS_META[ord.status].label}
              />
            </button>
          ))}
        </div>
        )}
      </div>
    );
  
}
