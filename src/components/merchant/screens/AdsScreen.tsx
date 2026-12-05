import type { MerchantCtx } from '../useMerchantState';
import { MerchantAdsPanel } from '../MerchantParts';

export function renderAds(ctx: MerchantCtx) {
  const {
    currentStore,
    storeProducts,
  } = ctx;
  
    return <MerchantAdsPanel storeId={currentStore?.id ?? ''} products={storeProducts} />;
  
}
