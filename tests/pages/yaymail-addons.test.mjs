#!/usr/bin/env node
// Checks for the list of YayMail's addons (docs/yaymail-addons.html) and the
// pages of the addons (docs/yaymail-addon-*.html), all made from src/addons.json.
//
//   node build.mjs && node tests/pages/yaymail-addons.test.mjs

import { readFileSync, readdirSync } from 'node:fs';
import { launch, open, settle, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const ROOT = new URL('../../', import.meta.url);
const LIST = 'yaymail-addons';
const addons = JSON.parse(readFileSync(new URL('src/addons.json', ROOT), 'utf8'));
const pages = readdirSync(new URL('src/pages', ROOT)).filter((f) => f.startsWith('yaymail-addon-')).map((f) => f.slice(0, -5));
const browser = await launch();
const close = (h) => h.context.close();
const shown = (h) => h.page.locator('.shop-card:visible').count();
const usd = (n) => `$${n.toLocaleString('en-US')}`;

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

group('YayMail addons: every page');

for (const name of [LIST, ...pages]) {
  await check(`${name}: no sideways scroll from 320px to 1440px, and every picture loads and has words`, async () => {
    const h = await open(browser, name, { width: 320 });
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
}

for (const name of pages) {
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
    for (let width = 320; width <= 1440; width += 20) {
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

await browser.close();
report();
