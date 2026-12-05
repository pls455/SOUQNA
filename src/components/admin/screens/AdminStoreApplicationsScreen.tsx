import { Button, StatusBadge } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderAdminStoreApplications(ctx: AdminCtx) {
  const {
    applications,
    setSelectedApplicationId,
    setAdminScreen,
  } = ctx;
  
        return (
          <div className="space-y-4">
            <h1 className="text-xl font-extrabold text-[#252A28]">مراجعة طلبات إنشاء المتاجر</h1>
            <div className="bg-white border border-[#E4E7E2] rounded-2xl overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-[#F6F4EE] border-b border-[#E4E7E2] text-[#78827D]">
                  <tr>
                    <th className="py-3 px-4 font-bold">اسم المتجر</th>
                    <th className="py-3 px-4 font-bold">Username</th>
                    <th className="py-3 px-4 font-bold">المالك</th>
                    <th className="py-3 px-4 font-bold">المنطقة</th>
                    <th className="py-3 px-4 font-bold">الحالة</th>
                    <th className="py-3 px-4 font-bold">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7E2]">
                  {applications.map((app) => (
                    <tr key={app.id} className="hover:bg-[#F6F4EE]/50">
                      <td className="py-3 px-4 font-bold text-[#252A28]">{app.storeName}</td>
                      <td className="py-3 px-4 font-mono text-[#78827D]" dir="ltr">
                        @{app.username}
                      </td>
                      <td className="py-3 px-4">{app.ownerName}</td>
                      <td className="py-3 px-4">{app.region}</td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          tone={
                            app.status === 'approved'
                              ? 'success'
                              : app.status === 'rejected'
                              ? 'danger'
                              : app.status === 'needs_info'
                              ? 'warning'
                              : 'info'
                          }
                          label={
                            app.status === 'approved'
                              ? 'مقبول'
                              : app.status === 'rejected'
                              ? 'مرفوض'
                              : app.status === 'needs_info'
                              ? 'استكمال بيانات'
                              : 'قيد المراجعة'
                          }
                        />
                      </td>
                      <td className="py-3 px-4">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setSelectedApplicationId(app.id);
                            setAdminScreen('application-details');
                          }}
                        >
                          فحص المستندات
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      
}
