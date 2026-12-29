#!/usr/bin/env node
// Checks for the YayBoost product page (docs/yayboost.html).
//
//   node build.mjs && node tests/pages/yayboost.test.mjs
//
// The page shares its script and styles with YayPricing, whose checks cover
// how the buy box, the bar, the tabs and the dialog behave. These cover what
// is this page's own: its facts, its pictures and the parts without ratings.

import { launch, open, settle, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const PAGE = 'yayboost';
const browser = await launch();
const close = (h) => h.context.close();

group('Content');

await check('no words or pictures of YayPricing are left outside the related plugins, and no rating is claimed for YayBoost', async () => {
  const h = await open(browser, PAGE);
  const r = await h.page.evaluate(() => {
    const main = document.querySelector('main').cloneNode(true);
    main.querySelector('.related').remove();
    return { pricing: /yaypricing/i.test(main.innerHTML), rated: Boolean(main.querySelector('.stars, .histogram')), title: document.title };
  });
  expect(!r.pricing, 'YayPricing is still named');
  expect(!r.rated, 'the page shows a rating');
  expect(r.title.startsWith('YayBoost'), `title is "${r.title}"`);
  expect(!h.errors.length, h.errors.join('; '));
  await close(h);
});

await check('the header, the shop and YayPricing lead to the page', async () => {
  for (const from of ['index', 'shop', 'yaypricing']) {
    const h = await open(browser, from);
    const n = await h.page.locator('a[href="yayboost.html"]').count();
    expect(n >= (from === 'index' ? 1 : 2), `${from}: ${n} links`);
    await close(h);
  }
});

group('Pictures');

await check('every picture is the site\'s own and arrives; features use their narrow form up to 860px and keep their shape', async () => {
  for (const width of [390, 768, 1280]) {
    const h = await open(browser, PAGE, { width });
    await settle(h.page);
    const r = await h.page.evaluate(() => ({
      broken: [...document.querySelectorAll('main img')].filter((i) => !i.naturalWidth || /^https?:/.test(i.currentSrc)).map((i) => i.src),
      features: [...document.querySelectorAll('.feature__media img')].map((i) => {
        const b = i.getBoundingClientRect();
        return { src: i.currentSrc.split('/').pop(), alt: i.alt, off: Math.abs(b.width / b.height - i.naturalWidth / i.naturalHeight) };
      }),
    }));
    expect(!r.broken.length, `${width}px: ${r.broken.join(', ')}`);
    expect(r.features.length === 6, `${width}px: ${r.features.length} feature pictures`);
    for (const f of r.features) {
      expect(f.src.endsWith('-phone.webp') === width <= 860, `${width}px shows ${f.src}`);
      expect(f.alt && f.off < 0.02, `${width}px: ${f.src} is stretched or has no alt`);
    }
    await close(h);
  }
});

group('Layout');

await check('no sideways scroll from 320px to 1300px with each tab open', async () => {
  for (const tab of ['reviews', 'changelog', 'faq']) {
    const h = await open(browser, PAGE, { width: 320, hash: `#${tab}` });
    for (let width = 320; width <= 1300; width += 20) {
      await h.page.setViewportSize({ width, height: 900 });
      const over = await overflowOffenders(h.page);
      expect(!over.length, `${tab} at ${width}px: ${over.join(', ')}`);
    }
    await close(h);
  }
});

await check('all five quotations show, with and without script, and the summary stands beside them only on a wide screen', async () => {
  for (const [width, js] of [[1280, true], [390, true], [1280, false]]) {
    const h = await open(browser, PAGE, { width, js });
    expect(await h.page.locator('.review:visible').count() === 5, `${width}px, script ${js}: not all five`);
    const s = await h.page.locator('.reviews__summary').boundingBox();
    const l = await h.page.locator('.reviews__list').boundingBox();
    expect((l.x > s.x + s.width) === (width === 1280), `${width}px: summary misplaced`);
    await close(h);
  }
});

await browser.close();
process.exit(report());
