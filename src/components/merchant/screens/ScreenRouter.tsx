import { Button, EmptyState } from '../../ui/DesignSystemKit';
import { ProblemReportForm } from '../../reports/ProblemReportForm';
import type { MerchantCtx } from '../useMerchantState';
import { renderAuth } from './AuthScreen';
import { renderReviewStatus } from './ReviewStatusScreen';
import { renderDashboard } from './DashboardScreen';
import { renderProducts } from './ProductsScreen';
import { renderOrders } from './OrdersScreen';
import { renderAnalytics } from './AnalyticsScreen';
import { renderReviews } from './ReviewsScreen';
import { renderAds } from './AdsScreen';
import { renderCoupons } from './CouponsScreen';
import { renderSubscriptions } from './SubscriptionsScreen';
import { renderStaff } from './StaffScreen';
import { renderSettings } from './SettingsScreen';

export function renderScreen(ctx: MerchantCtx) {
  const {
    merchantAuthorized,
    merchantScreen,
    currentStore,
    applications,
    authProfile,
    setMerchantScreen,
    isStaffLogin,
    canOpenScreen,
  } = ctx;
  
    if (!merchantAuthorized && merchantScreen !== 'auth') return renderAuth(ctx);
    if (merchantAuthorized && merchantScreen !== 'auth' && !currentStore) {
      // A signed-in merchant with no store yet: show their application's
      // review status when one exists, otherwise a way to apply - never a
      // dead end, and never to a signed-out visitor (they get renderAuth).
      const myApplication =
        applications.find((a) => a.applicantId && a.applicantId === authProfile?.id) ||
        applications.find(
          (a) => a.email && authProfile?.email && a.email.toLowerCase() === authProfile.email.toLowerCase()
        );
      if (myApplication && (myApplication.status === 'pending' || myApplication.status === 'needs_info')) {
        return renderReviewStatus(ctx);
      }
      return (
        <div className="p-4 pb-24 flex-1 flex flex-col items-center justify-center gap-4">
          <EmptyState
            title="لا يوجد متجر مرتبط بحسابك بعد"
            description="قدّم طلب إنشاء متجرك وسيراجعه فريق الإدارة، وبعد الاعتماد سيظهر متجرك هنا."
          />
          <Button variant="primary" onClick={() => setMerchantScreen('auth')}>
            تقديم طلب إنشاء متجر
          </Button>
        </div>
      );
    }
    if (merchantAuthorized && isStaffLogin && !canOpenScreen(merchantScreen) && merchantScreen !== 'auth') {
      return (
        <div className="p-4 pb-24 flex-1 flex flex-col items-center justify-center gap-4">
          <EmptyState title="لا تملك صلاحية لهذا القسم" description="تواصل مع صاحب المتجر لمنحك الصلاحية." />
          <Button variant="primary" onClick={() => setMerchantScreen('dashboard')}>
            العودة للرئيسية
          </Button>
        </div>
      );
    }
    switch (merchantScreen) {
      case 'auth':
        return renderAuth(ctx);
      case 'review-status':
        return renderReviewStatus(ctx);
      case 'dashboard':
        return renderDashboard(ctx);
      case 'products':
        return renderProducts(ctx);
      case 'orders':
        return renderOrders(ctx);
      case 'analytics':
        return renderAnalytics(ctx);
      case 'reviews':
        return renderReviews(ctx);
      case 'ads':
        return renderAds(ctx);
      case 'coupons':
        return renderCoupons(ctx);
      case 'subscriptions':
        return renderSubscriptions(ctx);
      case 'staff':
        return renderStaff(ctx);
      case 'settings':
        return renderSettings(ctx);
      case 'support':
        return (
          <div className="p-4 pb-24 max-w-lg mx-auto w-full">
            <ProblemReportForm
              source="merchant"
              defaultEmail={authProfile?.email || ''}
              storeId={currentStore?.id || null}
              storeName={currentStore?.name}
            />
          </div>
        );
      default:
        return renderDashboard(ctx);
    }
  
}
