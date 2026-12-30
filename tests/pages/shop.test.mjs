#!/usr/bin/env node
// Checks for the Shop (docs/shop.html).
//
//   node build.mjs && node tests/pages/shop.test.mjs
//
// Like the shared suite, these drive the built page in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import { launch, open, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const PAGE = 'shop';
const browser = await launch();
const close = (h) => h.context.close();

group('Shop');

// One window per kind of device, resized through every width: a layout that
// "just fits" at the usual test widths comes apart between them.
await check('no sideways scroll at every 10px from 320px to 1300px', async () => {
  const bad = [];
  for (const [from, to] of [[320, 1020], [1030, 1300]]) {
    const h = await open(browser, PAGE, { width: from });
    for (let width = from; width <= to; width += 10) {
      await h.page.setViewportSize({ width, height: 900 });
      const who = await overflowOffenders(h.page);
      if (who.length) bad.push(`${width}px: ${who[0]}`);
    }
    await close(h);
  }
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});


// ---- what the page should show, written out independently of its script ----
const CATS = {
  'Marketing & Sales': ['YayPricing', 'YayBoost', 'YayMatik'],
  'Emails & Notifications': ['YaySMTP', 'YayMail', 'YayMail Addons', 'YayMagic'],
  'Product Page': ['YaySwatches', 'YayExtra', 'YayReviews'],
  'Payments & B2B': ['YayCurrency', 'Yay Wholesale B2B', 'YayCheckout', 'Yay Bulk Order'],
};
// The order the design's own sort gives (its ties fall back to its data order).
const ORDER = {
  popular: ['YayMail', 'YaySMTP', 'YayCurrency', 'YayPricing', 'YayExtra', 'YaySwatches', 'YayReviews', 'YayBoost', 'Yay Wholesale B2B', 'YayMail Addons', 'YayMatik', 'YayCheckout', 'Yay Bulk Order', 'YayMagic'],
  rating: ['YayPricing', 'YaySwatches', 'YayReviews', 'YaySMTP', 'YayMail', 'YayCurrency', 'YayExtra', 'YayBoost', 'Yay Wholesale B2B', 'YayMail Addons', 'YayMatik', 'YayCheckout', 'Yay Bulk Order', 'YayMagic'],
  priceAsc: ['YaySMTP', 'YaySwatches', 'YayMail Addons', 'YayCurrency', 'YayExtra', 'YayMail', 'YayReviews', 'YayMatik', 'Yay Bulk Order', 'YayMagic', 'Yay Wholesale B2B', 'YayPricing', 'YayBoost', 'YayCheckout'],
};

// Names of the cards on screen, in reading order (by position, not by markup).
const shown = (page) => page.evaluate(() => [...document.querySelectorAll('.shop-card')]
  .map((card) => ({ name: card.dataset.plugin, box: card.getBoundingClientRect() }))
  .filter((c) => c.box.width > 0)
  .sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)
  .map((c) => c.name));
// The same, in the order the Tab key and a screen reader meet them.
const inDocument = (page) => page.evaluate(() => [...document.querySelectorAll('.shop-card')]
  .filter((card) => card.getBoundingClientRect().width > 0).map((card) => card.dataset.plugin));
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const tab = (page, cat) => page.locator(`.shop-tab[data-cat="${cat}"]`);
const pressed = (page) => page.evaluate(() => [...document.querySelectorAll('.shop-tab[aria-pressed="true"]')].map((t) => t.dataset.cat));

await check('each category tab shows exactly its plugins, says how many, and states that it is chosen', async () => {
  const h = await open(browser, PAGE);
  for (const [cat, names] of Object.entries(CATS)) {
    await tab(h.page, cat).click();
    const got = await shown(h.page);
    expect(same([...got].sort(), [...names].sort()), `${cat}: shows ${got.join(', ')}`);
    const label = await tab(h.page, cat).innerText();
    expect(label.replace(/\s+/g, ' ').trim() === `${cat} (${names.length})`, `tab reads "${label}"`);
    expect(same(await pressed(h.page), [cat]), `${cat}: pressed tabs are ${(await pressed(h.page)).join(', ')}`);
    expect(await h.page.locator('.shop-tab.is-active').count() === 1, `${cat}: more than one tab looks chosen`);
  }
  await tab(h.page, 'All').click();
  expect((await shown(h.page)).length === 14, 'All does not bring the fourteen back');
  expect(h.errors.length === 0, h.errors.join(' ; '));
  await close(h);
});

