import puppeteer from 'puppeteer-core';
import { BASE, CHROME, AUTH_KEY } from './env.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  return puppeteer.launch({ executablePath: CHROME, args: ['--no-sandbox'], headless: 'new' });
}

/** Opens a page, optionally signed in with a Supabase session. Collects page errors and 4xx/5xx responses. */
export async function open(browser, path, { session = null, width = 420 } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height: 900 });
  page.errs = [];
  page.on('dialog', (d) => d.accept()); // the app asks for confirm() before destructive actions
  page.on('pageerror', (e) => page.errs.push('pageerror: ' + String(e).slice(0, 120)));
  page.on('response', (r) => {
    if (r.status() >= 400 && !/favicon/.test(r.url())) page.errs.push(`${r.status()} ${r.url().replace(/\?.*/, '').slice(-70)}`);
  });
  if (session) {
    await page.evaluateOnNewDocument((k, v) => localStorage.setItem(k, v), AUTH_KEY, JSON.stringify(session));
  }
  await page.goto(BASE + path, { waitUntil: 'networkidle2' });
  await sleep(1800);
  return page;
}

export const text = (p) => p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));

export const click = (p, label, exact = false) =>
  p.evaluate(
    (t, ex) => {
      const el = [...document.querySelectorAll('button,a,[role=button],[role=tab],label')].find((x) =>
        ex ? x.textContent.trim() === t : x.textContent.trim().includes(t)
      );
      if (el) el.click();
      return !!el;
    },
    label,
    exact
  );

/** Opens an entry of the merchant "المزيد" menu. */
export async function moreMenu(page, label) {
  await click(page, 'المزيد', true);
  await sleep(700);
  const ok = await click(page, label);
  await sleep(1500);
  return ok;
}
