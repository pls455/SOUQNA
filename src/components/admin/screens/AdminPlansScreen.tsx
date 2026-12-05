import { Pencil } from 'lucide-react';
import { formatMaxProducts, yearlyPrice, yearlySaving } from '../../../utils/marketplace';
import { Button, ModalDialog, TextInput } from '../../ui/DesignSystemKit';
import type { AdminCtx } from '../useAdminState';

export function renderAdminPlans(ctx: AdminCtx) {
  const {
    plans,
    platformSettings,
    stores,
    setEditingPlan,
    graceDraft,
    setGraceDraft,
    discountDraft,
    setDiscountDraft,
    updatePlatformSettings,
    editingPlan,
    updatePlan,
  } = ctx;
  

        return (
          <div className="space-y-5">
            <h1 className="text-xl font-extrabold text-[#252A28]">إدارة الباقات والاشتراكات</h1>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map((pl) => (
                <div key={pl.id} className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold text-[#252A28]">{pl.name}</h2>
                      <span className="text-base font-extrabold text-[#153D35] tabular-nums">
                        {pl.monthlyPrice === 0 ? 'مجاني' : `${pl.monthlyPrice} ₪/شهر`}
                      </span>
                    </div>
                    {pl.monthlyPrice > 0 && (
                      <div className="text-[11px] font-bold text-[#2F7D58] tabular-nums">
                        سنوياً: {yearlyPrice(pl.monthlyPrice, platformSettings.yearlyDiscountPercent).toFixed(2)} ₪ (توفير {yearlySaving(pl.monthlyPrice, platformSettings.yearlyDiscountPercent).toFixed(2)} ₪)
                      </div>
                    )}
                    <p className="text-xs text-[#78827D]">{pl.subtitle}</p>
                    <div className="text-xs font-semibold text-[#252A28] pt-2 border-t border-[#E4E7E2]">
                      الحد الأقصى للمنتجات: {formatMaxProducts(pl.maxProducts)}
                    </div>
                    <div className="text-xs font-semibold text-[#252A28] tabular-nums">
                      ساعات الإبراز الشهرية: {pl.featuredHoursMonthly ?? 0}
                    </div>
                    <div className="text-xs text-[#78827D] tabular-nums">
                      المتاجر المشتركة حالياً: {stores.filter((s) => s.plan === pl.id).length}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() =>
                      setEditingPlan({
                        id: pl.id,
                        name: pl.name,
                        monthlyPrice: String(pl.monthlyPrice),
                        maxProducts: String(pl.maxProducts),
                        featuredHoursMonthly: String(pl.featuredHoursMonthly ?? 0),
                        subtitle: pl.subtitle,
                      })
                    }
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    تعديل الباقة
                  </Button>
                </div>
              ))}
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#252A28]">قواعد الاشتراك</h2>
              <div className="grid grid-cols-2 gap-3">
                <TextInput
                  label="مهلة السماح بعد الانتهاء (أيام)"
                  type="number"
                  min={0}
                  max={60}
                  value={graceDraft}
                  onChange={(e) => setGraceDraft(e.target.value)}
                />
                <TextInput
                  label="خصم الاشتراك السنوي (%)"
                  type="number"
                  min={0}
                  max={90}
                  value={discountDraft}
                  onChange={(e) => setDiscountDraft(e.target.value)}
                />
              </div>
              <p className="text-[11px] text-[#78827D] leading-relaxed">
                المهلة: أيام بعد انتهاء الاشتراك قبل العودة للباقة المجانية (المنتجات لا تُحذف). الخصم: يطبّق على السعر السنوي لكل الباقات.
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  updatePlatformSettings({
                    ...platformSettings,
                    subscriptionGraceDays: Math.min(60, Math.max(0, Math.round(Number(graceDraft) || 0))),
                    yearlyDiscountPercent: Math.min(90, Math.max(0, Math.round(Number(discountDraft) || 0))),
                  })
                }
              >
                حفظ قواعد الاشتراك
              </Button>
            </div>

            <ModalDialog
              open={Boolean(editingPlan)}
              title={`تعديل باقة ${editingPlan?.name || ''}`}
              onClose={() => setEditingPlan(null)}
            >
              {editingPlan && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updatePlan(editingPlan.id, {
                      monthlyPrice: Math.max(0, Number(editingPlan.monthlyPrice) || 0),
                      maxProducts: Math.max(1, Number(editingPlan.maxProducts) || 10),
                      featuredHoursMonthly: Math.max(0, Number(editingPlan.featuredHoursMonthly) || 0),
                      subtitle: editingPlan.subtitle.trim() || undefined,
                    });
                    setEditingPlan(null);
                  }}
                  className="space-y-3"
                >
                  <TextInput
                    label="السعر الشهري (₪)"
                    type="number"
                    value={editingPlan.monthlyPrice}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, monthlyPrice: e.target.value })
                    }
                    required
                  />
                  <TextInput
                    label="الحد الأقصى للمنتجات (999 = غير محدود)"
                    type="number"
                    value={editingPlan.maxProducts}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, maxProducts: e.target.value })
                    }
                    required
                  />
                  <TextInput
                    label="ساعات الإبراز الشهرية (0 = غير متاح)"
                    type="number"
                    value={editingPlan.featuredHoursMonthly}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, featuredHoursMonthly: e.target.value })
                    }
                    required
                  />
                  <TextInput
                    label="وصف الباقة المختصر"
                    value={editingPlan.subtitle}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, subtitle: e.target.value })
                    }
                  />
                  <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={() => setEditingPlan(null)}>
                      إلغاء
                    </Button>
                    <Button type="submit" variant="primary">
                      حفظ التعديلات
                    </Button>
                  </div>
                </form>
              )}
            </ModalDialog>
          </div>
        );

}