await check('a ?cat= link from Home arrives filtered, and an unknown category arrives on All', async () => {
  for (const [cat, names] of Object.entries(CATS)) {
    const h = await open(browser, PAGE, { hash: '?cat=' + encodeURIComponent(cat) });
    const got = await shown(h.page);
    expect(same([...got].sort(), [...names].sort()), `?cat=${cat}: shows ${got.join(', ')}`);
    expect(same(await pressed(h.page), [cat]), `?cat=${cat}: its tab is not the chosen one`);
    await close(h);
  }
  const h = await open(browser, PAGE, { hash: '?cat=Nonsense' });
  expect((await shown(h.page)).length === 14 && same(await pressed(h.page), ['All']), 'an unknown category does not fall back to All');
  await close(h);
});

await check('every category link on Home names a category the Shop has', async () => {
  const h = await open(browser, 'index');
  const cats = await h.page.evaluate(() => [...document.querySelectorAll('a[href*="shop.html?cat="]')].map((a) => new URL(a.href).searchParams.get('cat')));
  expect(cats.length >= 4, `only ${cats.length} category links on Home`);
  const unknown = cats.filter((c) => !CATS[c]);
  expect(unknown.length === 0, `no such category: ${unknown.join(', ')}`);
  await close(h);
});

await check('search filters by name and description as you type, inside the chosen category', async () => {
  const h = await open(browser, PAGE);
  await h.page.fill('[data-shop-search]', 'MAIL');
  let got = await shown(h.page);
  expect(same(got, ['YayMail', 'YaySMTP', 'YayMail Addons', 'YayMagic']), `"MAIL" shows ${got.join(', ')}`);
  await h.page.fill('[data-shop-search]', '  swatches ');
  got = await shown(h.page);
  expect(same(got, ['YaySwatches']), `"  swatches " shows ${got.join(', ')}`);
  await h.page.fill('[data-shop-search]', 'pricing');
  await tab(h.page, 'Payments & B2B').click();
  got = await shown(h.page);
  expect(same(got, ['Yay Wholesale B2B']), `"pricing" in Payments & B2B shows ${got.join(', ')}`);
  await close(h);
});

await check('a search with no match says so with the term as typed, and Clear search brings the list and the keyboard back', async () => {
  const h = await open(browser, PAGE);
  await h.page.fill('[data-shop-search]', 'Zebra');
  const state = await h.page.evaluate(() => ({
    cards: [...document.querySelectorAll('.shop-card')].filter((c) => c.getBoundingClientRect().width > 0).length,
    title: document.querySelector('.shop-empty__title').innerText,
    emptyShown: document.querySelector('[data-shop-empty]').getBoundingClientRect().height > 0,
    band: document.querySelector('.access').getBoundingClientRect().height > 0,
  }));
  expect(state.cards === 0, `${state.cards} cards still shown`);
  expect(state.emptyShown, 'the empty state is not shown');
  expect(state.title === 'No plugins match "Zebra"', `it reads: ${state.title}`);
  expect(state.band, 'the All Access band went with the results');
  await h.page.click('[data-shop-clear]');
  const after = await h.page.evaluate(() => ({
    value: document.querySelector('[data-shop-search]').value,
    focus: document.activeElement === document.querySelector('[data-shop-search]'),
    emptyShown: document.querySelector('[data-shop-empty]').getBoundingClientRect().height > 0,
  }));
  expect((await shown(h.page)).length === 14, 'Clear search does not bring the fourteen back');
  expect(after.value === '' && !after.emptyShown, 'the field or the empty state was left as it was');
  expect(after.focus, 'focus was dropped instead of going to the search field');
  await close(h);
});

await check('each sort order is the design\'s, and the Tab key meets the cards in the order they are seen', async () => {
  const h = await open(browser, PAGE);
  for (const value of ['rating', 'priceAsc', 'popular']) {
    await h.page.selectOption('[data-shop-sort]', value);
    const got = await shown(h.page);
    expect(same(got, ORDER[value]), `${value}: ${got.join(', ')}`);
    expect(same(await inDocument(h.page), got), `${value}: the markup order is not the order on screen`);
  }
  await close(h);
});

