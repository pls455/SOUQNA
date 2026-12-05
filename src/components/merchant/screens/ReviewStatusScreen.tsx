import { Button, EmptyState, StatusBadge } from '../../ui/DesignSystemKit';
import type { MerchantCtx } from '../useMerchantState';

export function renderReviewStatus(ctx: MerchantCtx) {
  const {
    applications,
    latestSubmittedAppId,
    setMerchantScreen,
    authProfile,
    setLatestSubmittedAppId,
  } = ctx;
  
    const selectedApp =
      applications.find((a) => a.id === latestSubmittedAppId) || applications[0];
    if (!selectedApp) {
      return (
        <div className="p-4 pb-24">
          <EmptyState title="لا يوجد طلب بعد" description="قدّم طلب إنشاء متجر أولاً." />
        </div>
      );
    }

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-extrabold text-[#252A28]">حالة مراجعة طلب المتجر</h1>
          <Button variant="outline" size="sm" onClick={() => setMerchantScreen('auth')}>
            تقديم طلب جديد
          </Button>
        </div>

        {authProfile?.email && (
          <div className="bg-[#E6EFEA] border border-[#2F7D58]/20 rounded-xl p-3 text-xs font-semibold text-[#153D35]">
            الطلب مرتبط بحساب: <span dir="ltr">{authProfile.email}</span> — سجّل دخول التاجر بنفس هذا البريد.
          </div>
        )}

        {/* Switch between existing application states */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {applications.map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => setLatestSubmittedAppId(app.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                selectedApp?.id === app.id
                  ? 'bg-[#153D35] text-white border-[#153D35]'
                  : 'bg-white text-[#252A28] border-[#E4E7E2]'
              }`}
            >
              {app.storeName}
            </button>
          ))}
        </div>

        {selectedApp && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-[#252A28]">{selectedApp.storeName}</h2>
                <div className="text-xs text-[#78827D]" dir="ltr">
                  @{selectedApp.username}
                </div>
              </div>
              <StatusBadge
                tone={
                  selectedApp.status === 'approved'
                    ? 'success'
                    : selectedApp.status === 'rejected'
                    ? 'danger'
                    : selectedApp.status === 'needs_info'
                    ? 'warning'
                    : 'info'
                }
                label={
                  selectedApp.status === 'approved'
                    ? 'الطلب مقبول'
                    : selectedApp.status === 'rejected'
                    ? 'الطلب مرفوض'
                    : selectedApp.status === 'needs_info'
                    ? 'طلب استكمال البيانات'
                    : 'قيد المراجعة'
                }
              />
            </div>

            {selectedApp.status === 'pending' && (
              <div className="bg-[#153D35]/5 border border-[#153D35]/20 rounded-xl p-3.5 text-xs text-[#252A28] space-y-1">
                <div className="font-bold text-[#153D35]">طلبك قيد المراجعة من فريق إدارة سوقنا</div>
                <p className="text-[#78827D]">
                  سنراجع بيانات متجرك (@{selectedApp.username}) ونرد عليك قريباً. متجرك غير ظاهر للزبائن حتى الموافقة.
                </p>
              </div>
            )}

            {selectedApp.status === 'approved' && (
              <div className="bg-[#E6EFEA] border border-[#2F7D58]/20 rounded-xl p-3.5 text-xs text-[#153D35] space-y-2">
                <div className="font-bold">تهانينا! تم اعتماد متجرك ويمكنك البدء بإضافة المنتجات.</div>
                <Button variant="primary" size="sm" onClick={() => setMerchantScreen('dashboard')}>
                  الدخول إلى لوحة التاجر
                </Button>
              </div>
            )}

            {selectedApp.status === 'rejected' && (
              <div className="bg-[#B54747]/10 border border-[#B54747]/30 rounded-xl p-3.5 text-xs space-y-2">
                <div className="font-bold text-[#B54747]">سبب الرفض:</div>
                <p className="text-[#252A28]">{selectedApp.rejectionReason}</p>
                <Button variant="outline" size="sm" onClick={() => setMerchantScreen('auth')}>
                  تعديل وإعادة التقديم
                </Button>
              </div>
            )}

            {selectedApp.status === 'needs_info' && (
              <div className="bg-[#D5A64A]/15 border border-[#D5A64A]/40 rounded-xl p-3.5 text-xs space-y-2">
                <div className="font-bold text-[#7a5812]">مطلوب استكمال البيانات التالية:</div>
                <p className="text-[#252A28]">{selectedApp.infoRequestNote}</p>
                <Button variant="primary" size="sm" onClick={() => setMerchantScreen('auth')}>
                  استكمال البيانات الآن
                </Button>
              </div>
            )}

            <div className="pt-2 border-t border-[#E4E7E2] text-xs space-y-1 text-[#78827D]">
              <div>المالك: {selectedApp.ownerName}</div>
              <div>المنطقة: {selectedApp.region}</div>
            </div>
          </div>
        )}
      </div>
    );
  
}
