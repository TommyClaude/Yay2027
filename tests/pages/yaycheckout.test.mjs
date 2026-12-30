#!/usr/bin/env node
// Checks for the YayCheckout product page (docs/yaycheckout.html). Buying, the
// purchase bar and the sweeps of shared parts are covered by the YayPricing
// file: all product pages use product.css and product.js. Here is what differs.
//
//   node build.mjs && node tests/pages/yaycheckout.test.mjs

import { launch, open, settle, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const PAGE = 'yaycheckout';
const browser = await launch();
const close = (h) => h.context.close();

group('YayCheckout');

await check('no sideways scroll every 20px from 320px to 1300px, with the changelog closed and open', async () => {
  const bad = [];
  for (const [from, to] of [[320, 1020], [1030, 1300]]) {
    const h = await open(browser, PAGE, { width: from });
    for (let width = from; width <= to; width += 20) {
      await h.page.setViewportSize({ width, height: 900 });
      for (const log of [false, true]) {
        await h.page.evaluate((show) => document.querySelector(show ? '[data-changelog-open]' : '[data-changelog-close]').click(), log);
        const who = await overflowOffenders(h.page);
        if (who.length) bad.push(`${width}px, changelog ${log ? 'open' : 'closed'}: ${who[0]}`);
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
    const bad = await h.page.evaluate(() => [...document.querySelectorAll('.gallery img, .showcase img, .basics img, .closing img')].flatMap((img) => {
      const src = img.getAttribute('src'), box = img.getBoundingClientRect(), out = [];
      if (!src.startsWith('assets/')) out.push(`${src} is remote`);
      if (!img.naturalWidth) out.push(`${src} does not load`);
      if (!img.alt) out.push(`${src} has no alt`);
      if (img.closest('.showcase, .basics') && getComputedStyle(img).objectFit !== 'cover' && Math.abs(box.width / box.height - 1400 / 940) > 0.02) out.push(`${src} is stretched`);
      return out;
    }));
    const count = await h.page.locator('.showcase img, .basics img').count();
    await close(h);
    expect(count === 16, `${count} feature pictures`);
    expect(bad.length === 0, `${width}px: ${bad.join(' ; ')}`);
  }
});

await check('"See what\'s new" opens the changelog, Escape and the close button shut it and give focus back, #changelog opens it, and choosing a plan sets the price', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const isOpen = (page) => page.evaluate(() => document.querySelector('[data-changelog]').open);
  expect(!await isOpen(h.page), 'the changelog is open on arrival');
  for (const shut of [() => h.page.keyboard.press('Escape'), () => h.page.click('[data-changelog-close]')]) {
    await h.page.click('[data-changelog-open]');
    expect(await isOpen(h.page), 'the link does not open the changelog');
    await shut();
    expect(!await isOpen(h.page), 'the changelog stays open');
    // The browser reports the closing a moment after it.
    const back = await h.page.waitForFunction(() => document.activeElement.matches('[data-changelog-open]') && !document.documentElement.classList.contains('is-modal-open'), null, { timeout: 2000 }).then(() => true, () => false);
    expect(back, 'focus or scrolling does not come back');
  }
  await h.page.click('[data-billing="lifetime"]');
  const label = await h.page.textContent('[data-cta-label]');
  expect(/\$299/.test(label), `lifetime button: ${label}`);
  expect(h.errors.length === 0, h.errors.join(' | '));
  await close(h);
  const linked = await open(browser, PAGE, { width: 1440, hash: '#changelog' });
  expect(await isOpen(linked.page), '#changelog does not open the changelog');
  await close(linked);
});

await check('Free against Pro: what Free leaves out says so in words, has no tick and is easy to read', async () => {
  for (const width of [390, 768, 1440]) {
    const h = await open(browser, PAGE, { width });
    const cells = await h.page.evaluate(() => [...document.querySelectorAll('.versus__none')].map((el) => {
      const box = el.getBoundingClientRect();
      return { row: el.closest('tr').querySelector('th').textContent.trim(), column: el.closest('td').dataset.label, text: el.textContent.trim(), tick: !!el.querySelector('svg'), lines: Math.round(box.height / parseFloat(getComputedStyle(el).lineHeight)), color: getComputedStyle(el).color };
    }));
    await close(h);
    expect(cells.map((c) => c.row).join() === 'Address suggestions,Import from other plugins,Export and import', `${width}px: ${cells.map((c) => c.row)}`);
    for (const c of cells) expect(c.column === 'Free' && c.text === 'Not included' && !c.tick && c.lines === 1 && c.color === 'rgb(100, 105, 112)', `${width}px: ${JSON.stringify(c)}`);
  }
});

await check('the changelog is all on the page: a button opens it and nothing in it leads away', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const r = await h.page.evaluate(() => ({ opener: document.querySelector('[data-changelog-open]').tagName, links: document.querySelectorAll('[data-changelog] a').length, entries: [...document.querySelectorAll('.changelog ul')].map((ul) => ul.children.length).join() }));
  const pages = h.context.pages().length;
  await h.page.click('[data-changelog-open]');
  const after = h.context.pages().length;
  await close(h);
  expect(r.opener === 'BUTTON' && r.links === 0 && r.entries === '21,19' && after === pages, JSON.stringify({ ...r, pages, after }));
});

await check('no link leads to the free plugin', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const links = await h.page.evaluate(() => [...document.querySelectorAll('main a[href*="wordpress.org/plugins"]')].map((a) => a.href));
  await close(h);
  expect(links.length === 0, links.join());
});

await check('no word of the table runs out of its cell on small phones', async () => {
  for (const width of [320, 355, 390]) {
    const h = await open(browser, PAGE, { width });
    const out = await h.page.evaluate(() => [...document.querySelectorAll('.versus__what, .versus__none')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim()));
    await close(h);
    expect(out.length === 0, `${width}px: ${out}`);
  }
});

await check('nothing of the YayBoost page is left behind, and the site links here', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const left = await h.page.evaluate(() => { const main = document.querySelector('main').cloneNode(true); main.querySelector('.related').remove(); return main.innerHTML.match(/yayboost\.(png|html)|yayboost\/|data-product="(?!yaycheckout)[^"]*"|boosters/gi); });
  await close(h);
  expect(!left, `left over: ${left}`);
  for (const [name, selector] of [['shop', '.shop-card[data-plugin="YayCheckout"]'], ['index', '.mega-row[href="yaycheckout.html"]'], ['index', '.plugin-row[href="yaycheckout.html"]'], ['yayboost', '.related a[href="yaycheckout.html"]']]) {
    const from = await open(browser, name, { width: 1440 });
    const href = await from.page.locator(selector).first().getAttribute('href');
    await close(from);
    expect(href === 'yaycheckout.html', `${name} links to ${href}`);
  }
});

await browser.close();
report();
