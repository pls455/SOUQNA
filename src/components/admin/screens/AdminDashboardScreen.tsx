import { ClipboardCheck, CreditCard, ShoppingBag, Store as StoreIcon } from 'lucide-react';
import { Button, StatCard } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderAdminDashboard(ctx: AdminCtx) {
  const {
    applications,
    stores,
    payments,
    setAdminScreen,
    orders,
    products,
    setSelectedApplicationId,
    auditLogs,
  } = ctx;
  
        const pendingApps = applications.filter((a) => a.status === 'pending').length;
        const verifiedCount = stores.filter((s) => s.verified && s.status === 'approved').length;
        const revenue = payments
          .filter((p) => p.status === 'paid')
          .reduce((sum, p) => sum + p.amount, 0);

        return (
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-xl font-extrabold text-[#252A28]">لوحة المؤشرات وإحصائيات المنصة</h1>
                <p className="text-xs text-[#78827D]">نظرة فورية على المتاجر والطلبات والبلاغات والاشتراكات</p>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setAdminScreen('store-applications')}>
                  مراجعة الطلبات ({pendingApps})
                </Button>
                <Button variant="outline" size="sm" onClick={() => setAdminScreen('audit-log')}>
                  سجل العمليات
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                title="إجمالي المتاجر"
                value={stores.length}
                subtext={`${verifiedCount} موثق · ${stores.filter((s) => s.status === 'suspended').length} موقوف`}
                icon={<StoreIcon className="w-4 h-4" />}
              />
              <StatCard
                title="طلبات إنشاء متجر"
                value={pendingApps}
                subtext="بانتظار المراجعة والاعتماد"
                icon={<ClipboardCheck className="w-4 h-4" />}
              />
              <StatCard
                title="الطلبات المسجلة"
                value={orders.length}
                subtext={`${products.length} منتجاً نشطاً ومؤرشفاً`}
                icon={<ShoppingBag className="w-4 h-4" />}
              />
              <StatCard
                title="إيرادات الاشتراكات والترويج"
                value={`${revenue} ₪`}
                subtext="المدفوعات المؤكدة"
                icon={<CreditCard className="w-4 h-4" />}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Pending Applications Summary */}
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#252A28]">أحدث طلبات المتاجر</h2>
                  <button
                    type="button"
                    onClick={() => setAdminScreen('store-applications')}
                    className="text-xs font-bold text-[#153D35] cursor-pointer"
                  >
                    عرض الكل
                  </button>
                </div>
                <div className="divide-y divide-[#E4E7E2]">
                  {applications.slice(0, 4).map((app) => (
                    <div key={app.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-[#252A28]">{app.storeName}</div>
                        <div className="text-[11px] text-[#78827D]">
                          {app.region} · @{app.username}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelectedApplicationId(app.id);
                          setAdminScreen('application-details');
                        }}
                      >
                        مراجعة
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Audit Log */}
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#252A28]">أحدث العمليات الإدارية</h2>
                  <button
                    type="button"
                    onClick={() => setAdminScreen('audit-log')}
                    className="text-xs font-bold text-[#153D35] cursor-pointer"
                  >
                    السجل الكامل
                  </button>
                </div>
                <div className="divide-y divide-[#E4E7E2]">
                  {auditLogs.slice(0, 4).map((log) => (
                    <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div>
                        <span className="font-bold text-[#252A28]">{log.action}: </span>
                        <span className="text-[#153D35] font-semibold">{log.target}</span>
                        <div className="text-[11px] text-[#78827D] mt-0.5">{log.details}</div>
                      </div>
                      <span className="text-[11px] text-[#78827D] tabular-nums shrink-0">
                        {log.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        );
      
}
