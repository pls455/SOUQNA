import { Plus } from 'lucide-react';
import { Button, EmptyState, ModalDialog, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import type { MerchantCtx } from '../useMerchantState';

export function renderStaff(ctx: MerchantCtx) {
  const {
    currentStore,
    planLimits,
    staff,
    setPayingPlanId,
    setPayRequest,
    setMerchantScreen,
    setStaffModalOpen,
    updateStaffPermissions,
    toggleStaffActive,
    confirmRemoveStaff,
    removeStaff,
    setConfirmRemoveStaff,
    staffActivity,
    staffModalOpen,
    staffForm,
    setStaffInviteLoading,
    inviteStaff,
    showToast,
    setStaffForm,
    staffInviteLoading,
  } = ctx;
  
    if (!currentStore) return null;
    const allowsStaff = planLimits.allowsStaff;
    const storeStaff = staff.filter((s) => s.storeId === currentStore.id);

    if (!allowsStaff) {
      return (
        <div className="p-4 space-y-4 pb-24">
          <h1 className="text-base font-extrabold text-[#252A28]">إدارة الموظفين والصلاحيات</h1>
          <EmptyState
            title="ميزة متاحة في خطة الأعمال (Business)"
            description="قم بالترقية إلى خطة Business لإضافة موظفين وتحديد صلاحيات المنتجات والطلبات ومتابعة سجل النشاط."
            actionLabel="الترقية الآن لخطة Business"
            onAction={() => {
              setPayingPlanId('business');
              setPayRequest(null);
              setMerchantScreen('subscriptions');
            }}
          />
        </div>
      );
    }

    const PERMS = [
      { key: 'manageProducts', label: 'المنتجات' },
      { key: 'manageOrders', label: 'الطلبات' },
      { key: 'viewAnalytics', label: 'الإحصائيات' },
    ] as const;

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-extrabold text-[#252A28]">فريق العمل والصلاحيات</h1>
          <Button variant="primary" size="sm" onClick={() => setStaffModalOpen(true)}>
            <Plus className="w-4 h-4" />
            إضافة موظف
          </Button>
        </div>

        {storeStaff.length === 0 && (
          <EmptyState title="لا يوجد موظفون بعد" description="أضف موظفاً وسنرسل له دعوة بالبريد ليدخل بصلاحيات محددة." />
        )}

        <div className="space-y-2.5">
          {storeStaff.map((m) => (
            <div key={m.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-[#252A28]">{m.name}</div>
                  <div className="text-[11px] text-[#78827D]">
                    {m.role} · <bdi dir="ltr">{m.email}</bdi>
                  </div>
                  <div className="text-[11px] text-[#78827D]">آخر نشاط: {m.lastActivity}</div>
                </div>
                <StatusBadge
                  tone={m.active ? 'success' : 'danger'}
                  label={m.active ? 'مفعل' : 'معطل'}
                />
              </div>
              <div className="pt-2 border-t border-[#E4E7E2] space-y-2">
                <div className="text-[11px] font-bold text-[#252A28]">الصلاحيات (تُطبَّق من قاعدة البيانات):</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#252A28]">
                  {PERMS.map((perm) => (
                    <label key={perm.key} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={m.permissions[perm.key]}
                        onChange={(e) =>
                          updateStaffPermissions(m.id, { ...m.permissions, [perm.key]: e.target.checked })
                        }
                      />
                      {perm.label}
                    </label>
                  ))}
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <button
                    type="button"
                    onClick={() => toggleStaffActive(m.id)}
                    className="font-bold text-[#153D35] underline cursor-pointer"
                  >
                    {m.active ? 'تعطيل الوصول' : 'إعادة التفعيل'}
                  </button>
                  {confirmRemoveStaff === m.id ? (
                    <span className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          removeStaff(m.id);
                          setConfirmRemoveStaff(null);
                        }}
                        className="font-bold text-[#B3261E] cursor-pointer"
                      >
                        تأكيد الحذف
                      </button>
                      <button type="button" onClick={() => setConfirmRemoveStaff(null)} className="text-[#78827D] cursor-pointer">
                        إلغاء
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveStaff(m.id)}
                      className="font-bold text-[#B3261E] cursor-pointer"
                    >
                      حذف
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-2">
          <h2 className="text-xs font-bold text-[#252A28]">سجل نشاط الموظفين</h2>
          {staffActivity.length === 0 && <p className="text-xs text-[#78827D]">لا يوجد نشاط مسجل بعد.</p>}
          <div className="space-y-2 text-xs">
            {staffActivity.map((act) => (
              <div key={act.id} className="flex justify-between gap-2 text-[#78827D]">
                <span>
                  <strong className="text-[#252A28]">{act.staffName}:</strong> {act.action}
                </span>
                <span className="tabular-nums shrink-0">{act.timestamp}</span>
              </div>
            ))}
          </div>
        </div>

        <ModalDialog
          open={staffModalOpen}
          title="إضافة موظف جديد"
          onClose={() => setStaffModalOpen(false)}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!staffForm.name.trim() || !staffForm.email.trim()) return;
              setStaffInviteLoading(true);
              const err = await inviteStaff({
                storeId: currentStore.id,
                name: staffForm.name.trim(),
                email: staffForm.email.trim(),
                role: staffForm.role,
                permissions: {
                  manageProducts: staffForm.manageProducts,
                  manageOrders: staffForm.manageOrders,
                  viewAnalytics: staffForm.viewAnalytics,
                },
              });
              setStaffInviteLoading(false);
              if (err) {
                showToast(err, 'danger');
                return;
              }
              setStaffModalOpen(false);
            }}
            className="space-y-3"
          >
            <TextInput
              label="اسم الموظف"
              value={staffForm.name}
              onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
              required
            />
            <TextInput
              label="البريد الإلكتروني"
              type="email"
              value={staffForm.email}
              onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
              required
            />
            <TextInput
              label="المسمى الوظيفي"
              value={staffForm.role}
              onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
            />
            <div className="space-y-1.5 text-xs">
              <div className="font-bold text-[#252A28]">الصلاحيات:</div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={staffForm.manageProducts}
                  onChange={(e) =>
                    setStaffForm({ ...staffForm, manageProducts: e.target.checked })
                  }
                />
                إدارة المنتجات
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={staffForm.manageOrders}
                  onChange={(e) =>
                    setStaffForm({ ...staffForm, manageOrders: e.target.checked })
                  }
                />
                إدارة الطلبات
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={staffForm.viewAnalytics}
                  onChange={(e) =>
                    setStaffForm({ ...staffForm, viewAnalytics: e.target.checked })
                  }
                />
                عرض الإحصائيات
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={() => setStaffModalOpen(false)}>
                إلغاء
              </Button>
              <Button variant="primary" type="submit" disabled={staffInviteLoading}>
                {staffInviteLoading ? 'جارٍ إرسال الدعوة...' : 'إرسال دعوة الموظف'}
              </Button>
            </div>
          </form>
        </ModalDialog>
      </div>
    );
  
}
