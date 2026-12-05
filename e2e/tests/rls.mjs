import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPA_URL, IDS } from '../lib/env.mjs';
import { signIn } from '../lib/fixture.mjs';

const rest = (fx, token, path, init = {}) =>
  fetch(`${SUPA_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: fx.anon, Authorization: `Bearer ${token || fx.anon}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers || {}) },
  });

export function rlsTests(fx) {
  test('RLS: anonymous cannot read payments, profiles or other private tables', async () => {
    for (const t of ['payments', 'profiles', 'audit_logs', 'staff_members', 'email_otps']) {
      const r = await rest(fx, null, `${t}?select=*&limit=1`);
      const body = await r.json().catch(() => []);
      assert.ok(!r.ok || (Array.isArray(body) && body.length === 0), `anon sees nothing in ${t}`);
    }
  });

  test('RLS: anonymous cannot create or change stores and products', async () => {
    const ins = await rest(fx, null, 'stores', { method: 'POST', body: JSON.stringify({ name: 'zzqa hack', username: 'zzqa_hack' }) });
    assert.ok(!ins.ok, 'anon insert into stores rejected');
    const upd = await rest(fx, null, `products?id=eq.${IDS.p1}`, { method: 'PATCH', body: JSON.stringify({ price: 1 }) });
    const rows = await upd.json().catch(() => []);
    assert.ok(!upd.ok || rows.length === 0, 'anon cannot edit a product');
  });

  test('RLS: a buyer cannot promote themselves or change a store', async () => {
    const s = await signIn(fx, 'buyer');
    const me = s.user.id;
    await rest(fx, s.access_token, `profiles?id=eq.${me}`, { method: 'PATCH', body: JSON.stringify({ role: 'platform_owner' }) });
    const prof = await (await rest(fx, s.access_token, `profiles?id=eq.${me}&select=role`)).json();
    assert.equal(prof[0]?.role, 'buyer', 'role unchanged');
    const upd = await rest(fx, s.access_token, `stores?id=eq.${IDS.store}`, { method: 'PATCH', body: JSON.stringify({ plan: 'ultra' }) });
    const rows = await upd.json().catch(() => []);
    assert.ok(!upd.ok || rows.length === 0, 'buyer cannot edit a store');
  });

  test('RLS: a merchant cannot grant their own store a paid plan or verification', async () => {
    const s = await signIn(fx, 'merch');
    await rest(fx, s.access_token, `stores?id=eq.${IDS.store}`, { method: 'PATCH', body: JSON.stringify({ plan: 'ultra', verified: true }) });
    const row = await (await rest(fx, s.access_token, `stores?id=eq.${IDS.store}&select=plan,verified`)).json();
    assert.equal(row[0].plan, 'free', 'plan unchanged');
    assert.notEqual(row[0].verified, true, 'verification unchanged');
  });

  test('RLS: a merchant cannot read the admin audit log or other stores payments', async () => {
    const s = await signIn(fx, 'merch');
    const logs = await (await rest(fx, s.access_token, 'audit_logs?select=id&limit=1')).json();
    assert.ok(Array.isArray(logs) && logs.length === 0, 'no audit rows');
    const pays = await (await rest(fx, s.access_token, `payments?select=id&store_id=neq.${IDS.store}`)).json();
    assert.ok(Array.isArray(pays) && pays.length === 0, 'no payments of other stores');
  });
}
