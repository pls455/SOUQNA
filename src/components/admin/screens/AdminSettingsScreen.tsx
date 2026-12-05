import { Cloud, Database, ImagePlus, RotateCcw } from 'lucide-react';
import { setAdminPermission } from '../../../services/supabaseRepository';
import { Button, ModalDialog, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import { uploadMediaImage } from '../../../services/cloudflareMedia';
import type { AdminCtx } from '../useAdminState';

export function renderAdminSettings(ctx: AdminCtx) {
  const {
    authProfile,
    adminTeam,
    showToast,
    setAdminTeam,
    integrationsStatus,
    settingsDraft,
    setSettingsDraft,
    updatePlatformSettings,
    heroUploading,
    setHeroUploading,
    setResetConfirmOpen,
    resetConfirmOpen,
    resetDemoData,
  } = ctx;
  

        return (
          <div className="space-y-5 max-w-2xl">
            <h1 className="text-xl font-extrabold text-[#252A28]">إعدادات المنصة والربط السحابي</h1>

            {authProfile?.role === 'platform_owner' && (
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-[#153D35]">صلاحيات فريق الإدارة</h2>
                <p className="text-[11px] text-[#78827D]">
                  أنت المالك وتملك كل الصلاحيات دائماً. عطّل ما تشاء عن أي مشرف آخر؛ ما لم تُعطّله يبقى مسموحاً.
                </p>
                {!adminTeam ? (
                  <p className="text-xs text-[#78827D]">جارٍ تحميل الفريق...</p>
                ) : (
                  adminTeam
                    .filter((m) => m.role !== 'platform_owner')
                    .map((m) => (
                      <div key={m.userId} className="border border-[#E4E7E2] rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#252A28]">{m.fullName || m.email}</span>
                          <StatusBadge tone="info" label={m.role === 'platform_admin' ? 'مشرف' : 'موظف إدارة'} />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {([
                            ['view_reports', 'عرض التقارير'],
                            ['manage_stores', 'إدارة المتاجر'],
                            ['manage_users', 'إدارة المستخدمين'],
                            ['manage_payments', 'إدارة المدفوعات'],
                            ['manage_settings', 'إدارة الإعدادات'],
                          ] as const).map(([key, label]) => {
                            const allowed = m.permissions[key] !== false;
                            return (
                              <label key={key} className="flex items-center justify-between text-[11px] font-semibold bg-[#F6F4EE] rounded-lg px-2.5 py-1.5 cursor-pointer">
                                <span>{label}</span>
                                <input
                                  type="checkbox"
                                  checked={allowed}
                                  onChange={(e) => {
                                    const v = e.target.checked;
                                    void setAdminPermission(m.userId, key, v).then((ok) => {
                                      if (!ok) {
                                        showToast('تعذر حفظ الصلاحية', 'danger');
                                        return;
                                      }
                                      setAdminTeam((prev) =>
                                        (prev || []).map((x) =>
                                          x.userId === m.userId
                                            ? { ...x, permissions: { ...x.permissions, [key]: v } }
                                            : x
                                        )
                                      );
                                      showToast('حُدّثت الصلاحية', 'success');
                                    });
                                  }}
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))
                )}
              </div>
            )}

            {/* Supabase & Cloudflare R2 Readiness Panel */}
            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-[#153D35]">حالة الربط الإنتاجي</h2>
                <StatusBadge
                  tone={
                    integrationsStatus.supabaseConfigured && integrationsStatus.cloudflareR2Configured
                      ? 'success'
                      : 'warning'
                  }
                  label={
                    integrationsStatus.supabaseConfigured && integrationsStatus.cloudflareR2Configured
                      ? 'متصل بالكامل'
                      : 'جاهز للربط عبر المفاتيح'
                  }
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#252A28] inline-flex items-center gap-1.5">
                      <Database className="w-4 h-4 text-[#153D35]" />
                      Supabase (البيانات والمستخدمون)
                    </span>
                    <StatusBadge
                      tone={integrationsStatus.supabaseConfigured ? 'success' : 'neutral'}
                      label={integrationsStatus.supabaseConfigured ? 'متصل' : 'بانتظار الإعداد'}
                    />
                  </div>
                  <p className="text-[11px] text-[#78827D] leading-relaxed">
                    {integrationsStatus.supabaseConfigured
                      ? 'قاعدة البيانات متصلة، وتُحفظ التغييرات فيها مباشرة مع سياسات الوصول (RLS).'
                      : 'مخطط الجداول وسياسات RLS جاهزة للتفعيل فور إضافة عنوان المشروع ومفتاح الوصول العام.'}
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#252A28] inline-flex items-center gap-1.5">
                      <Cloud className="w-4 h-4 text-[#153D35]" />
                      Cloudflare R2 (تخزين الصور)
                    </span>
                    <StatusBadge
                      tone={integrationsStatus.cloudflareR2Configured ? 'success' : 'neutral'}
                      label={integrationsStatus.cloudflareR2Configured ? 'متصل' : 'بانتظار الإعداد'}
                    />
                  </div>
                  <p className="text-[11px] text-[#78827D] leading-relaxed">
                    نقطة الرفع الخادومية الآمنة والتوقيع المباشر جاهزان للعمل مع حاوية R2 العامة.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-4">
              <TextInput
                label="اسم المنصة"
                value={settingsDraft.platformName}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, platformName: e.target.value })
                }
              />
              <TextInput
                label="واتساب الدعم الفني"
                value={settingsDraft.supportWhatsapp}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, supportWhatsapp: e.target.value })
                }
              />
              <TextInput
                label="ملخص شروط المشتري والدفع"
                value={settingsDraft.buyerTermsSummary}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, buyerTermsSummary: e.target.value })
                }
              />
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#F6F4EE] text-xs font-semibold cursor-pointer">
                <span>السماح بالشراء كضيف دون إنشاء حساب</span>
                <input
                  type="checkbox"
                  checked={settingsDraft.guestCheckoutEnabled}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      guestCheckoutEnabled: e.target.checked,
                    })
                  }
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-[#F6F4EE] text-xs font-semibold cursor-pointer">
                <span>تفعيل وضع الصيانة</span>
                <input
                  type="checkbox"
                  checked={settingsDraft.maintenanceMode}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      maintenanceMode: e.target.checked,
                    })
                  }
                />
              </label>
              <Button variant="primary" onClick={() => updatePlatformSettings(settingsDraft)}>
                حفظ إعدادات المنصة
              </Button>
            </div>

            <div className="bg-white border border-[#E4E7E2] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-[#153D35]">واجهة الصفحة الرئيسية (الهيرو)</h2>
                <StatusBadge tone="info" label="يظهر لكل الزوار" />
              </div>
              <TextInput
                label="الشريط العلوي الصغير"
                value={settingsDraft.heroBadge}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, heroBadge: e.target.value })}
              />
              <TextInput
                label="العنوان الرئيسي"
                value={settingsDraft.heroTitle}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, heroTitle: e.target.value })}
              />
              <TextInput
                label="النص التعريفي"
                value={settingsDraft.heroSubtitle}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, heroSubtitle: e.target.value })}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TextInput
                  label="زر أول (ذهبي)"
                  value={settingsDraft.heroPrimaryLabel}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, heroPrimaryLabel: e.target.value })
                  }
                />
                <TextInput
                  label="زر ثانٍ (شفاف)"
                  value={settingsDraft.heroSecondaryLabel}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, heroSecondaryLabel: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <span className="text-xs font-bold text-[#252A28]">صورة الخلفية (اختياري)</span>
                {settingsDraft.heroImageUrl ? (
                  <div className="relative rounded-xl overflow-hidden border border-[#E4E7E2]">
                    <img
                      src={settingsDraft.heroImageUrl}
                      alt="صورة الهيرو"
                      className="w-full h-36 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setSettingsDraft({ ...settingsDraft, heroImageUrl: '' })}
                      className="absolute top-2 left-2 px-2.5 py-1 rounded-lg bg-black/55 text-white text-[11px] font-bold cursor-pointer"
                    >
                      إزالة الصورة
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#78827D]">
                    بدون صورة يظهر التدرج الأخضر الافتراضي.
                  </p>
                )}
                <label
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#153D35]/30 text-xs font-bold text-[#153D35] cursor-pointer hover:bg-[#153D35]/5 ${
                    heroUploading ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <ImagePlus className="w-4 h-4" />
                  {heroUploading ? 'جاري الرفع...' : 'رفع صورة للهيرو'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setHeroUploading(true);
                      const result = await uploadMediaImage(file, 'site');
                      setHeroUploading(false);
                      if (result.ok && result.url) {
                        setSettingsDraft((prev) => ({ ...prev, heroImageUrl: result.url! }));
                        showToast('تم رفع الصورة، اضغط حفظ لتثبيتها', 'success');
                      } else {
                        showToast(result.error || 'تعذر رفع الصورة', 'danger');
                      }
                    }}
                  />
                </label>
              </div>
              <Button variant="primary" onClick={() => updatePlatformSettings(settingsDraft)}>
                حفظ واجهة الهيرو
              </Button>
            </div>

            {!integrationsStatus.supabaseConfigured && (
            <div className="bg-white border border-[#B54747]/30 rounded-2xl p-5 flex items-center justify-between gap-4 flex-wrap">
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-[#B54747]">استعادة بيانات العرض الافتراضية</h2>
                <p className="text-xs text-[#78827D]">
                  وضع تجريبي: تُحفظ التغييرات محلياً في المتصفح لأن قاعدة البيانات غير متصلة. يمكنك إعادة ضبط البيانات في أي وقت.
                </p>
              </div>
              <Button variant="danger" size="sm" onClick={() => setResetConfirmOpen(true)}>
                <RotateCcw className="w-3.5 h-3.5" />
                استعادة البيانات الافتراضية
              </Button>
            </div>
            )}

            <ModalDialog
              open={resetConfirmOpen}
              title="تأكيد استعادة البيانات الافتراضية"
              onClose={() => setResetConfirmOpen(false)}
              footer={
                <>
                  <Button variant="ghost" size="sm" onClick={() => setResetConfirmOpen(false)}>
                    تراجع
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      resetDemoData();
                      setResetConfirmOpen(false);
                    }}
                  >
                    نعم، استعادة البيانات
                  </Button>
                </>
              }
            >
              <p className="text-xs text-[#252A28]">
                سيؤدي هذا الإجراء إلى مسح التعديلات المحفوظة محلياً واسترجاع المتاجر والمنتجات والطلبات الأولية.
              </p>
            </ModalDialog>
          </div>
        );

}