await check('the address keeps category, search and sort, and a reload or the Back button restores them', async () => {
  const h = await open(browser, PAGE);
  await tab(h.page, 'Emails & Notifications').click();
  await h.page.fill('[data-shop-search]', 'yaymail');
  await h.page.selectOption('[data-shop-sort]', 'priceAsc');
  const params = new URL(h.page.url()).searchParams;
  expect(params.get('cat') === 'Emails & Notifications' && params.get('q') === 'yaymail' && params.get('sort') === 'priceAsc', `address is ${h.page.url().split('/').pop()}`);
  const want = ['YayMail Addons', 'YayMail'];
  const view = async (when) => {
    const got = await shown(h.page);
    const fields = await h.page.evaluate(() => [document.querySelector('[data-shop-search]').value, document.querySelector('[data-shop-sort]').value]);
    expect(same(got, want), `${when}: shows ${got.join(', ')}`);
    expect(fields[0] === 'yaymail' && fields[1] === 'priceAsc', `${when}: fields read ${fields.join(' / ')}`);
    expect(same(await pressed(h.page), ['Emails & Notifications']), `${when}: the tab is not chosen`);
  };
  await h.page.reload({ waitUntil: 'load' });
  await view('after a reload');
  await h.page.click('.access a.btn');
  await h.page.waitForLoadState('load');
  expect(/all-access\.html/.test(h.page.url()), 'the band\'s button did not lead to All Access');
  await h.page.goBack({ waitUntil: 'load' });
  await h.page.waitForTimeout(150);
  await view('after Back');
  // Back to the plain view: the address is plain again.
  await tab(h.page, 'All').click();
  await h.page.fill('[data-shop-search]', '');
  await h.page.selectOption('[data-shop-sort]', 'popular');
  expect(new URL(h.page.url()).search === '', `the default view left ${new URL(h.page.url()).search} in the address`);
  await close(h);
});

await check('the number of results is announced after a filter changes, and not on arrival', async () => {
  const h = await open(browser, PAGE, { hash: '?cat=Product%20Page' });
  const status = () => h.page.evaluate(() => { const s = document.querySelector('[data-shop-status]'); return { role: s.getAttribute('role'), text: s.textContent }; });
  await h.page.waitForTimeout(500);
  expect((await status()).role === 'status' && (await status()).text === '', `on arrival it says "${(await status()).text}"`);
  await tab(h.page, 'Marketing & Sales').click();
  await h.page.waitForTimeout(500);
  expect((await status()).text === '3 plugins in Marketing & Sales.', `after a tab it says "${(await status()).text}"`);
  await h.page.fill('[data-shop-search]', 'boost');
  await h.page.waitForTimeout(500);
  expect((await status()).text === '1 plugin matches "boost" in Marketing & Sales.', `after a search it says "${(await status()).text}"`);
  await h.page.fill('[data-shop-search]', 'zzz');
  await h.page.waitForTimeout(500);
  expect((await status()).text === 'No plugins match "zzz" in Marketing & Sales.', `with none it says "${(await status()).text}"`);
  await close(h);
});

await check('without script all fourteen plugins are listed and the controls that need it are left out', async () => {
  const h = await open(browser, PAGE, { js: false });
  const state = await h.page.evaluate(() => {
    const seen = (sel) => [...document.querySelectorAll(sel)].filter((el) => el.getBoundingClientRect().height > 0).length;
    return { cards: seen('.shop-card'), controls: seen('.shop-controls, .shop-tabs, [data-shop-empty]'), band: seen('.access') };
  });
  expect(state.cards === 14, `${state.cards} cards`);
  expect(state.controls === 0, 'search, sort, tabs or the empty state are shown though they cannot work');
  expect(state.band === 1, 'the All Access band is missing');
  await close(h);
});

