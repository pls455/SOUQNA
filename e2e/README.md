# End-to-end tests

Real browser + real Supabase checks. They create temporary `zzqa` accounts and data, run the flows, then delete everything (also when a test fails).

What is covered: guest order, merchant add product and every portal screen, admin approve/reject application and every admin screen, anonymous access to /admin, and RLS/permission checks (anon, buyer, merchant).

Run against a preview URL:

    E2E_BASE_URL=https://<preview>.souqna-9w5.pages.dev \
    SUPABASE_ACCESS_TOKEN=<supabase management token> \
    npm run e2e

Needs Chrome (`CHROME_PATH`, default `/usr/bin/google-chrome`). Test emails only ever go to `souqnaps1+zzqa...@gmail.com`. Never point it at data you care about: it touches only rows named `zzqa`, and never the real store data.
