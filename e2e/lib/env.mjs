// All settings come from environment variables. Nothing secret is committed.
//   E2E_BASE_URL            site to test (a preview URL; never run against prod data you care about)
//   SUPABASE_ACCESS_TOKEN   Supabase management token (used to create/clean test fixtures with SQL)
//   SUPABASE_PROJECT_REF    default: qtendinlasnlqbxnfknc
//   CHROME_PATH             default: /usr/bin/google-chrome
const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`Missing env ${k}`);
  return v;
};
export const BASE = need('E2E_BASE_URL').replace(/\/$/, '');
export const TOKEN = need('SUPABASE_ACCESS_TOKEN');
export const REF = process.env.SUPABASE_PROJECT_REF || 'qtendinlasnlqbxnfknc';
export const SUPA_URL = `https://${REF}.supabase.co`;
export const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
export const AUTH_KEY = `sb-${REF}-auth-token`;
export const STORE_KEY = 'souqna_marketplace_v1';
export const TEST_EMAIL = (name) => `souqnaps1+zzqa${name}@gmail.com`; // the only inbox tests may email
export const IDS = {
  store: '99999999-0000-4000-8000-000000000001',
  p1: '99999999-0000-4000-8000-000000000002',
  p2: '99999999-0000-4000-8000-000000000003',
};