await check('at the design width the head is as drawn: tabs 42px tall on the rule, fields 40px', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const m = await h.page.evaluate(() => {
    const box = (sel) => document.querySelector(sel).getBoundingClientRect();
    return { tab: box('.shop-tab').height, tabBottom: box('.shop-tab').bottom, headBottom: box('.shop-head').bottom, search: box('[data-shop-search]').height, sort: box('[data-shop-sort]').height, cols: getComputedStyle(document.querySelector('.shop-grid')).gridTemplateColumns.split(' ').length };
  });
  expect(Math.abs(m.tab - 42) < 0.6, `a tab is ${m.tab}px tall`);
  expect(Math.abs(m.tabBottom - m.headBottom) < 0.6, `the tab ends ${m.headBottom - m.tabBottom}px above the head's edge`);
  expect(m.search === 40 && m.sort === 40, `fields are ${m.search}px and ${m.sort}px`);
  expect(m.cols === 3, `${m.cols} columns`);
  await close(h);
});

await check('"Not sure which one?" ends the grid without a hole: the last tile of three across, a row of its own two across, on a phone and in a filtered view', async () => {
  const place = (page) => page.evaluate(() => {
    const grid = document.querySelector('.shop-grid').getBoundingClientRect(), ask = document.querySelector('.ask').getBoundingClientRect();
    const last = [...document.querySelectorAll('.shop-card')].filter((c) => c.getBoundingClientRect().width > 0).pop().getBoundingClientRect();
    return { full: Math.abs(ask.width - grid.width) < 1, ends: Math.abs(ask.right - grid.right) < 1, level: Math.abs(ask.top - last.top) < 1 && Math.abs(ask.height - last.height) < 1, under: ask.top >= last.bottom, link: document.querySelector('.ask a').getAttribute('href') };
  });
  for (const width of [390, 768, 1024, 1440]) {
    const h = await open(browser, PAGE, { width });
    const tile = width > 860;
    let got = await place(h.page);
    expect(got.ends && got.link === 'support.html' && (tile ? got.level && !got.full : got.full && got.under), `${width}px: ${JSON.stringify(got)}`);
    await h.page.selectOption('[data-shop-sort]', 'priceAsc');
    got = await place(h.page);
    expect(tile ? got.level && got.ends : got.under, `${width}px, sorted: ${JSON.stringify(got)}`);
    await tab(h.page, 'Emails & Notifications').click();
    got = await place(h.page);
    expect(got.full && got.under, `${width}px, filtered: ${JSON.stringify(got)}`);
    await close(h);
  }
});

// What the owner would see break, at every width: a label on two lines, a
// card's last row wrapping or running out of the card, a badge over a name,
// icons outside the band, a tab strip that scrolls the wrong way.
const layoutFaults = () => {
  const out = [];
  const box = (el) => el.getBoundingClientRect();
  // Lines of text: the tops of the words' own boxes, more than half a line apart.
  const lines = (el) => {
    const tops = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.data.trim()) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      for (const b of r.getClientRects()) if (b.width > 0) tops.push(b.top);
    }
    tops.sort((a, b) => a - b);
    return tops.filter((t, i) => i === 0 || t - tops[i - 1] > 8).length;
  };
  const oneLine = (sel, what) => document.querySelectorAll(sel).forEach((el) => { if (box(el).width > 0 && lines(el) > 1) out.push(`${what} "${el.innerText.trim().slice(0, 24)}" is on ${lines(el)} lines`); });
  oneLine('.shop-tab', 'tab');
  oneLine('.shop-controls__sort-label', 'label');
  oneLine('.shop-card__name', 'name');
  oneLine('.shop-card .chip-card', 'badge');
  oneLine('.access .btn', 'button');
  oneLine('.access__was', 'price');
  oneLine('.access__list li', 'tick');
  if (innerWidth >= 340 && lines(document.querySelector('.shop-head h1')) > 1) out.push('the heading is on two lines');
  const strip = document.querySelector('.shop-tabs');
  if (getComputedStyle(strip).overflowX !== 'visible' && strip.scrollHeight > strip.clientHeight) out.push('the tab strip scrolls up and down');
  if (Math.abs(box(strip.querySelector('.shop-tab')).bottom - box(document.querySelector('.shop-head')).bottom) > 0.6) out.push('the tabs do not sit on the head\'s bottom edge');
  for (const card of document.querySelectorAll('.shop-card')) {
    if (!box(card).width) continue;
    const name = card.dataset.plugin;
    const meta = card.querySelector('.shop-card__meta');
    const kids = [...meta.children].filter((k) => box(k).width > 1 && getComputedStyle(k).position !== 'absolute');
    const price = box(card.querySelector('.shop-card__price'));
    if (price.height > 22) out.push(`${name}: the price wraps`);
    if (price.right > box(meta).right + 0.5) out.push(`${name}: the price runs out of the card`);
    for (let i = 1; i < kids.length; i++) if (box(kids[i]).left < box(kids[i - 1]).right - 0.5) out.push(`${name}: the last row overlaps itself`);
    if (new Set(kids.map((k) => Math.round((box(k).top + box(k).bottom) / 8))).size > 1) out.push(`${name}: the last row is on two lines`);
    const chip = card.querySelector('.chip-card');
    if (chip) {
      const r = document.createRange(); r.selectNodeContents(card.querySelector('.shop-card__name'));
      const words = r.getBoundingClientRect(), c = box(chip);
      if (words.right > c.left - 4 && words.bottom > c.top && words.top < c.bottom) out.push(`${name}: the badge is over the name`);
      if (c.right > box(card).right - 8) out.push(`${name}: the badge leaves the card`);
    }
  }
  const band = box(document.querySelector('.access'));
  document.querySelectorAll('.access .license__icons li').forEach((tile, i) => {
    const b = box(tile);
    if (b.right > band.right - 12) out.push(`band icon ${i + 1} leaves the band`);
    if (Math.abs(b.width - b.height) > 0.6 || b.width < 22) out.push(`band icon ${i + 1} is ${Math.round(b.width)}x${Math.round(b.height)}`);
  });
  const card = box(document.querySelector('.access .license'));
  if (card.left < band.left || card.right > band.right + 0.5) out.push('the license card leaves the band');
  if (box(document.querySelector('[data-shop-search]')).width < 180) out.push('the search field is under 180px');
  return [...new Set(out)];
};

