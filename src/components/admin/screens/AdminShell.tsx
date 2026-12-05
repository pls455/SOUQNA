import { Archive, LogOut, Menu, X } from 'lucide-react';
import { BrandLogo, Button, ModalDialog, OfflineBanner, StatusBadge, TextInput } from '../../ui/DesignSystemKit';
import { PageTransition, SmoothMenuOverlay } from '../../ui/MotionPrimitives';
import { getSupabaseProfile, signInSupabaseEmail } from '../../../lib/supabaseClient';
import type { AdminCtx } from '../useAdminState';
import { ADMIN_NAV_ITEMS } from '../AdminParts';
import { renderMainScreen } from './ScreenRouter';

export function AdminShell(ctx: AdminCtx) {
  const {
    adminScreen,
    adminAuthenticated,
    setLoginError,
    setLoginLoading,
    adminEmail,
    adminPass,
    setAdminAuthenticated,
    setAdminScreen,
    setAdminEmail,
    setAdminPass,
    loginError,
    loginLoading,
    signOut,
    setMobileNavOpen,
    mobileNavOpen,
    isOffline,
    storeActionModal,
    setStoreActionModal,
    updateStoreStatus,
    storeActionReason,
    setStoreActionReason,
  } = ctx;

  if (adminScreen === 'login' || !adminAuthenticated) {
    return (
      <div className="min-h-[680px] flex items-center justify-center p-6 bg-[#F6F4EE]">
        <div className="w-full max-w-md bg-white border border-[#E4E7E2] rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <BrandLogo />
            <StatusBadge tone="info" label="بوابة الإدارة" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-[#252A28]">تسجيل دخول إدارة سوقنا</h1>
            <p className="text-xs text-[#78827D] mt-1">
              لإدارة طلبات المتاجر، التوثيق، البلاغات، الاشتراكات وسجل التدقيق.
            </p>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setLoginError(null);
              setLoginLoading(true);
              const result = await signInSupabaseEmail(adminEmail.trim(), adminPass);
              const profile = result.user ? await getSupabaseProfile(result.user.id) : null;
              setLoginLoading(false);
              if (!result.user || !profile || profile.status !== 'active' || !['platform_owner', 'platform_admin', 'admin'].includes(profile.role)) {
                setLoginError(result.error || 'هذا الحساب لا يملك صلاحية دخول لوحة الإدارة.');
                return;
              }
              setAdminAuthenticated(true);
              setAdminScreen('dashboard');
            }}
            className="space-y-3"
          >
            <TextInput
              label="البريد الإداري"
              type="email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
            />
            <TextInput
              label="كلمة المرور"
              type="password"
              value={adminPass}
              onChange={(e) => setAdminPass(e.target.value)}
            />
            {loginError && <div className="text-xs font-semibold text-[#B54747]">{loginError}</div>}
            <Button type="submit" variant="primary" className="w-full">
              {loginLoading ? 'جارٍ التحقق...' : 'دخول لوحة الإدارة'}
            </Button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#F6F4EE] flex flex-col lg:flex-row">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex w-[260px] shrink-0 bg-white border-l border-[#E4E7E2] flex-col justify-between p-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E4E7E2]">
            <span className="text-sm font-extrabold text-[#153D35]">لوحة الإدارة</span>
            <span className="text-[11px] font-semibold text-[#78827D]">{ADMIN_NAV_ITEMS.length} قسماً</span>
          </div>
          <nav className="space-y-1" aria-label="قائمة لوحة الإدارة">
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = adminScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAdminScreen(item.id)}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2.5 text-right transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#153D35] text-white'
                      : 'text-[#252A28] hover:bg-[#F6F4EE]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void signOut()}
        >
          <LogOut className="w-4 h-4" />
          تسجيل الخروج
        </Button>
      </aside>

      {/* Mobile Admin Header Bar */}
      <div className="lg:hidden bg-white border-b border-[#E4E7E2] px-4 py-2 flex items-center justify-between">
        <span className="text-sm font-extrabold text-[#153D35]">لوحة الإدارة</span>
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          className="h-9 px-3 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer"
        >
          {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          قائمة الإدارة
        </button>
      </div>

      <SmoothMenuOverlay
        open={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        title="قائمة لوحة الإدارة"
      >
        <div className="flex items-center justify-between pb-2 border-b border-[#E4E7E2]">
          <span className="text-xs font-extrabold text-[#153D35]">قائمة لوحة الإدارة</span>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="w-8 h-8 rounded-lg bg-[#F6F4EE] text-[#252A28] inline-flex items-center justify-center cursor-pointer"
            aria-label="إغلاق القائمة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {ADMIN_NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setAdminScreen(item.id);
                setMobileNavOpen(false);
              }}
              className={`px-3 py-2.5 rounded-xl text-xs font-bold text-right cursor-pointer transition-colors ${
                adminScreen === item.id
                  ? 'bg-[#153D35] text-white'
                  : 'bg-[#F6F4EE] text-[#252A28] hover:bg-[#E6EFEA]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </SmoothMenuOverlay>

      {/* Main Content */}
      <main className="flex-1 p-4 lg:p-6 max-w-[1200px] w-full mx-auto space-y-4">
        {isOffline && <OfflineBanner />}
        <PageTransition screenKey={adminScreen}>{renderMainScreen(ctx)}</PageTransition>
      </main>

      {/* Explicit Confirmation Modal before Suspend / Archive */}
      <ModalDialog
        open={Boolean(storeActionModal)}
        title={
          storeActionModal?.nextStatus === 'suspended'
            ? `تأكيد إيقاف متجر: ${storeActionModal?.store.name}`
            : `تأكيد أرشفة متجر: ${storeActionModal?.store.name}`
        }
        onClose={() => setStoreActionModal(null)}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setStoreActionModal(null)}>
              تراجع
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (storeActionModal) {
                  updateStoreStatus(
                    storeActionModal.store.id,
                    storeActionModal.nextStatus,
                    storeActionReason.trim() ||
                      (storeActionModal.nextStatus === 'suspended'
                        ? 'إيقاف مؤقت من لوحة الإدارة'
                        : 'أرشفة المتجر')
                  );
                }
                setStoreActionModal(null);
              }}
            >
              {storeActionModal?.nextStatus === 'suspended' ? 'تأكيد الإيقاف' : 'تأكيد الأرشفة'}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="bg-[#B54747]/10 border border-[#B54747]/25 rounded-xl p-3 text-[#B54747] font-semibold">
            {storeActionModal?.nextStatus === 'suspended'
              ? 'تنبيه: سيؤدي إيقاف المتجر إلى إخفاء جميع منتجاته فوراً عن المشترين ومنع استقبال طلبات جديدة حتى إعادة تفعيله.'
              : 'تنبيه: ستؤدي الأرشفة إلى إخراج المتجر من الواجهة العامة مع الإبقاء على سجل الطلبات والتقارير.'}
          </div>
          <TextInput
            label="سبب الإجراء (يُسجّل في Audit Log)"
            value={storeActionReason}
            onChange={(e) => setStoreActionReason(e.target.value)}
            placeholder="مثال: مخالفة شروط التسعير أو عدم استجابة المتجر"
          />
        </div>
      </ModalDialog>
    </div>
  );
}
