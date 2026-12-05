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