await check('nothing wraps, overlaps or leaves its card at every 10px from 320px to 1300px, in every category', async () => {
  const bad = [];
  for (const [from, to] of [[320, 1020], [1030, 1300]]) {
    const h = await open(browser, PAGE, { width: from });
    for (const cat of ['All', 'Payments & B2B', 'Product Page']) {
      await h.page.setViewportSize({ width: from, height: 900 });
      await h.page.evaluate((c) => document.querySelector(`.shop-tab[data-cat="${c}"]`).click(), cat);
      for (let width = from; width <= to; width += 10) {
        await h.page.setViewportSize({ width, height: 900 });
        const faults = await h.page.evaluate(layoutFaults);
        if (faults.length) bad.push(`${width}px ${cat}: ${faults[0]}`);
      }
    }
    await close(h);
  }
  expect(bad.length === 0, `${bad.length} faults: ` + (process.env.ALL_FAULTS ? bad.join(' | ') : bad.slice(0, 5).join(' ; ')));
});

await check('a card too narrow for rating, installs and price on one line lets the install count go, and no wider card does', async () => {
  const h = await open(browser, PAGE, { width: 900, touch: false });
  const bad = [];
  for (let width = 320; width <= 1300; width += 20) {
    await h.page.setViewportSize({ width, height: 900 });
    const cards = await h.page.evaluate(() => [...document.querySelectorAll('.shop-card')].map((card) => {
      const meta = card.querySelector('.shop-card__meta').getBoundingClientRect();
      const installs = card.querySelector('.shop-card__installs');
      const price = card.querySelector('.shop-card__price').getBoundingClientRect();
      const shown = installs.getBoundingClientRect().width > 0;
      // room the row would have with the count in it
      installs.style.display = 'inline';
      const need = installs.getBoundingClientRect().right + 12 + price.width;
      installs.style.display = '';
      return { name: card.dataset.plugin, shown, fits: need <= meta.right };
    }));
    for (const c of cards) {
      if (c.shown && !c.fits) bad.push(`${width}px ${c.name}: count shown without room`);
      if (!c.shown && width >= 1280) bad.push(`${width}px ${c.name}: count hidden at the design width`);
    }
    if (width === 400 && cards.some((c) => !c.shown)) bad.push('400px: a phone card has room and hides the count');
  }
  expect(bad.length === 0, bad.slice(0, 5).join(' ; '));
  await close(h);
});

