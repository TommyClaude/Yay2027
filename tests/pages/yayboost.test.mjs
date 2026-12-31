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
    expect(count === 19, `${count} feature pictures`);
    expect(bad.length === 0, `${width}px: ${bad.join(' ; ')}`);
  }
});

await check('no button or link leads to the free version, no table compares it, and the last panel has one button', async () => {
  for (const width of [390, 1440]) {
    const h = await open(browser, PAGE, { width });
    const seen = await h.page.evaluate(() => ({
      free: [...document.querySelectorAll('main a')].filter((a) => /wordpress\.org\/plugins\/[\w-]+\/$/.test(a.href) && /\bfree\b/i.test(a.textContent)).length,
      tables: document.querySelectorAll('.versus').length,
      closing: document.querySelectorAll('.yay-closing a').length,
    }));
    await close(h);
    expect(seen.free === 0, `${width}px: ${seen.free} links to the free version`);
    expect(seen.tables === 0, `${width}px: the Free against Pro table is back`);
    expect(seen.closing === 1, `${width}px: ${seen.closing} buttons at the end`);
  }
});

await check('the part made by the landing page tool is connected to the site: buttons, support, jump links, questions, swiped cards', async () => {
  const h = await open(browser, PAGE, { width: 390 });
  const seen = await h.page.evaluate(() => ({
    buy: [...document.querySelectorAll('.lp a[data-product="yayboost"]')].map((a) => a.getAttribute('href')).join(),
    loose: [...document.querySelectorAll('.lp a')].filter((a) => { const to = a.getAttribute('href'); return !to || (to.startsWith('#') && !document.getElementById(to.slice(1))); }).map((a) => a.textContent),
    support: document.querySelectorAll('.lp a[href="support.html"]').length,
    rows: [...document.querySelectorAll('.yay-swipe')].map((row) => row.scrollWidth > row.clientWidth + 100 && new Set([...row.querySelectorAll('.wp-block-column, .yay-review')].map((c) => Math.round(c.getBoundingClientRect().top))).size === 1),
    open: document.querySelectorAll('.yay-question[open]').length,
    raw: document.querySelectorAll('blocks').length,
  }));
  await h.page.locator('.yay-question summary').nth(1).click();
  const now = await h.page.locator('.yay-question[open]').count();
  await close(h);
  expect(seen.buy === 'checkout.html?item=yayboost', `the closing button leads to ${seen.buy}`);
  expect(!seen.loose.length, `links to nowhere: ${seen.loose.join(', ')}`);
  expect(seen.support === 1 && seen.raw === 0, 'the support link or the blocks are missing');
  expect(seen.rows.length === 4 && seen.rows.every(Boolean), `swiped rows: ${seen.rows}`);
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

await check('the changelog keeps visitors on the page: every release is listed, nothing in it or its link leads away, and its last line can be reached', async () => {
  for (const width of [390, 1440]) {
    const h = await open(browser, PAGE, { width });
    const link = await h.page.evaluate(() => { const a = document.querySelector('[data-changelog-open]'); return [a.tagName, a.closest('a') ? 'in a link' : ''].join(); });
    expect(link === 'BUTTON,', `"See what's new" is ${link}`);
    const tabs = [];
    h.context.on('page', () => tabs.push(1));
    const before = h.page.url();
    await h.page.click('[data-changelog-open]');
    await h.page.waitForTimeout(300);
    expect(!tabs.length && h.page.url() === before, 'the click leaves the page');
    const log = await h.page.evaluate(() => {
      const box = document.querySelector('[data-changelog]');
      const last = box.querySelector('.changelog > :last-child li:last-child');
      last.scrollIntoView({ block: 'end' });
      const r = last.getBoundingClientRect(), d = box.getBoundingClientRect(), c = box.querySelector('.modal__close').getBoundingClientRect();
      return { links: box.querySelectorAll('a').length, versions: [...box.querySelectorAll('.changelog__ver strong')].map((v) => v.textContent).join(), seen: r.bottom <= Math.min(d.bottom, innerHeight) + 1, close: c.top >= 0 && c.bottom <= innerHeight };
    });
    await close(h);
    expect(log.links === 0, `${log.links} links in the changelog`);
    expect(log.versions === '1.4.1,1.4.0,1.3.0,1.2.0,1.1.0,1.0.0', log.versions);
    expect(log.seen && log.close, `${width}px: the last line or the close button is out of reach`);
  }
});

await check('one button to buy at a time: the purchase bar steps aside where the page has its own', async () => {
  for (const width of [390, 1440]) {
    const h = await open(browser, PAGE, { width });
    const seen = await h.page.evaluate(async () => {
      document.documentElement.style.scrollBehavior = 'auto';
      const bar = document.querySelector('.sticky-buy');
      const shown = (el) => { const r = el.getBoundingClientRect(); return r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
      const others = [...document.querySelectorAll('.buybox [data-buy], main a[data-product], a.wp-block-button__link[data-product]')].filter((el) => !el.closest('.sticky-buy'));
      let two = 0, up = 0;
      for (let y = 0; y < document.documentElement.scrollHeight; y += 200) {
        scrollTo(0, y);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        if (!bar.hidden) up += 1;
        if (!bar.hidden && others.some(shown)) two += 1;
      }
      return { two, up };
    });
    await close(h);
    expect(seen.up > 5, `${width}px: the purchase bar is up at ${seen.up} places`);
    expect(seen.two === 0, `${width}px: two buttons to buy at ${seen.two} places`);
  }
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
