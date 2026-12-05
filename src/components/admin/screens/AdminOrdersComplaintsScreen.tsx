import { ORDER_STATUS_META } from '../../../utils/marketplace';
import { Button, StatusBadge } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderAdminOrdersComplaints(ctx: AdminCtx) {
  const {
    complaints,
    updateComplaintStatus,
    orders,
  } = ctx;
  

        return (
          <div className="space-y-6">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة الطلبات والشكاوى</h1>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-[#153D35]">الشكاوى المفتوحة والمحلولة</h2>
              {complaints.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-xl bg-[#F6F4EE] flex items-center justify-between gap-3 flex-wrap text-xs"
                >
                  <div>
                    <div className="font-bold text-[#252A28]">
                      {c.orderNumber} · {c.storeName} ({c.customerName})
                    </div>
                    <p className="text-[#78827D] mt-0.5">{c.subject}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      tone={c.status === 'resolved' ? 'success' : c.status === 'investigating' ? 'warning' : 'danger'}
                      label={c.status === 'resolved' ? 'تم الحل' : c.status === 'investigating' ? 'قيد المتابعة' : 'مفتوحة'}
                    />
                    {c.status !== 'resolved' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => updateComplaintStatus(c.id, 'resolved')}
                      >
                        إغلاق الشكوى
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#F6F4EE] border-b border-[#E4E7E2] text-[#78827D]">
                  <tr>
                    <th className="py-3 px-4">رقم الطلب</th>
                    <th className="py-3 px-4">المتجر</th>
                    <th className="py-3 px-4">المشتري</th>
                    <th className="py-3 px-4">القناة</th>
                    <th className="py-3 px-4">الإجمالي</th>
                    <th className="py-3 px-4">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7E2]">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3 px-4 font-bold tabular-nums">{o.orderNumber}</td>
                      <td className="py-3 px-4">{o.storeName}</td>
                      <td className="py-3 px-4">{o.customerName}</td>
                      <td className="py-3 px-4">{o.channel === 'whatsapp' ? 'واتساب' : 'المنصة'}</td>
                      <td className="py-3 px-4 font-bold tabular-nums">{o.total} ₪</td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          tone={ORDER_STATUS_META[o.status].tone}
                          label={ORDER_STATUS_META[o.status].label}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );

}
