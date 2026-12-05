// Run: E2E_BASE_URL=<preview url> SUPABASE_ACCESS_TOKEN=<token> npm run e2e
// Creates temporary zzqa test accounts/data, runs the flows, and always cleans up.
import { before, after } from 'node:test';
import { setup, cleanup } from './lib/fixture.mjs';
import { guestTests } from './tests/guest.mjs';
import { merchantTests } from './tests/merchant.mjs';
import { adminTests } from './tests/admin.mjs';
import { rlsTests } from './tests/rls.mjs';

const fx = { ids: {}, service: null };
before(async () => {
  Object.assign(fx, await setup());
});
after(async () => {
  await cleanup(fx);
});

// E2E_SUITES=rls,guest,merchant,admin (default: all). Handy for running one part at a time.
const on = (process.env.E2E_SUITES || 'rls,guest,merchant,admin').split(',');
if (on.includes('rls')) rlsTests(fx);
if (on.includes('guest')) guestTests();
if (on.includes('merchant')) merchantTests(fx);
if (on.includes('admin')) adminTests(fx);
