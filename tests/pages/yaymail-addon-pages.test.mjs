#!/usr/bin/env node
// Checks for the pages of YayMail's addons (docs/yaymail-addon-*.html), each one
// of them, made from src/addons.json. Four pages are open at a time.
//
//   node build.mjs && node tests/pages/yaymail-addon-pages.test.mjs
//   node tests/pages/yaymail-addon-pages.test.mjs dokan blocksy     only these

import { readFileSync } from 'node:fs';
import { ADDON_PAGES, launch, open, settle, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const addons = JSON.parse(readFileSync(new URL('../../src/addons.json', import.meta.url), 'utf8'));
const only = process.argv.slice(2);
const pages = ADDON_PAGES.filter((name) => !only.length || only.includes(name.replace('yaymail-addon-', '')));
// Phones closely, then a little around each width where the layout changes.
const WIDTHS = [320, 340, 360, 375, 390, 414, 440, 480, 560, 640, 700, 760, 780, 860, 900, 960, 1000, 1040, 1100, 1180, 1240, 1300, 1440];
const browser = await launch();
const close = (h) => h.context.close();
const usd = (n) => `$${n.toLocaleString('en-US')}`;

group('YayMail addons: every page');

async function checkPage(name) {
  await check(`${name}: no sideways scroll from 320px to 1440px, and every picture loads and has words`, async () => {
    const h = await open(browser, name, { width: 320 });
    const bad = [];
    for (const width of WIDTHS) {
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

  const addon = addons.find((a) => `yaymail-addon-${a.id}` === name);

  await check(`${name}: its own prices in the buy box and the bar, and the same name and price at checkout`, async () => {
    const h = await open(browser, name);
    const agree = async (prices, what) => {
      for (const place of ['.tier', '.sticky-buy']) {
        const list = await h.page.$$eval(`${place} [data-tier-price]`, (all) => all.map((e) => e.textContent));
        expect(list.join() === prices.map(usd).join(), `${what}, ${place}: ${list}`);
      }
    };
    await agree(addon.annual, 'annual');
    await h.page.click('[data-billing="lifetime"]');
    await agree(addon.lifetime, 'lifetime');
    await h.page.locator('.tier').nth(1).click();
    const title = (await h.page.textContent('h1')).trim();
    const address = await h.page.getAttribute('.buybox [data-buy]', 'href');
    await close(h);

    const c = await open(browser, 'checkout', { hash: address.slice(address.indexOf('?')) });
    expect((await c.page.textContent('[data-item-name]')).trim() === title, await c.page.textContent('[data-item-name]'));
    expect(await c.page.textContent('[data-item-price]') === `$${addon.lifetime[1]}`, await c.page.textContent('[data-item-price]'));
    expect(/yaymail-addons\.png/.test(await c.page.$eval('[data-item-icon]', (e) => getComputedStyle(e).backgroundImage)), 'icon');
    await close(c);
  });

  await check(`${name}: nothing in the purchase bar overlaps, whatever the width and the plan, and a related card's sentence has room`, async () => {
    const h = await open(browser, name, { width: 320 });
    await h.page.click('[data-billing="lifetime"]');
    await h.page.locator('.tier').nth(1).click();
    const bad = [];
    for (const width of WIDTHS) {
      await h.page.setViewportSize({ width, height: 900 });
      bad.push(...await h.page.evaluate((w) => {
        const bar = document.querySelector('.sticky-buy');
        bar.hidden = false;
        // The words themselves, not their boxes: a name that does not wrap runs out of its box.
        const spans = [...bar.querySelector('.sticky-buy__inner').children].filter((e) => e.offsetWidth).map((e) => {
          const range = document.createRange();
          range.selectNodeContents(e);
          const box = e.getBoundingClientRect(), text = range.getBoundingClientRect();
          return { name: e.className || e.tagName, left: box.left, right: Math.max(box.right, text.right) };
        });
        const out = spans.slice(1).flatMap((e, i) => (spans[i].right > e.left + 1 ? [`${w}px: ${spans[i].name} runs into ${e.name}`] : []));
        for (const card of document.querySelectorAll('.related .plugin-card')) {
          const tag = card.querySelector('.plugin-card__tag');
          if (tag.clientWidth < card.clientWidth * 0.5) out.push(`${w}px: "${tag.textContent}" is squeezed`);
        }
        return out;
      }, width));
    }
    expect(bad.length === 0, bad.slice(0, 4).join(' ; '));
    await close(h);
  });

  await check(`${name}: never two buy buttons at once, one open question, no link that leads nowhere`, async () => {
    const h = await open(browser, name);
    const found = await h.page.evaluate(async () => {
      const inView = (a) => { const b = a.getBoundingClientRect(); return b.height > 0 && b.bottom > 0 && b.top < innerHeight; };
      let most = 0;
      for (let y = 0; y < document.body.scrollHeight; y += 300) {
        window.scrollTo({ top: y, behavior: 'instant' });
        await new Promise((done) => setTimeout(done, 40));
        most = Math.max(most, [...document.querySelectorAll('main a[data-product]')].filter(inView).length);
      }
      const links = [...document.querySelectorAll('main a')].map((a) => a.getAttribute('href') || '#');
      return { most, open: document.querySelectorAll('.yay-question[open]').length, loose: links.filter((to) => to.startsWith('#') && !document.getElementById(to.slice(1))) };
    });
    expect(found.most === 1, `${found.most} buy buttons at once`);
    expect(found.open === 1, `${found.open} questions open`);
    expect(found.loose.length === 0, found.loose.join());
    await close(h);
  });
}

const queue = [...pages];
await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) await checkPage(queue.shift()); }));

await browser.close();
report();
