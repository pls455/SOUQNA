import test from 'node:test';
import assert from 'node:assert/strict';
import { launch, open, click, text, sleep } from '../lib/browser.mjs';
import { sql } from '../lib/fixture.mjs';
import { IDS } from '../lib/env.mjs';

export function guestTests() {
  test('guest: add to cart and place an order on a store', async () => {
    const before = (await sql(`select count(*)::int c from orders where store_id='${IDS.store}'`))[0].c;
    const browser = await launch();
    try {
      const page = await open(browser, '/store/zzqa_store');
      assert.ok(await click(page, 'أضف للسلة'), 'add-to-cart button exists');
      await sleep(900);
      await click(page, 'السلة');
      await sleep(1500);
      await click(page, 'إتمام');
      await sleep(1500);
      const inputs = await page.$$('input');
      await inputs[0].type('zzqa عميل');
      await inputs[1].type('0599111222');
      await page.select('select', await page.evaluate(() => [...document.querySelector('select').options].find((o) => o.value)?.value));
      await inputs[2].type('zzqa شارع');
      await click(page, 'إرسال الطلب داخل المنصة');
      await sleep(4500);
      assert.match(await text(page), /#SG-\d+/, 'order number shown');
      const after = (await sql(`select count(*)::int c from orders where store_id='${IDS.store}'`))[0].c;
      assert.equal(after, before + 1, 'order saved in the database');
      assert.deepEqual(page.errs, [], 'no page errors or failed requests');
    } finally {
      await browser.close();
    }
  });
}
