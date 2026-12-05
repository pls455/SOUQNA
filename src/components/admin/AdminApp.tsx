import { useAdminState } from './useAdminState';
import { AdminShell } from './screens/AdminShell';

export function AdminApp() {
  const ctx = useAdminState();
  return AdminShell(ctx);
}
