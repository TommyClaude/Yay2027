#!/usr/bin/env node
// Checks for the YayMatik product page (docs/yaymatik.html). The sweeps of
// shared parts are covered by the YayPricing file: both pages use product.css
// and product.js. Here is what differs, its own prices among it.
//
//   node build.mjs && node tests/pages/yaymatik.test.mjs

import { launch, open, settle, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const PAGE = 'yaymatik';
const browser = await launch();
const close = (h) => h.context.close();

group('YayMatik');

await check('no sideways scroll every 20px from 320px to 1300px, with the changelog closed and open', async () => {
  const bad = [];
  for (const [from, to] of [[320, 1020], [1030, 1300]]) {
    const h = await open(browser, PAGE, { width: from });
    for (let width = from; width <= to; width += 20) {
      await h.page.setViewportSize({ width, height: 900 });
      for (const log of [false, true]) {
        await h.page.evaluate((show) => document.querySelector(show ? '[data-changelog-open]' : '[data-changelog-close]').click(), log);
        const who = await overflowOffenders(h.page);
        who.push(...await h.page.evaluate(() => [...document.querySelectorAll('dialog[open], dialog[open] .modal__body')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => `${e.className} scrolls sideways`)));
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
    expect(count === 20, `${count} feature pictures`);
    expect(bad.length === 0, `${width}px: ${bad.join(' ; ')}`);
  }
});

await check('the part made by the landing page tool is connected to the site: buttons, support, jump links, questions, swiped cards', async () => {
  const h = await open(browser, PAGE, { width: 390 });
  const seen = await h.page.evaluate(() => ({
    buy: [...document.querySelectorAll('.lp a[data-product="yaymatik"]')].map((a) => a.getAttribute('href')).join(),
    loose: [...document.querySelectorAll('.lp a')].filter((a) => { const to = a.getAttribute('href'); return !to || (to.startsWith('#') && !document.getElementById(to.slice(1))); }).map((a) => a.textContent),
    support: document.querySelectorAll('.lp a[href="support.html"]').length,
    rows: [...document.querySelectorAll('.yay-swipe')].map((row) => row.scrollWidth > row.clientWidth + 100 && new Set([...row.querySelectorAll('.wp-block-column')].map((c) => Math.round(c.getBoundingClientRect().top))).size === 1),
    open: document.querySelectorAll('.yay-question[open]').length,
    raw: document.querySelectorAll('blocks').length,
  }));
  await h.page.locator('.yay-question summary').nth(1).click();
  const now = await h.page.locator('.yay-question[open]').count();
  await close(h);
  expect(seen.buy === 'checkout.html?item=yaymatik,checkout.html?item=yaymatik', `buy buttons lead to ${seen.buy}`);
  expect(!seen.loose.length, `links to nowhere: ${seen.loose.join(', ')}`);
  expect(seen.support === 1 && seen.raw === 0, 'the support link or the blocks are missing');
  expect(seen.rows.length === 3 && seen.rows.every(Boolean), `swiped rows: ${seen.rows}`);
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
  expect(/\$199/.test(label), `lifetime button: ${label}`);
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
    expect(log.versions === '1.0.0', log.versions);
    expect(log.seen && log.close, `${width}px: the last line or the close button is out of reach`);
  }
});

await check('nothing on the page speaks of a free version or an edition, and the plan chosen at first is a paid one', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const out = await h.page.evaluate(() => {
    const own = [...document.querySelectorAll('main, dialog, .sticky-buy')].map((e) => { const c = e.cloneNode(true); c.querySelectorAll('.related').forEach((r) => r.remove()); return [c.textContent, ...[...c.querySelectorAll('[alt], [aria-label]')].map((x) => `${x.getAttribute('alt') || ''} ${x.getAttribute('aria-label') || ''}`)].join(' '); });
    const words = [document.title, document.querySelector('meta[name=description]').content, ...own].join(' ').replace(/free shipping/gi, '');
    return { words: words.match(/.{0,30}\b(free|lite|pro|upgrade to|\$0)\b.{0,30}/gi) || [], links: document.querySelectorAll('main a[href*="wordpress.org"], dialog a[href*="wordpress.org"]').length, plan: document.querySelector('.buybox .btn--primary').textContent.match(/\$\d+/)?.[0] };
  });
  await close(h);
  expect(out.words.length === 0, out.words.join(' ; '));
  expect(out.links === 0, `${out.links} links to wordpress.org`);
  expect(out.plan === '$59', `chosen: ${out.plan}`);
});

await check('nothing of the page it was made from is left, and the site links here', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const left = await h.page.evaluate(() => {
    const main = document.querySelector('main').cloneNode(true);
    main.querySelector('.related').remove();
    return { others: /yay(pricing|boost)/i.test(main.innerHTML), free: main.querySelectorAll('a[href*="wordpress.org"]').length };
  });
  await close(h);
  expect(!left.others, 'another plugin is named outside the related plugins');
  expect(left.free === 0, `${left.free} links to wordpress.org`);
  for (const [name, selector] of [['shop', '.shop-card[data-plugin="YayMatik"]'], ['index', '.plugin-row:has(.plugin-yaymatik)'], ['index', '.mega-row:has(.plugin-yaymatik)'], ['docs', '.docs-card[data-doc="YayMatik"] .docs-card__head']]) {
    const from = await open(browser, name, { width: 1440 });
    const href = await from.page.locator(selector).first().getAttribute('href');
    await close(from);
    expect(href === 'yaymatik.html', `${name} links to ${href}`);
  }
});

