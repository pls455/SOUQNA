import { useMerchantState } from './useMerchantState';
import { MerchantShell } from './screens/MerchantShell';

export function MerchantApp() {
  const ctx = useMerchantState();
  return MerchantShell(ctx);
}
