import { useBuyerState } from './useBuyerState';
import { BuyerShell } from './screens/BuyerShell';

export function BuyerApp() {
  const ctx = useBuyerState();
  return BuyerShell(ctx);
}
