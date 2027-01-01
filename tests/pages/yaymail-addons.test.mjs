#!/usr/bin/env node
// Checks for the list of YayMail's addons (docs/yaymail-addons.html), made from
// src/addons.json. The addons' own pages have yaymail-addon-pages.test.mjs.
//
//   node build.mjs && node tests/pages/yaymail-addons.test.mjs

import { readFileSync } from 'node:fs';
import { ADDON_PAGES as pages, launch, open, settle, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const ROOT = new URL('../../', import.meta.url);
const LIST = 'yaymail-addons';
const addons = JSON.parse(readFileSync(new URL('src/addons.json', ROOT), 'utf8'));
const browser = await launch();
const close = (h) => h.context.close();
const shown = (h) => h.page.locator('.shop-card:visible').count();

group('YayMail addons: the data');

await check('every addon has its own id and address, a name, a sentence and prices that rise with the sites', async () => {
  const bad = [];
  for (const key of ['id', 'live', 'name']) if (new Set(addons.map((a) => a[key])).size !== addons.length) bad.push(`${key} is used twice`);
  for (const a of addons) {
    if (!a.text || a.text.length > 75) bad.push(`${a.id}: text`);
    for (const list of [a.annual, a.lifetime]) if (list.length !== 3 || !(list[0] < list[1] && list[1] < list[2])) bad.push(`${a.id}: ${list}`);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

group('YayMail addons: the list');

await check('the first 24 stand there, "Show all" brings the rest and the keyboard goes on with the first new one', async () => {
  const h = await open(browser, LIST);
  expect(await shown(h) === 24, `${await shown(h)} at first`);
  await h.page.click('[data-shop-all]');
  expect(await shown(h) === addons.length, `${await shown(h)} of ${addons.length}`);
  expect(!await h.page.isVisible('[data-shop-all]'), 'the button stays');
  expect(await h.page.evaluate(() => document.activeElement.dataset.featured) === '25', 'focus');
  await close(h);
});

await check('each tab shows as many addons as it says, and all of them together are the list', async () => {
  const h = await open(browser, LIST);
  let sum = 0;
  for (const tab of await h.page.locator('.shop-tab:not([data-cat="All"])').all()) {
    await tab.click();
    const said = Number((await tab.textContent()).match(/\d+/)[0]);
    expect(await shown(h) === said, `${await tab.textContent()}: ${await shown(h)} shown`);
    sum += said;
  }
  expect(sum === addons.length, `${sum} in the tabs`);
  await close(h);
});

await check('search looks through all addons, says so, and an empty result offers a way back', async () => {
  const h = await open(browser, LIST);
  await h.page.fill('[data-shop-search]', 'colissimo');
  expect(await shown(h) === 1, `${await shown(h)} for colissimo`);
  await h.page.waitForFunction(() => /1 addon matches/.test(document.querySelector('[data-shop-status]').textContent));
  await h.page.fill('[data-shop-search]', 'zzzz');
  expect(/No addons match "zzzz"/.test(await h.page.textContent('.shop-empty')), 'empty state');
  await h.page.click('[data-shop-clear]');
  expect(await shown(h) === 24, 'after clearing');
  await close(h);
});

await check('without script all addons are listed', async () => {
  const h = await open(browser, LIST, { js: false });
  expect(await shown(h) === addons.length, `${await shown(h)}`);
  await close(h);
});

await check('a card leads to the page here once there is one, otherwise to yaycommerce.com', async () => {
  const h = await open(browser, LIST);
  const links = await h.page.$$eval('.shop-card', (all) => all.map((a) => a.getAttribute('href')));
  addons.forEach((a, i) => {
    const own = `yaymail-addon-${a.id}`;
    const want = pages.includes(own) ? `${own}.html` : `https://yaycommerce.com/yaymail-addons/${a.live}/`;
    expect(links[i] === want, `${a.id}: ${links[i]}`);
  });
  await close(h);
});

await check('no sideways scroll from 320px to 1440px, and every picture loads and has words', async () => {
  const h = await open(browser, LIST, { width: 320 });
  const bad = [];
  for (let width = 320; width <= 1440; width += 40) {
    await h.page.setViewportSize({ width, height: 900 });
    const who = await overflowOffenders(h.page);
    if (who.length) bad.push(`${width}px: ${who[0]}`);
  }
  await settle(h.page);
  const pictures = await h.page.$$eval('main img', (all) => all.filter((img) => img.checkVisibility()).map((img) => ({
    src: img.getAttribute('src'), loads: img.naturalWidth > 0, silent: !img.alt && !!img.closest('.lp, .gallery, .addons-step, .addons-rule'),
  })));
  for (const one of pictures) if (!one.loads || one.silent) bad.push(`${one.src} ${one.loads ? 'has no alt' : 'does not load'}`);
  expect(bad.length === 0, bad.slice(0, 5).join(' ; '));
  expect(h.errors.length === 0, h.errors.join(' ; '));
  await close(h);
});

await browser.close();
report();
