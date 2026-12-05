import { CheckCircle2, FileText } from 'lucide-react';
import { Button, EmptyState, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderAdminApplicationDetails(ctx: AdminCtx) {
  const {
    applications,
    selectedApplicationId,
    setAdminScreen,
    verifyOnApprove,
    setVerifyOnApprove,
    decisionNote,
    setDecisionNote,
    reviewStoreApplication,
    showToast,
  } = ctx;
  
        const app = applications.find((a) => a.id === selectedApplicationId) || applications[0];
        if (!app) return <EmptyState title="لا توجد طلبات" description="لم يتم اختيار طلب متجر." />;

        return (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h1 className="text-xl font-extrabold text-[#252A28]">تفاصيل طلب المتجر والمستندات</h1>
                <p className="text-xs text-[#78827D]">
                  مراجعة إثبات النشاط التجاري قبل اعتماد المتجر أو منحه شارة التوثيق
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setAdminScreen('store-applications')}>
                العودة لقائمة الطلبات
              </Button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E4E7E2]">
                  <div>
                    <h2 className="text-base font-extrabold text-[#252A28]">{app.storeName}</h2>
                    <div className="text-xs text-[#78827D]" dir="ltr">
                      @{app.username}
                    </div>
                  </div>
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
                        ? 'مطلوب استكمال'
                        : 'قيد المراجعة'
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[#78827D]">اسم المالك: </span>
                    <strong className="text-[#252A28]">{app.ownerName}</strong>
                  </div>
                  <div>
                    <span className="text-[#78827D]">المنطقة: </span>
                    <strong className="text-[#252A28]">{app.region}</strong>
                  </div>
                  <div>
                    <span className="text-[#78827D]">البريد: </span>
                    <strong className="text-[#252A28]">{app.email}</strong>
                  </div>
                  <div>
                    <span className="text-[#78827D]">الهاتف / واتساب: </span>
                    <strong className="text-[#252A28] tabular-nums">{app.phone}</strong>
                  </div>
                </div>

                <div className="bg-[#F6F4EE] rounded-xl p-3.5 text-xs space-y-1">
                  <div className="font-bold text-[#252A28]">وصف النشاط:</div>
                  <p className="text-[#78827D]">{app.description}</p>
                </div>

                <div className="border border-[#E4E7E2] rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#153D35]">
                      <FileText className="w-4 h-4" />
                      <span>مستند إثبات المشروع: {app.proofDocumentName}</span>
                    </div>
                    <StatusBadge tone="info" label={app.proofDocumentUrl ? 'مرفق للمعاينة' : 'بدون مرفق'} />
                  </div>
                  {app.proofDocumentUrl && (
                    <a href={app.proofDocumentUrl} target="_blank" rel="noreferrer" className="block">
                      <img
                        src={app.proofDocumentUrl}
                        alt="مستند إثبات المشروع"
                        className="w-full max-h-64 object-contain rounded-lg border border-[#E4E7E2] bg-[#F6F4EE]"
                      />
                    </a>
                  )}
                  {(app.logoUrl || app.coverUrl) && (
                    <div className="flex items-center gap-3 pt-1">
                      {app.logoUrl && (
                        <img src={app.logoUrl} alt="شعار المتجر" className="w-14 h-14 rounded-lg object-cover border border-[#E4E7E2]" />
                      )}
                      {app.coverUrl && (
                        <img src={app.coverUrl} alt="غلاف المتجر" className="h-14 rounded-lg object-cover border border-[#E4E7E2]" />
                      )}
                    </div>
                  )}
                  <p className="text-xs text-[#78827D]">{app.proofSummary}</p>
                </div>
              </div>

              {/* Decision Panel */}
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-[#252A28]">قرار المراجعة</h2>

                <label className="flex items-center gap-2 p-3 rounded-xl bg-[#E6EFEA] text-xs font-bold text-[#153D35] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifyOnApprove}
                    onChange={(e) => setVerifyOnApprove(e.target.checked)}
                  />
                  <span>منح شارة "متجر موثق" عند الاعتماد</span>
                </label>

                <TextInput
                  label="ملاحظة / سبب الرفض أو الاستكمال"
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder="اكتب السبب عند الرفض أو طلب الاستكمال..."
                />

                <div className="space-y-2 pt-2">
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() =>
                      reviewStoreApplication(app.id, 'approved', {
                        verifyStore: verifyOnApprove,
                      })
                    }
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    اعتماد المتجر
                  </Button>
                  <Button
                    variant="gold"
                    className="w-full"
                    onClick={() => {
                      if (!decisionNote.trim()) {
                        showToast('اكتب ما المطلوب من صاحب المتجر قبل الإرسال', 'danger');
                        return;
                      }
                      reviewStoreApplication(app.id, 'needs_info', { reason: decisionNote.trim() });
                    }}
                  >
                    طلب استكمال البيانات
                  </Button>
                  <Button
                    variant="danger"
                    className="w-full"
                    onClick={() => {
                      if (!decisionNote.trim()) {
                        showToast('اكتب سبب الرفض أولاً، سيصل لصاحب الطلب', 'danger');
                        return;
                      }
                      if (!window.confirm(`رفض طلب متجر "${app.storeName}"؟\n\nالسبب: ${decisionNote.trim()}\n\nسيصل السبب لصاحب الطلب بالبريد.`)) return;
                      reviewStoreApplication(app.id, 'rejected', { reason: decisionNote.trim() });
                    }}
                  >
                    رفض الطلب
                  </Button>
                </div>
              </div>
            </div>
          </div>
        );
      
}
