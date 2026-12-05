import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, open, click, text, sleep, moreMenu } from '../lib/browser.mjs';
import { sql, signIn } from '../lib/fixture.mjs';
import { IDS } from '../lib/env.mjs';

export function merchantTests(fx) {
  test('merchant: add a product, see it in the list and in the database', async () => {
    const browser = await launch();
    try {
      const page = await open(browser, '/merchant', { session: await signIn(fx, 'merch') });
      await click(page, 'المنتجات', true);
      await sleep(1200);
      await click(page, 'منتج جديد');
      await sleep(1000);
      await page.type('input[placeholder="مثال: زيتون أخضر مكبوس"]', 'zzqa e2e منتج');
      await page.select('select', await page.evaluate(() => [...document.querySelector('select').options].find((o) => o.value)?.value));
      const nums = await page.$$('input[type=number]');
      await nums[0].type('25');
      await nums[2].click({ clickCount: 3 });
      await nums[2].type('7');
      await click(page, 'حفظ المنتج');
      await sleep(3000);
      assert.match(await text(page), /zzqa e2e منتج/);
      const rows = await sql(`select price, stock from products where store_id='${IDS.store}' and name='zzqa e2e منتج'`);
      assert.equal(rows.length, 1);
      assert.equal(Number(rows[0].price), 25);
      assert.deepEqual(page.errs, []);
    } finally {
      await browser.close();
    }
  });

  test('merchant: every portal screen opens without errors', async () => {
    const browser = await launch();
    try {
      const page = await open(browser, '/merchant', { session: await signIn(fx, 'merch') });
      for (const t of ['الرئيسية', 'المنتجات', 'الطلبات', 'الإحصائيات']) {
        assert.ok(await click(page, t, true), t);
        await sleep(1200);
      }
      for (const t of ['المراجعات', 'الإعلانات', 'الكوبونات', 'الباقات والاشتراك', 'فريق العمل', 'الإبلاغ عن مشكلة', 'إعدادات المتجر']) {
        assert.ok(await moreMenu(page, t), t);
      }
      assert.deepEqual(page.errs, []);
    } finally {
      await browser.close();
    }
  });
}
