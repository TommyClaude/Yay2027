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
    const bad = await h.page.evaluate(() => [...document.querySelectorAll('.gallery img, .lp img')].flatMap((img) => {
      const src = img.getAttribute('src'), box = img.getBoundingClientRect(), out = [];
      if (!src.startsWith('assets/')) out.push(`${src} is remote`);
      if (!img.naturalWidth) out.push(`${src} does not load`);
      if (!img.alt) out.push(`${src} has no alt`);
      if (img.closest('.lp') && getComputedStyle(img).objectFit !== 'cover' && Math.abs(box.width / box.height - 1400 / 940) > 0.02) out.push(`${src} is stretched`);
      return out;
    }));
    const count = await h.page.locator('.lp img').count();
    await close(h);
    expect(count === 17, `${count} feature pictures`);
    expect(bad.length === 0, `${width}px: ${bad.join(' ; ')}`);
  }
});

await check('the part made by the landing page tool is connected to the site: buttons, support, jump links, questions, swiped cards', async () => {
  const h = await open(browser, PAGE, { width: 390 });
  const seen = await h.page.evaluate(() => ({
    buy: [...document.querySelectorAll('.lp a[data-product="yaycheckout"]')].map((a) => a.getAttribute('href')).join(),
    loose: [...document.querySelectorAll('.lp a')].filter((a) => { const to = a.getAttribute('href'); return !to || (to.startsWith('#') && !document.getElementById(to.slice(1))); }).map((a) => a.textContent),
    support: document.querySelectorAll('.lp a[href="support.html"]').length,
    rows: [...document.querySelectorAll('.yay-swipe')].map((row) => row.scrollWidth > row.clientWidth + 100 && new Set([...row.querySelectorAll('.wp-block-column')].map((c) => Math.round(c.getBoundingClientRect().top))).size === 1),
    open: document.querySelectorAll('.yay-question[open]').length,
    raw: document.querySelectorAll('blocks').length,
  }));
  await h.page.locator('.yay-question summary').nth(1).click();
  const now = await h.page.locator('.yay-question[open]').count();
  await close(h);
  expect(seen.buy === 'checkout.html?item=yaycheckout,checkout.html?item=yaycheckout', `buy buttons lead to ${seen.buy}`);
  expect(!seen.loose.length, `links to nowhere: ${seen.loose.join(', ')}`);
  expect(seen.support === 1 && seen.raw === 0, 'the support link or the blocks are missing');
  expect(seen.rows.length === 2 && seen.rows.every(Boolean), `swiped rows: ${seen.rows}`);
  expect(seen.open === 1 && now === 2, 'the questions do not open');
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

await check('the changelog is all on the page: a button opens it and nothing in it leads away', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const r = await h.page.evaluate(() => ({ opener: document.querySelector('[data-changelog-open]').tagName, links: document.querySelectorAll('[data-changelog] a').length, entries: [...document.querySelectorAll('.changelog ul')].map((ul) => ul.children.length).join() }));
  const pages = h.context.pages().length;
  await h.page.click('[data-changelog-open]');
  const after = h.context.pages().length;
  await close(h);
  expect(r.opener === 'BUTTON' && r.links === 0 && r.entries === '21,19' && after === pages, JSON.stringify({ ...r, pages, after }));
});

await check('the page says nothing of a free version and links to none, and a paid plan is chosen on arrival', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const found = await h.page.evaluate(() => {
    const parts = [...document.querySelectorAll('main, dialog, .sticky-buy')];
    const words = parts.map((el) => el.textContent.replace(/\s+/g, ' ')).join(' ') + document.title + document.querySelector('meta[name="description"]').content;
    return {
      out: parts.flatMap((el) => [...el.querySelectorAll('a[href*="wordpress.org"]')].map((a) => a.href)),
      words: words.match(/.{0,30}(free (version|plugin|edition|plan)|for free|try it free|\$0(?![.\d])|Yay\w+ Pro\b|with Pro\b|\bPro (adds|counts|gives)|\bPro:|\blite version).{0,20}/gi) || [],
      price: document.querySelector('[data-cta-label]').textContent,
    };
  });
  await close(h);
  expect(!found.out.length && !found.words.length, [...found.out, ...found.words].join(' ; '));
  expect(/\$99/.test(found.price), `the button says "${found.price}"`);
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
