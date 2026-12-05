import type { AdminCtx } from '../useAdminState';
import { AdminAdsPanel } from '../AdminParts';
import { renderAdminDashboard } from './AdminDashboardScreen';
import { renderAdminStoreApplications } from './AdminStoreApplicationsScreen';
import { renderAdminApplicationDetails } from './AdminApplicationDetailsScreen';
import { renderAdminStores } from './AdminStoresScreen';
import { renderAdminUsers } from './AdminUsersScreen';
import { renderAdminProducts } from './AdminProductsScreen';
import { renderAdminReports } from './AdminReportsScreen';
import { renderPlatformReports } from './PlatformReportsScreen';
import { renderAdminOrdersComplaints } from './AdminOrdersComplaintsScreen';
import { renderAdminCategories } from './AdminCategoriesScreen';
import { renderAdminPlans } from './AdminPlansScreen';
import { renderAdminPaymentsCoupons } from './AdminPaymentsCouponsScreen';
import { renderAdminSettings } from './AdminSettingsScreen';
import { renderAdminAuditLog } from './AdminAuditLogScreen';

export function renderMainScreen(ctx: AdminCtx) {
  const {
    adminScreen,
    stores,
  } = ctx;
  
    switch (adminScreen) {
      // 2. DASHBOARD
      case 'dashboard':
        return renderAdminDashboard(ctx);

      // 3. STORE APPLICATIONS LIST
      case 'store-applications':
        return renderAdminStoreApplications(ctx);

      // 4. APPLICATION DETAILS WITH DOCUMENTS
      case 'application-details':
        return renderAdminApplicationDetails(ctx);

      // 5. STORES MANAGEMENT (VERIFIED vs UNVERIFIED + EXPLICIT CONFIRMATION)
      case 'stores':
        return renderAdminStores(ctx);

      // 6. USERS MANAGEMENT
      case 'users':
        return renderAdminUsers(ctx);

      // 7. ADMIN PRODUCTS
      case 'products':
        return renderAdminProducts(ctx);

      // 7b. AD CAMPAIGNS
      case 'ads':
        return <AdminAdsPanel stores={stores} />;

      // 8. REPORTS
      case 'reports':
        return renderAdminReports(ctx);

      // 9. ORDERS & COMPLAINTS
      case 'platform-reports':
        return renderPlatformReports(ctx);
      case 'orders-complaints':
        return renderAdminOrdersComplaints(ctx);

      // 10. CATEGORIES MANAGEMENT
      case 'categories':
        return renderAdminCategories(ctx);

      // 11. PLANS & SUBSCRIPTIONS
      case 'plans':
        return renderAdminPlans(ctx);

      // 12. PAYMENTS & COUPONS
      case 'payments-coupons':
        return renderAdminPaymentsCoupons(ctx);

      // 12. PLATFORM SETTINGS & INTEGRATIONS
      case 'settings':
        return renderAdminSettings(ctx);

      // 17. AUDIT LOG
      case 'audit-log':
        return renderAdminAuditLog(ctx);

      default:
        return null;
    }
  
}
