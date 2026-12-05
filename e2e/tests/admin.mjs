import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, open, click, text, sleep } from '../lib/browser.mjs';
import { sql, signIn } from '../lib/fixture.mjs';

async function openApplication(page, name) {
  await click(page, 'طلبات المتاجر', true);
  await sleep(1200);
  await page.evaluate((n) => {
    const tr = [...document.querySelectorAll('tr')].find((t) => t.innerText.includes(n));
    [...tr.querySelectorAll('button')][0].click();
  }, name);
  await sleep(1200);
}

export function adminTests(fx) {
  test('admin: approve one application and reject another', async () => {
    const browser = await launch();
    try {
      const page = await open(browser, '/admin', { session: await signIn(fx, 'admin'), width: 1200 });
      await openApplication(page, 'zzqa app A');
      assert.ok(await click(page, 'اعتماد المتجر'));
      await sleep(4000);
      await openApplication(page, 'zzqa app B');
      await page.type('input[placeholder^="اكتب السبب"]', 'zzqa سبب الرفض');
      assert.ok(await click(page, 'رفض الطلب'));
      await sleep(3500);
      const rows = await sql(`select username,status from store_applications where username in ('zzqa_app','zzqa_appb') order by username`);
      assert.deepEqual(rows.map((r) => r.status), ['approved', 'rejected']);
      const store = await sql(`select count(*)::int c from stores where username='zzqa_app'`);
      assert.equal(store[0].c, 1, 'approving creates the store');
      assert.deepEqual(page.errs, []);
    } finally {
      await browser.close();
    }
  });

  test('admin: every admin screen opens without errors', async () => {
    const browser = await launch();
    try {
      const page = await open(browser, '/admin', { session: await signIn(fx, 'admin'), width: 1280 });
      const labels = await page.evaluate(() => [...new Set([...document.querySelectorAll('nav button, aside button')].map((b) => b.textContent.trim()).filter((t) => t && t.length < 30))]);
      assert.ok(labels.length >= 12, 'admin menu has its screens');
      for (const l of labels.filter((x) => !/خروج|دخول|بوابة|المتجر$/.test(x))) {
        await click(page, l, true);
        await sleep(1200);
      }
      assert.deepEqual(page.errs, []);
    } finally {
      await browser.close();
    }
  });

  test('anonymous visitor cannot open the admin panel', async () => {
    const browser = await launch();
    try {
      const page = await open(browser, '/admin', { width: 1200 });
      assert.match(await text(page), /تسجيل دخول إدارة سوقنا/);
    } finally {
      await browser.close();
    }
  });
}
