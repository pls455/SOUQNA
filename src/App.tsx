import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  CheckCircle2,
  Menu,
  Search,
  ShoppingBag,
  Store,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { BuyerApp } from './components/buyer/BuyerApp';
import { HelpPage, type HelpTopic } from './components/help/HelpPage';
import { AuthConfirm } from './components/help/AuthConfirm';

// Admin and merchant portals are code-split: buyers never download them.
const AdminApp = React.lazy(() =>
  import('./components/admin/AdminApp').then((m) => ({ default: m.AdminApp }))
);
const MerchantApp = React.lazy(() =>
  import('./components/merchant/MerchantApp').then((m) => ({ default: m.MerchantApp }))
);

function SwUpdateBanner() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let hadController = Boolean(navigator.serviceWorker.controller);
    const onChange = () => {
      if (hadController) setAvailable(true);
      hadController = true;
    };
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onChange);
  }, []);
  if (!available) return null;
  return (
    <div className="fixed top-3 inset-x-0 z-50 flex justify-center px-4">
      <div className="bg-[#153D35] text-white rounded-2xl shadow-lg px-4 py-2.5 flex items-center gap-3">
        <span className="text-xs font-bold">يتوفر إصدار جديد من سوقنا</span>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="text-xs font-extrabold bg-white text-[#153D35] rounded-lg px-3 py-1.5 cursor-pointer"
        >
          تحديث الآن
        </button>
      </div>
    </div>
  );
}

const PortalFallback = (
  <div className="flex-1 w-full bg-[#F6F4EE] flex items-center justify-center p-10" aria-busy="true">
    <div className="w-10 h-10 rounded-2xl bg-[#153D35]/10 border border-[#153D35]/20 animate-pulse" />
  </div>
);
import { BrandLogo } from './components/ui/DesignSystemKit';
import {
  EASE_OUT_EXPO,
  GlobalGreenCurtain,
  PageTransition,
  SmoothMenuOverlay,
} from './components/ui/MotionPrimitives';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InstallPrompt } from './components/ui/InstallPrompt';
import { NotificationBell } from './components/ui/NotificationBell';
import { ensurePushSubscription } from './lib/push';
import { MarketplaceProvider, useMarketplace } from './store/MarketplaceContext';
import type { BuyerScreenId, WorkspaceId } from './types/marketplace';

const BUYER_NAV_LINKS: { id: BuyerScreenId; label: string }[] = [
  { id: 'home', label: 'الرئيسية' },
  { id: 'categories', label: 'التصنيفات' },
  { id: 'search', label: 'البحث' },
  { id: 'cart', label: 'السلة' },
  { id: 'account', label: 'حسابي' },
];

const WORKSPACE_TABS: {
  id: WorkspaceId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'buyer', label: 'المتجر', icon: ShoppingBag },
  { id: 'merchant', label: 'بوابة التاجر', icon: Store },
  { id: 'admin', label: 'لوحة الإدارة', icon: ShieldCheck },
];

// لوحة الإدارة مخفية من الواجهة العامة: تُفتح فقط عبر الرابط المباشر /admin.
// بوابة التاجر تظهر للتجار والإداريين فقط، وتُفتح للآخرين عبر /merchant مباشرة.
const PRIVILEGED_ROLES = ['merchant', 'platform_admin', 'platform_owner', 'admin'];

