import { ProblemReportForm } from '../../reports/ProblemReportForm';
import type { BuyerCtx } from '../useBuyerState';
import { renderHome } from './HomeScreen';
import { renderCategories } from './CategoriesScreen';
import { renderSearch } from './SearchScreen';
import { renderProductDetail } from './ProductDetailScreen';
import { renderStorefront } from './StorefrontScreen';
import { renderCart } from './CartScreen';
import { renderCheckout } from './CheckoutScreen';
import { renderOrderTracking } from './OrderTrackingScreen';
import { renderAccount } from './AccountScreen';

export function renderScreenBody(ctx: BuyerCtx) {
  const {
    buyerScreen,
    authProfile,
  } = ctx;
  
    switch (buyerScreen) {
      case 'home':
        return renderHome(ctx);
      case 'categories':
        return renderCategories(ctx);
      case 'search':
        return renderSearch(ctx);
      case 'product':
        return renderProductDetail(ctx);
      case 'store':
        return renderStorefront(ctx);
      case 'cart':
        return renderCart(ctx);
      case 'checkout':
        return renderCheckout(ctx);
      case 'order-tracking':
        return renderOrderTracking(ctx);
      case 'account':
        return renderAccount(ctx);
      case 'report-problem':
        return (
          <div className="p-4 pb-24">
            <ProblemReportForm source="buyer" defaultEmail={authProfile?.email || ''} />
          </div>
        );
      default:
        return renderHome(ctx);
    }
  
}
