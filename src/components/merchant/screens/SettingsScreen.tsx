import { Upload } from 'lucide-react';
import { validateStoreUsername } from '../../../utils/marketplace';
import { Button, TextInput } from '../../ui/DesignSystemKit';
import type { MerchantCtx } from '../useMerchantState';

export function renderSettings(ctx: MerchantCtx) {
  const {
    currentStore,
    settingsUsername,
    stores,
    settingsName,
    setSettingsName,
    settingsCover,
    setSettingsCover,
    setSettingsUsername,
    settingsPhone,
    setSettingsPhone,
    settingsHours,
    setSettingsHours,
    settingsDeliveryGaza,
    setSettingsDeliveryGaza,
    settingsMinOrder,
    setSettingsMinOrder,
    settingsFreeAbove,
    setSettingsFreeAbove,
    settingsPolicies,
    setSettingsPolicies,
    settingsNotif,
    setSettingsNotif,
    updateStoreSettings,
    handleImageFileSelect,
    uploadingImage,
    signOut,
  } = ctx;
  
    if (!currentStore) return null;
    const checkUsername = validateStoreUsername(settingsUsername, stores, currentStore.id);

    return (
      <div className="p-4 space-y-4 pb-24">
        <h1 className="text-base font-extrabold text-[#252A28]">إعدادات المتجر</h1>
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <TextInput
            label="اسم المتجر"
            value={settingsName}
            onChange={(e) => setSettingsName(e.target.value)}
          />
          <TextInput
            label="اسم المستخدم (Username)"
            dir="ltr"
            value={settingsUsername}
            onChange={(e) => setSettingsUsername(e.target.value)}
            error={checkUsername.valid ? undefined : checkUsername.error}
          />
          <TextInput
            label="رقم التواصل وواتساب"
            value={settingsPhone}
            onChange={(e) => setSettingsPhone(e.target.value)}
          />
          <div className="space-y-1.5">
            <span className="block text-[11px] font-bold text-[#252A28]">صورة غلاف المتجر</span>
            <p className="text-[10px] text-[#78827D]">تظهر في صفحة متجرك وفي إعلان البانر في الصفحة الرئيسية.</p>
            <label className="block rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] p-2 cursor-pointer">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                disabled={uploadingImage}
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  void handleImageFileSelect(
                    f,
                    'stores',
                    (url) => {
                      setSettingsCover(url);
                      updateStoreSettings(currentStore.id, { coverImage: url });
                    },
                    { aspect: 16 / 9, title: 'اضبط صورة الغلاف (عريضة)' }
                  );
                }}
              />
              {settingsCover ? (
                <img src={settingsCover} alt="معاينة الغلاف" className="w-full h-28 rounded-lg object-cover border border-[#E4E7E2]" />
              ) : (
                <span className="flex items-center justify-center gap-1.5 py-4 text-xs font-bold text-[#153D35]">
                  <Upload className="w-4 h-4" />
                  {uploadingImage ? 'جاري الرفع...' : 'رفع صورة غلاف'}
                </span>
              )}
            </label>
            {settingsCover && (
              <span className="block text-[10px] text-[#78827D]">{uploadingImage ? 'جاري الرفع...' : 'اضغط على الصورة لاختيار غلاف آخر، وسيُحفظ تلقائياً.'}</span>
            )}
          </div>
          <TextInput
            label="ساعات العمل"
            value={settingsHours}
            onChange={(e) => setSettingsHours(e.target.value)}
          />
          <TextInput
            label="رسوم التوصيل لمدينة غزة (₪)"
            type="number"
            value={settingsDeliveryGaza}
            onChange={(e) => setSettingsDeliveryGaza(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-2">
            <TextInput
              label="الحد الأدنى للطلب (₪، اختياري)"
              type="number"
              value={settingsMinOrder}
              onChange={(e) => setSettingsMinOrder(e.target.value)}
              placeholder="بدون حد"
            />
            <TextInput
              label="توصيل مجاني فوق (₪، اختياري)"
              type="number"
              value={settingsFreeAbove}
              onChange={(e) => setSettingsFreeAbove(e.target.value)}
              placeholder="غير مفعّل"
            />
          </div>
          <TextInput
            label="سياسات المتجر والاستبدال"
            value={settingsPolicies}
            onChange={(e) => setSettingsPolicies(e.target.value)}
          />
          <label className="flex items-center justify-between p-3 rounded-xl bg-[#F6F4EE] text-xs font-semibold cursor-pointer">
            <span>تفعيل إشعارات الطلبات الفورية</span>
            <input
              type="checkbox"
              checked={settingsNotif}
              onChange={(e) => setSettingsNotif(e.target.checked)}
            />
          </label>
          <Button
            variant="primary"
            className="w-full"
            disabled={!checkUsername.valid}
            onClick={() =>
              updateStoreSettings(currentStore.id, {
                name: settingsName,
                username: checkUsername.normalized,
                phone: settingsPhone,
                workingHours: settingsHours,
                policies: settingsPolicies,
                orderNotificationsEnabled: settingsNotif,
                deliveryFees: {
                  ...currentStore.deliveryFees,
                  'مدينة غزة': Number(settingsDeliveryGaza) || 0,
                },
                minOrderAmount: settingsMinOrder ? Number(settingsMinOrder) : null,
                freeDeliveryAbove: settingsFreeAbove ? Number(settingsFreeAbove) : null,
                coverImage: settingsCover,
              })
            }
          >
            حفظ الإعدادات
          </Button>
          <Button
            variant="outline"
            className="w-full text-[#B54747]"
            onClick={() => void signOut()}
          >
            تسجيل الخروج
          </Button>
        </div>
      </div>
    );
  
}
