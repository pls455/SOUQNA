import { ChevronLeft, Flag, Package, Store as StoreIcon, Plus, Trash2, User } from 'lucide-react';
import { GAZA_REGIONS } from '../../../data/seedData';
import { GazaRegion } from '../../../types/marketplace';
import { ORDER_STATUS_META } from '../../../utils/marketplace';
import { Button, EmptyState, ProductCard, SelectInput, StatusBadge, StoreCard, TextInput, PasswordInput } from '../../ui/DesignSystemKit';
import { TurnstileWidget } from '../../ui/TurnstileWidget';
import type { BuyerCtx } from '../useBuyerState';

export function renderAccount(ctx: BuyerCtx) {
  const {
    products,
    favorites,
    buyerAccount,
    authProfile,
    signOut,
    showToast,
    setBuyerScreen,
    setAuthMode,
    setAuthError,
    authMode,
    authName,
    setAuthName,
    authEmail,
    setAuthEmail,
    authPassword,
    setAuthPassword,
    authPassword2,
    setAuthPassword2,
    authPhone,
    setAuthPhone,
    authError,
    authBusy,
    submitBuyerAuth,
    setAccountTab,
    accountTab,
    orders,
    openOrderTracking,
    sponsoredCampaignFor,
    storeMap,
    toggleFavorite,
    openProductTracked,
    followedStoreIds,
    stores,
    openStore,
    newAddrText,
    addBuyerAddress,
    newAddrRegion,
    setNewAddrText,
    setNewAddrRegion,
    removeBuyerAddress,
    notificationPrefs,
    setNotificationPref,
    notifications,
    markNotificationRead,
    setWorkspace,
    setMerchantScreen,
  } = ctx;
  
    const favoriteProducts = products.filter((p) => favorites.includes(p.id));

    return (
      <div className="p-4 space-y-4 pb-24">
        <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E6EFEA] text-[#153D35] flex items-center justify-center font-bold text-lg">
                <User className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-sm font-extrabold text-[#252A28]">
                  {buyerAccount.signedIn ? buyerAccount.name : 'تصفح وشراء كضيف'}
                </h1>
                <p className="text-[11px] text-[#78827D]">
                  {buyerAccount.signedIn
                    ? buyerAccount.phone
                    : 'التسجيل اختياري — يمكنك الطلب والمتابعة دون إنشاء حساب.'}
                </p>
              </div>
            </div>
            {authProfile && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void signOut().then(() => showToast('تم تسجيل الخروج والعودة لوضع الضيف', 'info'));
                }}
              >
                تسجيل الخروج
              </Button>
            )}
          </div>
        </div>

        {/* Entry point for guest order tracking (order number + phone), so a
            guest on a new device can reach the tracking screen at all. */}
        <button
          type="button"
          onClick={() => setBuyerScreen('order-tracking')}
          className="w-full bg-white border border-[#E4E7E2] rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer text-right"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E6EFEA] text-[#153D35] flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-[#252A28]">تتبع طلبك</div>
              <div className="text-[11px] text-[#78827D]">برقم الطلب ورقم الهاتف، حتى بدون حساب.</div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-[#78827D]" />
        </button>

        <button
          type="button"
          onClick={() => setBuyerScreen('report-problem')}
          className="w-full bg-white border border-[#E4E7E2] rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer text-right"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E6EFEA] text-[#153D35] flex items-center justify-center">
              <Flag className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-extrabold text-[#252A28]">الإبلاغ عن مشكلة</div>
              <div className="text-[11px] text-[#78827D]">أخبر الإدارة عن أي مشكلة تواجهك في المنصة.</div>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-[#78827D]" />
        </button>

        {authProfile && authProfile.role === 'buyer' && (
          <button
            type="button"
            data-testid="apply-store-cta"
            onClick={() => {
              setMerchantScreen('auth');
              setWorkspace('merchant');
            }}
            className="w-full bg-[#153D35] text-white rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer text-right"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                <StoreIcon className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold">افتح متجرك في سوقنا</div>
                <div className="text-[11px] text-white/80">قدّم طلب إنشاء متجر من بوابة التاجر.</div>
              </div>
            </div>
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}

        {!authProfile && (
          <div className="bg-white border border-[#E4E7E2] rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-[11px]">
              {(
                [
                  { id: 'login', label: 'تسجيل الدخول' },
                  { id: 'signup', label: 'حساب جديد' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setAuthMode(m.id);
                    setAuthError('');
                  }}
                  className={`py-2 rounded-lg font-bold cursor-pointer ${
                    authMode === m.id ? 'bg-white text-[#153D35]' : 'text-[#78827D]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {authMode === 'signup' && (
              <input
                type="text"
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                placeholder="الاسم الكامل"
                className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] px-3 py-2.5 text-sm outline-none focus:border-[#153D35]"
              />
            )}
            <input
              type="email"
              dir="ltr"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="البريد الإلكتروني"
              className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] px-3 py-2.5 text-sm outline-none focus:border-[#153D35] text-left"
            />
            {authMode !== 'forgot' && <PasswordInput
              dir="ltr"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder="كلمة المرور"
              className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] px-3 py-2.5 text-sm outline-none focus:border-[#153D35] text-left"
            />}
            {authMode === 'signup' && (
              <PasswordInput
                dir="ltr"
                value={authPassword2}
                onChange={(e) => setAuthPassword2(e.target.value)}
                placeholder="تأكيد كلمة المرور"
                autoComplete="new-password"
                className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] px-3 py-2.5 text-sm outline-none focus:border-[#153D35] text-left"
              />
            )}
            {authMode === 'signup' && (
              <input
                type="tel"
                dir="ltr"
                value={authPhone}
                onChange={(e) => setAuthPhone(e.target.value)}
                placeholder="رقم الجوال (اختياري)"
                className="w-full rounded-xl border border-[#E4E7E2] bg-[#F6F4EE] px-3 py-2.5 text-sm outline-none focus:border-[#153D35] text-left"
              />
            )}
            {authMode === 'login' && (
              <button type="button" onClick={() => { setAuthMode('forgot'); setAuthError(''); }} className="text-xs font-bold text-[#153D35] underline cursor-pointer">
                نسيت كلمة المرور؟
              </button>
            )}
            {authMode === 'forgot' && (
              <button type="button" onClick={() => { setAuthMode('login'); setAuthError(''); }} className="text-xs font-bold text-[#153D35] underline cursor-pointer">
                العودة لتسجيل الدخول
              </button>
            )}
            {authMode === 'signup' ? <TurnstileWidget /> : null}
            {authError ? <p className={`text-xs font-bold ${authError.startsWith('إن كان') ? 'text-[#153D35]' : 'text-[#B54747]'}`}>{authError}</p> : null}
            <Button
              variant="primary"
              className="w-full"
              disabled={authBusy}
              onClick={() => void submitBuyerAuth()}
            >
              {authBusy ? 'جارٍ المعالجة...' : authMode === 'login' ? 'تسجيل الدخول' : authMode === 'forgot' ? 'إرسال رابط الاستعادة' : 'إنشاء الحساب'}
            </Button>
          </div>
        )}

        {/* Account tabs */}
        <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[#E4E7E2]/60 text-[11px]">
          {[
            { id: 'orders', label: 'الطلبات' },
            { id: 'favorites', label: 'المفضلة' },
            { id: 'followed', label: 'أتابعها' },
            { id: 'addresses', label: 'العناوين' },
            { id: 'notifications', label: 'الإشعارات' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAccountTab(t.id as typeof accountTab)}
              className={`py-2 rounded-lg font-bold cursor-pointer ${
                accountTab === t.id ? 'bg-white text-[#153D35]' : 'text-[#78827D]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {accountTab === 'orders' && (
          <div className="space-y-2.5">
            {orders.length === 0 && (
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">
                لا توجد طلبات بعد. عند إتمام أول طلب سيظهر هنا مع حالته.
              </div>
            )}
            {orders.map((ord) => (
              <button
                key={ord.id}
                type="button"
                onClick={() => openOrderTracking(ord.id)}
                className="w-full text-right bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2 cursor-pointer hover:border-[#153D35]/40"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#153D35] tabular-nums">
                    {ord.orderNumber}
                  </span>
                  <StatusBadge
                    tone={ORDER_STATUS_META[ord.status].tone}
                    label={ORDER_STATUS_META[ord.status].label}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-[#78827D]">
                  <span>{ord.storeName}</span>
                  <span className="font-bold text-[#252A28] tabular-nums">{ord.total} ₪</span>
                </div>
              </button>
            ))}
          </div>
        )}

        {accountTab === 'favorites' &&
          (favoriteProducts.length === 0 ? (
            <EmptyState
              title="قائمة المفضلة فارغة"
              description="اضغط على أيقونة القلب في أي منتج لحفظه هنا."
              actionLabel="استكشاف المنتجات"
              onAction={() => setBuyerScreen('home')}
            />
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {favoriteProducts.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  sponsored={Boolean(sponsoredCampaignFor(p))}
                  store={storeMap.get(p.storeId)}
                  isFavorite={true}
                  onToggleFavorite={() => toggleFavorite(p.id)}
                  onOpenProduct={() => openProductTracked(p.id)}
                />
              ))}
            </div>
          ))}

        {accountTab === 'followed' &&
          (followedStoreIds.length === 0 ? (
            <EmptyState
              title="لا تتابع أي متجر بعد"
              description="تابع المتاجر التي تعجبك ليصلك جديد منتجاتها وعروضها."
              actionLabel="استكشاف المتاجر"
              onAction={() => setBuyerScreen('home')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {followedStoreIds
                .map((id) => stores.find((st) => st.id === id))
                .filter((st): st is NonNullable<typeof st> => Boolean(st))
                .map((store) => (
                  <StoreCard key={`fol-${store.id}`} store={store} onOpenStore={() => openStore(store.id)} />
                ))}
            </div>
          ))}

        {accountTab === 'addresses' && (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newAddrText.trim()) return;
                addBuyerAddress(newAddrRegion, newAddrText);
                setNewAddrText('');
              }}
              className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2.5"
            >
              <div className="text-xs font-bold text-[#153D35]">إضافة عنوان جديد</div>
              <SelectInput
                label="المنطقة"
                value={newAddrRegion}
                onChange={(e) => setNewAddrRegion(e.target.value as GazaRegion)}
              >
                {GAZA_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </SelectInput>
              <TextInput
                label="العنوان التفصيلي"
                value={newAddrText}
                onChange={(e) => setNewAddrText(e.target.value)}
                placeholder="مثال: الرمال — قرب مفترق السرايا"
                required
              />
              <Button type="submit" variant="primary" size="sm" className="w-full">
                <Plus className="w-4 h-4" />
                حفظ العنوان
              </Button>
            </form>

            {buyerAccount.addresses.length === 0 ? (
              <EmptyState
                title="لا توجد عناوين محفوظة"
                description="أضف عنوانك المعتاد لتسريع إتمام الطلب لاحقاً."
              />
            ) : (
              <div className="space-y-2">
                {buyerAccount.addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 flex items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-bold text-[#153D35]">{addr.region}</div>
                      <div className="text-xs text-[#252A28] break-words">{addr.address}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeBuyerAddress(addr.id)}
                      className="w-8 h-8 rounded-xl border border-[#E4E7E2] text-[#B54747] flex items-center justify-center shrink-0 hover:bg-[#B54747]/10 cursor-pointer"
                      aria-label="حذف العنوان"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {accountTab === 'notifications' && (
          <div className="space-y-3">
            {buyerAccount.signedIn && (
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-3.5 space-y-2">
                <h3 className="text-xs font-extrabold text-[#252A28]">تفضيلات الإشعارات</h3>
                {(
                  [
                    ['orderUpdates', 'تحديثات الطلبات'],
                    ['newProducts', 'منتجات جديدة من متاجر أتابعها'],
                    ['offers', 'العروض والتخفيضات'],
                    ['priceDrops', 'انخفاض أسعار المفضلة'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-2 text-xs text-[#252A28] cursor-pointer">
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={notificationPrefs[key]}
                      onChange={(e) => setNotificationPref(key, e.target.checked)}
                      className="w-4 h-4 accent-[#153D35]"
                    />
                  </label>
                ))}
              </div>
            )}
            {!buyerAccount.signedIn ? (
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">
                سجّل الدخول لتصلك الإشعارات هنا.
              </div>
            ) : notifications.length === 0 ? (
              <div className="bg-white border border-[#E4E7E2] rounded-2xl p-6 text-center text-xs text-[#78827D]">
                لا توجد إشعارات بعد. ستصلك هنا تحديثات حالة طلباتك والعروض.
              </div>
            ) : (
              <div className="space-y-2">
                {notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => markNotificationRead(n.id)}
                    className={`w-full text-right rounded-2xl border p-3 space-y-1 cursor-pointer ${
                      n.readAt ? 'bg-white border-[#E4E7E2]' : 'bg-[#E6EFEA]/60 border-[#153D35]/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#252A28]">{n.title}</span>
                      {!n.readAt && <span className="w-2 h-2 rounded-full bg-[#2F7D58] shrink-0" />}
                    </div>
                    {n.body && <p className="text-[11px] text-[#78827D]">{n.body}</p>}
                    <span className="block text-[10px] text-[#A8B0AB] tabular-nums">
                      {n.createdAt.slice(0, 10)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-center gap-4 pt-2 text-[11px] text-[#78827D]">
          <a href="/terms" className="underline">شروط الاستخدام</a>
          <a href="/privacy" className="underline">سياسة الخصوصية</a>
        </div>
      </div>
    );
  
}
