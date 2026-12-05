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

rlsTests(fx);
guestTests();
merchantTests(fx);
adminTests(fx);
