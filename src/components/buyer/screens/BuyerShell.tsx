import React from 'react';
import { motion } from 'motion/react';
import { Home, LayoutGrid, MessageCircle, Search, ShoppingBag, User } from 'lucide-react';
import { effectiveProductPrice, formatRating } from '../../../utils/marketplace';
import { Button, ModalDialog, OfflineBanner } from '../../ui/DesignSystemKit';
import { EASE_OUT_EXPO, PageTransition } from '../../ui/MotionPrimitives';
import type { BuyerCtx } from '../useBuyerState';
import { BuyerRecoveryModal } from '../BuyerRecoveryModal';
import { renderScreenBody } from './ScreenBodyScreen';

export function BuyerShell(ctx: BuyerCtx) {
  const {
    platformSettings,
    isOffline,
    buyerScreen,
    compareIds,
    setCompareOpen,
    clearCompare,
    confirmCancelOrderId,
    setConfirmCancelOrderId,
    cancelOrderAsBuyer,
    compareOpen,
    products,
    storeMap,
    openProduct,
    totalCartItems,
    setBuyerScreen,
    cartFeedbackCount,
    whatsappPreview,
    setWhatsappPreview,
  } = ctx;

  if (platformSettings.maintenanceMode) {
    return (
      <div dir="rtl" className="min-h-[80vh] flex items-center justify-center p-6 bg-[#F6F4EE]">
        <div className="text-center space-y-3 max-w-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#153D35] text-white flex items-center justify-center text-xl font-extrabold">
            س
          </div>
          <h1 className="text-lg font-extrabold text-[#252A28]">المنصة في وضع الصيانة</h1>
          <p className="text-sm text-[#78827D] leading-relaxed">
            نجري تحديثات لتحسين الخدمة. نعود إليك قريباً بإذن الله.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full flex flex-col justify-between bg-[#F6F4EE] relative max-w-6xl mx-auto w-full">
      {isOffline && (
        <div className="p-3 pb-0">
          <OfflineBanner onReconnect={() => window.location.reload()} />
        </div>
      )}

      <div className="flex-1 pb-20 md:pb-0">
        <PageTransition screenKey={buyerScreen}>{renderScreenBody(ctx)}</PageTransition>
      </div>

      {/* Compare tray (Phase 6) */}
      {compareIds.length > 0 && (
        <div className="fixed bottom-20 md:bottom-4 inset-x-0 z-40 px-4 flex justify-center pointer-events-none">
          <div className="pointer-events-auto bg-[#153D35] text-white rounded-2xl shadow-lg flex items-center gap-3 px-4 py-2.5">
            <span className="text-xs font-bold tabular-nums">المقارنة ({compareIds.length}/3)</span>
            <Button variant="secondary" size="sm" disabled={compareIds.length < 2} onClick={() => setCompareOpen(true)}>
              قارن الآن
            </Button>
            <button
              type="button"
              onClick={clearCompare}
              className="text-[11px] text-white/70 hover:text-white cursor-pointer"
            >
              مسح
            </button>
          </div>
        </div>
      )}

      <BuyerRecoveryModal />

      <ModalDialog open={Boolean(confirmCancelOrderId)} title="إلغاء الطلب" onClose={() => setConfirmCancelOrderId(null)}>
        <div className="space-y-4">
          <p className="text-sm leading-7 text-[#252A28]">هل أنت متأكد من إلغاء الطلب؟ لا يمكن التراجع عن الإلغاء بعد تأكيده.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="danger"
              onClick={() => {
                const id = confirmCancelOrderId;
                setConfirmCancelOrderId(null);
                if (id) void cancelOrderAsBuyer(id);
              }}
            >
              نعم، إلغاء الطلب
            </Button>
            <Button variant="secondary" onClick={() => setConfirmCancelOrderId(null)}>
              رجوع
            </Button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog open={compareOpen} title="مقارنة المنتجات" onClose={() => setCompareOpen(false)}>
        {(() => {
          const compared = compareIds
            .map((id) => products.find((pr) => pr.id === id))
            .filter((pr): pr is NonNullable<typeof pr> => Boolean(pr));
          const rows: { label: string; value: (pr: (typeof compared)[number]) => React.ReactNode }[] = [
            { label: 'السعر', value: (pr) => `${effectiveProductPrice(pr)} ₪` },
            { label: 'المتجر', value: (pr) => storeMap.get(pr.storeId)?.name ?? '—' },
            { label: 'التقييم', value: (pr) => pr.reviewCount > 0 ? `${formatRating(pr.rating, pr.reviewCount)} (${pr.reviewCount})` : 'لا تقييمات' },
            { label: 'المبيعات', value: (pr) => `${pr.soldCount ?? 0} قطعة` },
            { label: 'التوفر', value: (pr) => (pr.stock > 0 || (pr.variants ?? []).some((v) => v.stock > 0) ? 'متوفر' : 'غير متوفر') },
            { label: 'الألوان', value: (pr) => (pr.colors ?? []).join('، ') || '—' },
            { label: 'المقاسات', value: (pr) => (pr.sizes ?? []).join('، ') || '—' },
          ];
          return (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="text-right p-2 text-[#78827D] font-bold">البند</th>
                    {compared.map((pr) => (
                      <th key={pr.id} className="text-right p-2 min-w-[120px]">
                        <div className="font-bold text-[#252A28]">{pr.name}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.label} className="border-t border-[#E4E7E2]">
                      <td className="p-2 text-[#78827D] font-semibold">{row.label}</td>
                      {compared.map((pr) => (
                        <td key={pr.id} className="p-2 text-[#252A28]">{row.value(pr)}</td>
                      ))}
                    </tr>
                  ))}
                  <tr className="border-t border-[#E4E7E2]">
                    <td className="p-2" />
                    {compared.map((pr) => (
                      <td key={pr.id} className="p-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setCompareOpen(false);
                            openProduct(pr.id);
                          }}
                        >
                          عرض
                        </Button>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          );
        })()}
      </ModalDialog>

      {/* Mobile Bottom Navigation (fixed so it never floats mid-page) */}
      <nav
        aria-label="تنقل المشتري السفلي"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E4E7E2]"
      >
        <div className="grid grid-cols-5 h-16 px-1 max-w-6xl mx-auto w-full">
        {[
          { id: 'home', label: 'الرئيسية', icon: Home },
          { id: 'categories', label: 'التصنيفات', icon: LayoutGrid },
          { id: 'search', label: 'البحث', icon: Search },
          { id: 'cart', label: 'السلة', icon: ShoppingBag, badge: totalCartItems },
          { id: 'account', label: 'حسابي', icon: User },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = buyerScreen === tab.id;
          const isCartTab = tab.id === 'cart';
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBuyerScreen(tab.id as typeof buyerScreen)}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] cursor-pointer transition-colors ${
                active ? 'text-[#153D35] font-extrabold' : 'text-[#78827D] font-medium'
              }`}
            >
              <motion.span
                key={isCartTab ? `nav-cart-${cartFeedbackCount}` : tab.id}
                initial={isCartTab && cartFeedbackCount > 0 ? { scale: 0.9 } : false}
                animate={
                  isCartTab && cartFeedbackCount > 0
                    ? { scale: [0.9, 1.24, 1] }
                    : { scale: 1 }
                }
                transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
                className="relative"
              >
                <Icon className="w-5 h-5" />
                {tab.badge && tab.badge > 0 ? (
                  <motion.span
                    key={isCartTab ? `nav-badge-${tab.badge}-${cartFeedbackCount}` : undefined}
                    initial={isCartTab && cartFeedbackCount > 0 ? { scale: 0.5 } : false}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 18 }}
                    className="absolute -top-1.5 -left-2 min-w-[16px] h-4 px-1 rounded-full bg-[#D5A64A] text-[#252A28] text-[9px] font-bold flex items-center justify-center tabular-nums"
                  >
                    {tab.badge}
                  </motion.span>
                ) : null}
              </motion.span>
              <span>{tab.label}</span>
            </button>
          );
        })}
        </div>
      </nav>

      {/* WhatsApp Prefilled Message Modal */}
      <ModalDialog
        open={whatsappPreview.open}
        title={`رسالة واتساب مجهزة — ${whatsappPreview.storeName}`}
        onClose={() => setWhatsappPreview((p) => ({ ...p, open: false }))}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setWhatsappPreview((p) => ({ ...p, open: false }))}
            >
              إغلاق
            </Button>
            <a
              href={`https://wa.me/${whatsappPreview.phone}?text=${encodeURIComponent(
                whatsappPreview.message
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F7D58] text-white text-xs font-bold"
            >
              <MessageCircle className="w-4 h-4" />
              فتح واتساب بالرسالة
            </a>
          </>
        }
      >
        <p className="text-xs text-[#78827D]">
          ستُفتح محادثة واتساب مع المتجر مع تعبئة الرسالة التالية تلقائياً:
        </p>
        <pre className="bg-[#F6F4EE] border border-[#E4E7E2] rounded-xl p-3 text-xs text-[#252A28] whitespace-pre-wrap font-sans leading-relaxed">
          {whatsappPreview.message}
        </pre>
      </ModalDialog>
    </div>
  );
}
