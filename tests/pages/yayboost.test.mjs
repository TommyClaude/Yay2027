#!/usr/bin/env node
// Checks for the YayBoost product page (docs/yayboost.html). Buying, the
// purchase bar and the sweeps of shared parts are covered by the YayPricing
// file: both pages use product.css and product.js. Here is what differs.
//
//   node build.mjs && node tests/pages/yayboost.test.mjs

import { launch, open, settle, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const PAGE = 'yayboost';
const browser = await launch();
const close = (h) => h.context.close();

group('YayBoost');

await check('no sideways scroll every 20px from 320px to 1300px, with both tabs', async () => {
  const bad = [];
  for (const [from, to] of [[320, 1020], [1030, 1300]]) {
    const h = await open(browser, PAGE, { width: from });
    for (let width = from; width <= to; width += 20) {
      await h.page.setViewportSize({ width, height: 900 });
      for (const tab of ['faq', 'changelog']) {
        await h.page.evaluate((id) => document.getElementById(id).click(), `tab-${tab}`);
        const who = await overflowOffenders(h.page);
        if (who.length) bad.push(`${width}px, ${tab}: ${who[0]}`);
      }
    }
    await close(h);
  }
  expect(bad.length === 0, bad.slice(0, 5).join(' ; '));
});

await check('every picture is served by the site, loads, says what it shows and keeps its proportions', async () => {
  for (const width of [390, 1440]) {
    const h = await open(browser, PAGE, { width });
    await settle(h.page);
    const bad = await h.page.evaluate(() => [...document.querySelectorAll('.gallery img, .showcase img')].flatMap((img) => {
      const src = img.getAttribute('src'), box = img.getBoundingClientRect(), out = [];
      if (!src.startsWith('assets/')) out.push(`${src} is remote`);
      if (!img.naturalWidth) out.push(`${src} does not load`);
      if (!img.alt) out.push(`${src} has no alt`);
      if (img.closest('.showcase') && getComputedStyle(img).objectFit !== 'cover' && Math.abs(box.width / box.height - 1400 / 940) > 0.02) out.push(`${src} is stretched`);
      return out;
    }));
    const count = await h.page.locator('.showcase img').count();
    await close(h);
    expect(count === 15, `${count} feature pictures`);
    expect(bad.length === 0, `${width}px: ${bad.join(' ; ')}`);
  }
});

await check('FAQ is open first, the arrow keys reach the changelog, #changelog opens it, and choosing a plan sets the price', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const shown = (page) => page.evaluate(() => [...document.querySelectorAll('[data-tabpanel]')].filter((p) => !p.hidden).map((p) => p.dataset.tabpanel).join());
  expect(await shown(h.page) === 'faq', `opens on ${await shown(h.page)}`);
  await h.page.focus('#tab-faq');
  await h.page.keyboard.press('ArrowRight');
  expect(await shown(h.page) === 'changelog', `arrow key shows ${await shown(h.page)}`);
  await h.page.click('[data-billing="lifetime"]');
  const label = await h.page.textContent('[data-cta-label]');
  expect(/\$299/.test(label), `lifetime button: ${label}`);
  expect(h.errors.length === 0, h.errors.join(' | '));
  await close(h);
  const linked = await open(browser, PAGE, { width: 1440, hash: '#changelog' });
  expect(await shown(linked.page) === 'changelog', `#changelog shows ${await shown(linked.page)}`);
  await close(linked);
});

await check('nothing of YayPricing is left but its related card, and the site links here', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const left = await h.page.evaluate(() => { const main = document.querySelector('main').cloneNode(true); main.querySelector('.related').remove(); return /yaypricing/i.test(main.innerHTML); });
  await close(h);
  expect(!left, 'YayPricing is named outside the related plugins');
  for (const [name, selector] of [['shop', '.shop-card[data-plugin="YayBoost"]'], ['index', '.mega-row[href="yayboost.html"]'], ['yaypricing', '.related a[href="yayboost.html"]']]) {
    const from = await open(browser, name, { width: 1440 });
    const href = await from.page.locator(selector).first().getAttribute('href');
    await close(from);
    expect(href === 'yayboost.html', `${name} links to ${href}`);
  }
});

await browser.close();
report();