const PLANS = [
  { billing: 'annual', prices: ['$59', '$139', '$399'], bar: '/yr', said: ' a year', anchor: '$295', save: 'Save $156' },
  { billing: 'lifetime', prices: ['$199', '$399', '$799'], bar: ' once', said: ' once', anchor: '$995', save: 'Save $596' },
];

await check('its own prices show everywhere: every plan in both periods, on the buttons, in the bar, and in what a screen reader hears', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const bad = [];
  for (const plan of PLANS) {
    await h.page.click(`[data-billing="${plan.billing}"]`);
    for (const tier of [0, 1, 2]) {
      await h.page.locator('.tier').nth(tier).click();
      const now = await h.page.evaluate(() => {
        const all = (s) => [...document.querySelectorAll(s)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).join();
        const saves = [...document.querySelectorAll('[data-save-badge]')].filter((e) => !e.hidden).map((e) => e.textContent);
        return { tiers: all('.tier [data-tier-price]'), bar: all('.sticky-buy__tier [data-tier-price]'), cta: all('[data-cta-label]'), price: all('[data-bar-price]'), said: all('[data-price-status]'), page: document.body.textContent, saves: [...new Set(saves)].join() };
      });
      const where = `${plan.billing} ${tier}: `, price = plan.prices[tier];
      if (now.tiers !== plan.prices.join() || now.bar !== plan.prices.join()) bad.push(where + now.tiers + ' | ' + now.bar);
      if (now.cta !== `Purchase - ${price}`) bad.push(where + now.cta);
      if (now.price !== price + plan.bar) bad.push(where + now.price);
      if (!now.said.includes(`: ${price}${plan.said}.`)) bad.push(where + now.said);
      if (now.saves !== (tier === 1 ? plan.save : '')) bad.push(where + now.saves);
      if (!now.page.includes(plan.anchor) || now.page.includes('undefined')) bad.push(where + 'anchor or "undefined"');
    }
  }
  await close(h);
  const shop = await open(browser, 'shop', { width: 1440 });
  const card = shop.page.locator('.shop-card[data-plugin="YayMatik"]');
  const shown = [await card.getAttribute('data-price'), (await card.locator('.shop-card__price').textContent()).trim()].join(' ');
  await close(shop);
  if (shown !== '59 From $59/yr') bad.push(`shop: ${shown}`);
  expect(!bad.length, bad.slice(0, 6).join(' ; '));
});

await check('without script the page shows the same prices as with it', async () => {
  const h = await open(browser, PAGE, { width: 1440, js: false });
  const now = await h.page.evaluate(() => {
    const all = (s) => [...document.querySelectorAll(s)].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).join();
    return { tiers: all('.tier [data-tier-price]'), once: all('.tier__once').match(/\$\d+/g).join(), seen: [...document.querySelectorAll('.tier__once')].every((e) => e.offsetWidth), bar: all('[data-bar-price]'), news: document.querySelector('.buybox__new').offsetWidth };
  });
  await close(h);
  expect(now.tiers === '$59,$139,$399' && now.once === '$199,$399,$799' && now.seen && now.bar === '$59/yr', JSON.stringify(now));
  expect(now.news === 0, 'the button that opens the changelog shows, but does nothing');
});

await browser.close();
report();