function WorkspaceShell() {
  const {
    workspace,
    setWorkspace,
    buyerScreen,
    setBuyerScreen,
    merchantScreen,
    setMerchantScreen,
    adminScreen,
    setAdminScreen,
    cartsByStore,
    toast,
    authProfile,
    stores,
    selectedStoreId,
    openStore,
  } = useMarketplace();

  // Keep the URL in sync with the active portal so reloads/share keep context.
  useEffect(() => {
    const want = workspace === 'admin' ? '/admin' : workspace === 'merchant' ? '/merchant' : null;
    if (want && window.location.pathname !== want) {
      window.history.pushState({}, '', want);
    } else if (workspace === 'buyer' && (window.location.pathname === '/admin' || window.location.pathname === '/merchant')) {
      window.history.pushState({}, '', '/');
    }
  }, [workspace]);

  // Ask for notification permission and subscribe this device to Web Push
  // once a signed-in profile exists (best-effort, silently skipped on iOS
  // unless the app is installed as a PWA).
  useEffect(() => {
    if (!authProfile?.id) return;
    void ensurePushSubscription();
  }, [authProfile?.id]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const canMerchant = PRIVILEGED_ROLES.includes(authProfile?.role || '');
  const visibleTabs = WORKSPACE_TABS.filter((t) => t.id === 'buyer' || (t.id === 'merchant' && canMerchant));

  // Deep links: /admin, /merchant, /store/<username> (cold loads land here
  // through the catch-all Pages Function, which also injects store OG tags).
  useEffect(() => {
    const applyPath = () => {
      const path = window.location.pathname;
      if (path === '/admin' || path.startsWith('/admin/')) setWorkspace('admin');
      else if (path === '/merchant' || path.startsWith('/merchant/')) setWorkspace('merchant');
      else if (path.startsWith('/store/') || path.startsWith('/product/')) setWorkspace('buyer');
    };
    applyPath();
    window.addEventListener('popstate', applyPath);
    return () => window.removeEventListener('popstate', applyPath);
  }, []);

  // Open the store named in /store/<username> once stores load.
  useEffect(() => {
    const match = window.location.pathname.match(/^\/store\/([^/]+)/);
    if (!match) return;
    const username = decodeURIComponent(match[1]).replace(/^@/, '').toLowerCase();
    const store = stores.find((s) => s.username?.toLowerCase() === username);
    if (store && selectedStoreId !== store.id) openStore(store.id);
  }, [stores]);

  // Minimal URL handling: honor portal and payment-return paths on first load
  // (the app is a single-page experience without a full router yet).
  useEffect(() => {
    const path = window.location.pathname;
    if (path.startsWith('/seller/payment/pending') || path.startsWith('/seller/payment/failed')) {
      setWorkspace('merchant');
      setMerchantScreen('payment-return');
    } else if (path.startsWith('/seller')) {
      setWorkspace('merchant');
    } else if (path.startsWith('/admin')) {
      setWorkspace('admin');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalCartItems = useMemo(
    () =>
      Object.values(cartsByStore)
        .flat()
        .reduce((sum, item) => sum + item.quantity, 0),
    [cartsByStore]
  );

  const activeScreen =
    workspace === 'buyer'
      ? buyerScreen
      : workspace === 'merchant'
      ? merchantScreen
      : adminScreen;

  const transitionKey = `${workspace}:${activeScreen}`;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [transitionKey]);

  const handleSelectBuyerScreen = (screen: BuyerScreenId) => {
    setWorkspace('buyer');
    setBuyerScreen(screen);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F4EE] text-[#252A28]">
      {/* Brand curtain only on major portal transitions (storefront/merchant/admin) */}
      <GlobalGreenCurtain transitionKey={workspace} />

      {/* Production Top Bar */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-md border-b border-[#E4E7E2]">
        <div className="max-w-7xl mx-auto h-full px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                handleSelectBuyerScreen('home');
              }}
              className="shrink-0"
            >
              <BrandLogo />
            </a>

            {/* Primary Buyer Storefront Navigation (Desktop) */}
            {workspace === 'buyer' && (
              <nav className="hidden md:flex items-center gap-1" aria-label="تصفح المتجر">
                {BUYER_NAV_LINKS.map((link) => {
                  const active = buyerScreen === link.id;
                  return (
                    <button
                      key={link.id}
                      type="button"
                      onClick={() => handleSelectBuyerScreen(link.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-[#E6EFEA] text-[#153D35]'
                          : 'text-[#78827D] hover:text-[#252A28] hover:bg-[#F6F4EE]'
                      }`}
                    >
                      <span>{link.label}</span>
                      {link.id === 'cart' && totalCartItems > 0 && (
                        <span className="px-1.5 py-0.5 rounded-md bg-[#153D35] text-white text-[10px] tabular-nums leading-none">
                          {totalCartItems}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <NotificationBell userId={authProfile?.id ?? null} />
            {workspace === 'buyer' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectBuyerScreen('search')}
                  aria-label="بحث في المتجر"
                  className="hidden sm:flex w-9 h-9 rounded-xl bg-[#F6F4EE] hover:bg-[#E6EFEA] text-[#252A28] items-center justify-center transition-colors cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectBuyerScreen('cart')}
                  aria-label="سلة المشتريات"
                  className="relative w-9 h-9 rounded-xl bg-[#F6F4EE] hover:bg-[#E6EFEA] text-[#252A28] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  {totalCartItems > 0 && (
                    <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#153D35] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {totalCartItems}
                    </span>
                  )}
                </button>
              </div>
            )}

            {/* Portal Switcher (Desktop) */}
            <div
              className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2]"
              role="navigation"
              aria-label="التبديل بين بوابات المنصة"
            >
              {visibleTabs.map((tab) => {
                const Icon = tab.icon;
                const active = workspace === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setWorkspace(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#153D35] text-white shadow-xs'
                        : 'text-[#78827D] hover:text-[#252A28]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Mobile Menu Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="فتح القائمة"
              className="md:hidden h-9 px-3 rounded-xl bg-[#F6F4EE] border border-[#E4E7E2] text-xs font-bold text-[#153D35] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              <span>القائمة</span>
            </button>
          </div>
        </div>
      </header>

      {/* Smooth Mobile Menu Overlay */}
      <SmoothMenuOverlay
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title="قائمة التنقل"
      >
        <div className="flex items-center justify-between pb-2 border-b border-[#E4E7E2]">
          <span className="text-xs font-extrabold text-[#153D35]">بوابات سوقنا</span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="إغلاق القائمة"
            className="w-8 h-8 rounded-lg bg-[#F6F4EE] flex items-center justify-center text-[#78827D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active = workspace === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setWorkspace(tab.id);
                  setMobileMenuOpen(false);
                }}
                className={`px-2.5 py-2.5 rounded-xl text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#153D35] text-white'
                    : 'bg-[#F6F4EE] text-[#252A28] hover:bg-[#E6EFEA]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {workspace === 'buyer' && (
          <div className="pt-2 border-t border-[#E4E7E2] space-y-2">
            <div className="text-[11px] font-bold text-[#78827D]">تصفح المتجر</div>
            <div className="grid grid-cols-2 gap-1.5">
              {BUYER_NAV_LINKS.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleSelectBuyerScreen(link.id)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-bold text-right cursor-pointer transition-colors flex items-center justify-between ${
                    buyerScreen === link.id
                      ? 'bg-[#153D35] text-white'
                      : 'bg-[#F6F4EE] text-[#252A28] hover:bg-[#E6EFEA]'
                  }`}
                >
                  <span>{link.label}</span>
                  {link.id === 'cart' && totalCartItems > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-white/20 text-[10px] tabular-nums">
                      {totalCartItems}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {workspace !== 'buyer' && (
          <button
            type="button"
            onClick={() => handleSelectBuyerScreen('account')}
            className="w-full px-3 py-2.5 rounded-xl bg-[#F6F4EE] text-xs font-bold text-[#252A28] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <User className="w-4 h-4" />
            <span>العودة لواجهة المشتري</span>
          </button>
        )}
      </SmoothMenuOverlay>

      {/* Main Production Viewport */}
      <PageTransition screenKey={workspace} className="flex-1 flex flex-col">
        <ErrorBoundary>
          {workspace === 'admin' ? (
            <React.Suspense fallback={PortalFallback}>
              <AdminApp />
            </React.Suspense>
          ) : (
            <main className="flex-1 w-full bg-[#F6F4EE]">
              {workspace === 'buyer' ? (
                <BuyerApp />
              ) : (
                <React.Suspense fallback={PortalFallback}>
                  <MerchantApp />
                </React.Suspense>
              )}
            </main>
          )}
        </ErrorBoundary>
      </PageTransition>

      {/* Global Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className={`fixed bottom-5 left-5 z-50 px-4 py-3 rounded-xl shadow-lg border text-xs font-bold flex items-center gap-2 ${
              toast.tone === 'danger'
                ? 'bg-[#B54747] text-white border-[#B54747]'
                : toast.tone === 'info'
                ? 'bg-[#252A28] text-white border-[#252A28]'
                : 'bg-[#153D35] text-white border-[#153D35]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>
      <InstallPrompt />
      <SwUpdateBanner />
    </div>
  );
}

function helpTopicFromPath(): HelpTopic | null {
  const m = window.location.pathname.match(/^\/help\/(ads)\/?$/);
  return m ? (m[1] as HelpTopic) : null;
}

function RoutedShell() {
  if (window.location.pathname === '/auth/confirm') return <AuthConfirm />;
  const [topic, setTopic] = useState<HelpTopic | null>(() => helpTopicFromPath());
  useEffect(() => {
    const sync = () => setTopic(helpTopicFromPath());
    window.addEventListener('popstate', sync);
    window.addEventListener('souqna:route', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('souqna:route', sync);
    };
  }, []);
  if (topic) {
    return (
      <div className="min-h-screen bg-[#F6F4EE] text-[#252A28]">
        <HelpPage topic={topic} onBack={() => window.history.back()} />
      </div>
    );
  }
  return <WorkspaceShell />;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <MarketplaceProvider>
        <RoutedShell />
      </MarketplaceProvider>
    </MotionConfig>
  );
}