await check('on a phone the fields and tabs are thumb-sized, the fields take 16px text, and cards are list rows', async () => {
  for (const width of [320, 393]) {
    const h = await open(browser, PAGE, { width });
    const m = await h.page.evaluate(() => {
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const size = (sel) => parseFloat(getComputedStyle(document.querySelector(sel)).fontSize);
      const card = document.querySelector('.shop-card');
      return {
        search: box('[data-shop-search]'), sort: box('[data-shop-sort]'), tab: box('.shop-tab'),
        searchText: size('[data-shop-search]'), sortText: size('[data-shop-sort]'),
        gutter: box('.shop-card').left, iconBesideName: box('.shop-card__icon').right <= box('.shop-card__name').left && Math.abs(box('.shop-card__icon').top - box('.shop-card__name').top) < 6,
        cardHeight: card.getBoundingClientRect().height, cardPad: parseFloat(getComputedStyle(card).paddingLeft),
        searchFull: box('[data-shop-search]').width, wide: innerWidth,
      };
    });
    expect(m.search.height >= 44 && m.sort.height >= 44, `${width}px: fields are ${m.search.height}px and ${m.sort.height}px tall`);
    expect(m.tab.height >= 44, `${width}px: a tab is ${m.tab.height}px tall`);
    expect(m.searchText >= 16 && m.sortText >= 16, `${width}px: field text is ${m.searchText}px / ${m.sortText}px (Safari zooms under 16)`);
    expect(m.gutter === 16 && m.cardPad === 16, `${width}px: gutter ${m.gutter}px, card padding ${m.cardPad}px`);
    expect(m.searchFull === m.wide - 32, `${width}px: the search field is ${m.searchFull}px of ${m.wide - 32}px`);
    expect(m.iconBesideName, `${width}px: the icon is not beside the name`);
    expect(m.cardHeight <= 170, `${width}px: a card is ${m.cardHeight}px tall`);
    await close(h);
  }
});

await check('on a phone the chosen tab is in view on arrival and after it is tapped, without the page moving sideways', async () => {
  const h = await open(browser, PAGE, { width: 393, hash: '?cat=' + encodeURIComponent('Payments & B2B') });
  const inView = () => h.page.evaluate(() => {
    const strip = document.querySelector('.shop-tabs').getBoundingClientRect();
    const t = document.querySelector('.shop-tab.is-active').getBoundingClientRect();
    return { ok: t.left >= strip.left - 0.5 && t.right <= strip.right + 0.5, pageX: scrollX, left: Math.round(t.left), right: Math.round(t.right) };
  });
  let v = await inView();
  expect(v.ok && v.pageX === 0, `on arrival the tab spans ${v.left} to ${v.right}`);
  await h.page.evaluate(() => { document.querySelector('.shop-tabs').scrollLeft = 0; });
  // half of this tab is off the edge of the strip
  const partly = await h.page.evaluate(() => [...document.querySelectorAll('.shop-tab')].find((t) => t.getBoundingClientRect().right > innerWidth && t.getBoundingClientRect().left < innerWidth - 30).dataset.cat);
  await tab(h.page, partly).tap({ position: { x: 12, y: 20 } });
  await h.page.waitForTimeout(700);
  v = await inView();
  expect(v.ok && v.pageX === 0, `after a tap on "${partly}" it spans ${v.left} to ${v.right}`);
  await close(h);
});

await check('in forced colours only the chosen tab is underlined, and the band keeps an edge', async () => {
  const h = await open(browser, PAGE);
  await h.page.emulateMedia({ forcedColors: 'active' });
  const m = await h.page.evaluate(() => {
    const line = (el) => getComputedStyle(el).borderBottomColor;
    const canvas = getComputedStyle(document.documentElement).backgroundColor;
    const probe = document.createElement('i'); probe.style.color = 'Canvas'; document.body.append(probe);
    const paper = getComputedStyle(probe).color; probe.remove();
    return {
      active: line(document.querySelector('.shop-tab.is-active')),
      others: [...document.querySelectorAll('.shop-tab:not(.is-active)')].map(line),
      paper, canvas,
      band: getComputedStyle(document.querySelector('.access')).outlineStyle,
    };
  });
  expect(m.others.every((c) => c === m.paper), `an unchosen tab is underlined in ${m.others.find((c) => c !== m.paper)}`);
  expect(m.active !== m.paper, 'the chosen tab has no line');
  expect(m.band === 'solid', 'the band has no edge');
  await close(h);
});

await browser.close();
process.exit(report());
