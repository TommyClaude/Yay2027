#!/usr/bin/env node
// Checks for the YayPricing product page (docs/yaypricing.html).
//
//   node build.mjs && node tests/pages/yaypricing.test.mjs
//
// Like the shared suite, these drive the built page in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, open, settle, overflowOffenders, SITE, group, check, expect, report } from '../lib.mjs';

const PAGE = 'yaypricing';
const browser = await launch();
const close = (h) => h.context.close();

// Every 10px from the narrowest phone to past the drawn width, in two
// windows: one that is touched (up to the drawer step) and one with a mouse.
const SWEEPS = [[320, 1020], [1030, 1300]];
const sweep = async (visit, { height = 900 } = {}) => {
  for (const [from, to] of SWEEPS) {
    const h = await open(browser, PAGE, { width: from, height });
    for (let width = from; width <= to; width += 10) {
      await h.page.setViewportSize({ width, height });
      await visit(h.page, width);
    }
    await close(h);
  }
};

// ---- measurements that run in the page ---------------------------------

// Text that takes more than one line, things that leave the screen sideways,
// and rows whose items are no longer side by side.
//   oneLine  selectors whose text must stay on a single line
//   rows     selectors whose shown children must share a line
// Anything not on show (a hidden badge) is skipped. Words
// written for screen readers only are not part of what is seen.
function loose({ oneLine, rows }) {
  const out = [];
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };
  const name = (el) => `${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : el.tagName.toLowerCase()} "${(el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 26)}"`;
  const lines = (el) => {
    const rects = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest('.visually-hidden')) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0.5 && r.height > 0.5) rects.push(r);
    }
    rects.sort((a, b) => a.top - b.top);
    let count = 0, bottom = -1e9;
    for (const r of rects) { if (r.top > bottom - 3) count++; bottom = Math.max(bottom, r.bottom); }
    return count;
  };
  const edge = document.documentElement.clientWidth;
  for (const sel of oneLine) {
    for (const el of document.querySelectorAll(sel)) {
      if (!shown(el)) continue;
      const n = lines(el);
      if (n > 1) out.push(`${name(el)} takes ${n} lines`);
      const r = el.getBoundingClientRect();
      if (r.left < -0.5 || r.right > edge + 0.5) out.push(`${name(el)} leaves the screen`);
    }
  }
  for (const sel of rows) {
    for (const el of document.querySelectorAll(sel)) {
      if (!shown(el)) continue;
      // The buy box's heading holds the tagline too: its name is what shares the line.
      const mids = [...el.children].map((c) => c.querySelector(':scope > .buybox__name') || c).filter(shown).filter((c) => getComputedStyle(c).position !== 'absolute').map((c) => { const r = c.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
      if (mids.length > 1 && Math.max(...mids) - Math.min(...mids) > 12) out.push(`${name(el)} is no longer one row`);
    }
  }
  return out;
}

// How tall is the band in which an element answers a tap? A link's reach is
// often a pseudo-element, which only a hit test can see. Measured on the
// first line of a link that wraps. Returns those under `min` px.
function reach({ selector, min }) {
  const out = [];
  for (const el of document.querySelectorAll(selector)) {
    if (!el.getClientRects().length || el.getBoundingClientRect().width === 0) continue;
    el.scrollIntoView({ block: 'center' });
    const r = el.getClientRects()[0];
    const x = r.left + Math.min(r.width / 2, 20), mid = (r.top + r.bottom) / 2;
    const answers = (y) => { const hit = document.elementFromPoint(x, y); return !!hit && (hit === el || el.contains(hit)); };
    let up = 0, down = 0;
    while (up < 60 && answers(mid - up - 1)) up++;
    while (down < 60 && answers(mid + down + 1)) down++;
    const band = up + down + 1;
    if (!answers(mid) || band < min) out.push(`${(el.innerText || el.getAttribute('aria-label') || el.className).replace(/\s+/g, ' ').trim().slice(0, 24)}: answers in a ${answers(mid) ? band : 0}px band`);
  }
  return out;
}

const setChoice = (page, billing, tier) => page.evaluate(({ billing, tier }) => {
  document.querySelector(`[data-billing="${billing}"]`).click();
  document.querySelectorAll('.tier')[tier].click();
}, { billing, tier });

const showBar = async (page) => {
  await page.evaluate(() => window.scrollTo(0, document.querySelector('.lp').getBoundingClientRect().top + window.scrollY));
  await page.waitForFunction(() => !document.querySelector('.sticky-buy').hidden, null, { timeout: 3000 });
};

// ---------------------------------------------------------------------------
group('Layout at every width');

// One window per kind of device, resized through every width: a layout that
// "just fits" at the usual test widths comes apart between them.
await check('no sideways scroll at every 10px from 320px to 1300px', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    const who = await overflowOffenders(page);
    if (who.length) bad.push(`${width}px: ${who[0]}`);
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

// The things the design drew on one line: a name with its badge, a price, a
// button label, a row of rating and price. With annual prices and
// with the longest ones (lifetime, the tier that carries an old price).
const ONE_LINE = [
  '.breadcrumb a', '.breadcrumb [aria-current]',
  '.buybox__name', '.buybox__head .chip-card', '.buybox__score', '.buybox__installs',
  '.billing button', '.tier__sites', '.tier__note', '.tier__flag', '.tier__price',
  '.buybox__bundle > *', '[data-cta-label]', '.buybox__save', '.buybox__guarantee', '.buybox__specs dt', '.buybox__specs dd',
  '.product-compat li',
  '.related__all', '.plugin-card__name', '.plugin-card__price',
  '.yay-closing a',
];
const ROWS = ['.breadcrumb', '.buybox__head', '.billing', '.plugin-card__meta', '.buybox__pay'];

await check('at every 10px from 320px to 1300px nothing the design drew on one line wraps or leaves the screen, with the shortest prices and with the longest', async () => {
  const bad = [];
  for (const [billing, tier] of [['annual', 0], ['lifetime', 1]]) {
    await sweep(async (page, width) => {
      await setChoice(page, billing, tier);
      const found = await page.evaluate(loose, { oneLine: ONE_LINE, rows: ROWS });
      if (found.length) bad.push(`${width}px ${billing}: ${found[0]}`);
    });
  }
  expect(bad.length === 0, `${bad.length} widths: ${bad.slice(0, 5).join(' ; ')}`);
});

await check('a tier keeps its name and note clear of "Most popular" and of its prices at every width', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    await setChoice(page, 'lifetime', 1);
    const clash = await page.evaluate(() => {
      const tier = document.querySelectorAll('.tier')[1];
      const box = (sel) => tier.querySelector(sel).getBoundingClientRect();
      const text = (sel) => { const r = document.createRange(); r.selectNodeContents(tier.querySelector(sel)); return r.getBoundingClientRect(); };
      const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
      const flag = box('.tier__flag'), price = box('.tier__price'), edge = tier.getBoundingClientRect();
      const out = [];
      if (over(flag, price)) out.push('the badge is on the prices');
      for (const sel of ['.tier__sites', '.tier__note']) if (over(text(sel), flag) || over(text(sel), price)) out.push(`${sel} runs under the badge or the prices`);
      for (const r of [flag, price]) if (r.right > edge.right - 8 || r.top < edge.top + 4 || r.bottom > edge.bottom - 4) out.push('the badge or the prices touch the edge of the tier');
      return out;
    });
    if (clash.length) bad.push(`${width}px: ${clash[0]}`);
  });
  expect(bad.length === 0, bad.slice(0, 5).join(' ; '));
});

await check('the purchase bar never wraps, overlaps itself or leaves the screen from 320px to 1300px, with its longest prices and the saving badge showing', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    await setChoice(page, 'lifetime', 1);
    await showBar(page);
    const found = await page.evaluate(loose, { oneLine: ['.sticky-buy__name', '.sticky-buy__note', '.sticky-buy__choice', '.sticky-buy__tier', '.sticky-buy__price', '.sticky-buy .btn'], rows: ['.sticky-buy__inner'] });
    const geometry = await page.evaluate(() => {
      const inner = document.querySelector('.sticky-buy__inner');
      const cs = getComputedStyle(inner), box = inner.getBoundingClientRect();
      const left = box.left + parseFloat(cs.paddingLeft), right = box.right - parseFloat(cs.paddingRight);
      const kids = [...inner.children].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
      const out = [];
      kids.forEach((r, i) => {
        if (r.left < left - 0.5 || r.right > right + 0.5) out.push(`item ${i + 1} is outside the gutters by ${Math.round(Math.max(left - r.left, r.right - right))}px`);
        if (i && r.left < kids[i - 1].right + 7.5) out.push(`items ${i} and ${i + 1} are ${Math.round(r.left - kids[i - 1].right)}px apart`);
      });
      const bar = document.querySelector('.sticky-buy').getBoundingClientRect();
      if (bar.height > 84) out.push(`the bar is ${Math.round(bar.height)}px tall`);
      if (Math.abs(bar.bottom - window.innerHeight) > 0.5) out.push('the bar is not at the foot of the screen');
      return out;
    });
    const all = [...found, ...geometry];
    if (all.length) bad.push(`${width}px: ${all[0]}`);
    await page.evaluate(() => window.scrollTo(0, 0));
  });
  expect(bad.length === 0, `${bad.length} widths: ${bad.slice(0, 5).join(' ; ')}`);
});

await check('up to 860px the buy box sits between the screenshots and the copy; from 861px it stands beside a gallery at least as wide as itself and sticks', async () => {
  const bad = [];
  for (const width of [320, 393, 620, 768, 860, 861, 940, 1024, 1180, 1279, 1440]) {
    const h = await open(browser, PAGE, { width });
    const r = await h.page.evaluate(() => {
      const box = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width }; };
      return { gallery: box('.gallery'), buy: box('.buybox'), compat: box('.product-compat'), intro: box('.product-intro'), position: getComputedStyle(document.querySelector('.buybox')).position };
    });
    await close(h);
    if (width <= 860) {
      if (!(r.gallery.bottom <= r.buy.top && r.buy.bottom <= r.compat.top && r.compat.bottom <= r.intro.top)) bad.push(`${width}px: not in the order screenshots, buy box, notes, copy`);
      if (r.position !== 'static') bad.push(`${width}px: the buy box is ${r.position}`);
      if (Math.abs(r.buy.width - r.gallery.width) > 1) bad.push(`${width}px: the buy box is ${Math.round(r.buy.width)}px wide under a ${Math.round(r.gallery.width)}px gallery`);
    } else {
      if (!(r.buy.left >= r.gallery.right + 30)) bad.push(`${width}px: the buy box is not beside the gallery`);
      if (r.position !== 'sticky') bad.push(`${width}px: the buy box is ${r.position}`);
      if (r.gallery.width < r.buy.width) bad.push(`${width}px: gallery ${Math.round(r.gallery.width)}px is narrower than the ${Math.round(r.buy.width)}px buy box`);
      if (r.buy.width < 359.5 || r.buy.width > 420.5) bad.push(`${width}px: buy box ${Math.round(r.buy.width)}px wide`);
    }
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await check('the three compatibility notes share one row at the drawn width and are a list below it, never two and one', async () => {
  const bad = [];
  for (const width of [393, 768, 900, 1100, 1279, 1280, 1440]) {
    const h = await open(browser, PAGE, { width });
    const tops = await h.page.evaluate(() => [...document.querySelectorAll('.product-compat li')].map((li) => Math.round(li.getBoundingClientRect().top)));
    await close(h);
    const rows = new Set(tops).size;
    if (width >= 1280 ? rows !== 1 : rows !== 3) bad.push(`${width}px: ${rows} row(s)`);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await check('phone: all five thumbnails are on screen, in one row', async () => {
  const bad = [];
  for (const width of [320, 360, 393, 430, 620]) {
    const h = await open(browser, PAGE, { width, height: 852 });
    const r = await h.page.evaluate(() => {
      const out = [];
      const edge = document.documentElement.clientWidth;
      const thumbs = [...document.querySelectorAll('.gallery__thumb')].map((t) => t.getBoundingClientRect());
      if (thumbs.length !== 5 || thumbs.some((t) => t.left < 0 || t.right > edge + 0.5 || t.width < 40)) out.push('a thumbnail is off screen or under 40px wide');
      if (new Set(thumbs.map((t) => Math.round(t.top))).size !== 1) out.push('the thumbnails are not one row');
      return out;
    });
    await close(h);
    if (r.length) bad.push(`${width}px: ${r[0]}`);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await check('related plugins are four across on a wide screen, two rows of two on a tablet and a list of rows on a phone, never three and one', async () => {
  const bad = [];
  for (const [width, want] of [[1440, '4'], [1025, '4'], [1024, '2+2'], [768, '2+2'], [621, '2+2'], [393, '1+1+1+1'], [320, '1+1+1+1']]) {
    const h = await open(browser, PAGE, { width });
    const r = await h.page.evaluate(() => {
      const cards = [...document.querySelectorAll('.related__grid .plugin-card')];
      const tops = cards.map((c) => Math.round(c.getBoundingClientRect().top));
      const rows = [...new Set(tops)].map((t) => tops.filter((x) => x === t).length).join('+');
      const tile = cards[0].querySelector('.ptile').getBoundingClientRect(), name = cards[0].querySelector('.plugin-card__name').getBoundingClientRect();
      return { rows, beside: name.left >= tile.right && name.top < tile.bottom };
    });
    await close(h);
    if (r.rows !== want) bad.push(`${width}px: rows of ${r.rows}`);
    if ((width <= 620) !== r.beside) bad.push(`${width}px: the icon is ${r.beside ? 'beside' : 'above'} the name`);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await check('phone: every button is at least 44px tall, every link that stands alone answers a tap in a 44px band, and no such band takes a strip off the purchase button', async () => {
  const bad = [];
  for (const width of [320, 393]) {
    const h = await open(browser, PAGE, { width, height: 852 });
    const short = await h.page.evaluate(() => [...document.querySelectorAll('.billing button, .tier, .buybox__bundle, .buybox__cta .btn, .yay-closing a')]
      .filter((el) => el.getBoundingClientRect().height > 0 && el.getBoundingClientRect().height < 43.5)
      .map((el) => `${el.innerText.replace(/\s+/g, ' ').trim().slice(0, 20)} is ${Math.round(el.getBoundingClientRect().height)}px tall`));
    bad.push(...short.map((s) => `${width}px: ${s}`));
    const links = await h.page.evaluate(reach, { selector: '.breadcrumb a, .buybox__score a, .related__all, .related__more a, .gallery__thumb', min: 44 });
    bad.push(...links.map((s) => `${width}px: ${s}`));
    // The two links of the spec list are 27px apart: each has its half of that gap and the free side.
    bad.push(...(await h.page.evaluate(reach, { selector: '.buybox__specs a', min: 32 })).map((s) => `${width}px: ${s}`));
    // The whole face of the purchase button is the purchase button.
    const face = await h.page.evaluate(() => {
      const a = document.querySelector('.buybox__cta .btn');
      a.scrollIntoView({ block: 'center' });
      const r = a.getBoundingClientRect();
      const lost = [];
      for (let x = r.left + 4; x < r.right - 4; x += 12) for (const y of [r.top + 2, r.bottom - 2]) { const hit = document.elementFromPoint(x, y); if (!hit || !a.contains(hit)) lost.push(`${Math.round(x - r.left)},${Math.round(y - r.top)}`); }
      return lost;
    });
    if (face.length) bad.push(`${width}px: the purchase button does not answer at ${face.slice(0, 3).join(' ; ')}`);
    await h.page.evaluate(() => document.querySelector('[data-changelog-open]').click());
    bad.push(...(await h.page.evaluate(reach, { selector: '.modal__close', min: 44 })).map((s) => `${width}px: ${s}`));
    await h.page.evaluate(() => document.querySelector('[data-changelog-close]').click());
    await showBar(h.page);
    const bar = await h.page.evaluate(() => document.querySelector('.sticky-buy .btn').getBoundingClientRect().height);
    if (bar < 43.5) bad.push(`${width}px: the purchase bar's button is ${bar}px tall`);
    await close(h);
  }
  expect(bad.length === 0, bad.slice(0, 5).join(' ; '));
});

await check('a wide touch screen shows the drawn page with nothing moved, and its small controls and lone links still answer in a 44px band', async () => {
  const measure = (page) => page.evaluate(() => ({
    coarse: matchMedia('(pointer: coarse)').matches,
    // The page's own content: the shared footer below it has touch rules of its own.
    height: document.querySelector('main').getBoundingClientRect().height,
    boxes: [...document.querySelectorAll('.billing button, .tier, .related__all')].map((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width, r.height].map((n) => Math.round(n * 10) / 10).join(','); }).join(' | '),
  }));
  const mouse = await open(browser, PAGE, { width: 1366, touch: false });
  const drawn = await measure(mouse.page);
  await close(mouse);
  const h = await open(browser, PAGE, { width: 1366, touch: true });
  const touched = await measure(h.page);
  const tight = await h.page.evaluate(reach, { selector: '.breadcrumb a, .buybox__score a, .related__all, .related__more a', min: 44 });
  await h.page.evaluate(() => document.querySelector('[data-changelog-open]').click());
  const inside = await h.page.evaluate(reach, { selector: '.modal__close', min: 44 });
  await close(h);
  expect(touched.coarse && !drawn.coarse, `pointer: coarse is ${touched.coarse} with touch and ${drawn.coarse} without`);
  expect(touched.height === drawn.height && touched.boxes === drawn.boxes, `the content is ${touched.height}px tall with touch and ${drawn.height}px without, or a control moved`);
  expect(tight.length === 0 && inside.length === 0, [...tight, ...inside].slice(0, 4).join(' ; '));
});

// ---------------------------------------------------------------------------
group('Against the design');

await check('the buy box ends 26px under its spec list, and each value of the list reaches the right edge (a description list brings margins of its own)', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const r = await h.page.evaluate(() => {
    const buy = document.querySelector('.buybox').getBoundingClientRect(), list = document.querySelector('.buybox__specs').getBoundingClientRect();
    return { under: buy.bottom - list.bottom, short: [...document.querySelectorAll('.buybox__specs dd')].filter((dd) => Math.abs(dd.getBoundingClientRect().right - list.right) > 0.5).length };
  });
  await close(h);
  expect(Math.abs(r.under - 27) < 0.6, `${r.under}px from the list to the edge of the box (26px of padding and the border)`);
  expect(r.short === 0, `${r.short} values stop short of the edge`);
});

await check('hover: the rating link turns blue and underlines', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const look = (sel) => h.page.evaluate((sel) => { const c = getComputedStyle(document.querySelector(sel)); return { colour: c.color, line: c.textDecorationLine, fill: c.backgroundColor, shadow: c.boxShadow }; }, sel);
  // Arrive from the side: the straight path from the corner crosses "Plugins" and opens its menu over the buy box.
  const hover = async (sel) => {
    const el = h.page.locator(sel).first();
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    await h.page.mouse.move(box.x + box.width / 2, box.y + box.height + 40);
    await h.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 3 });
    await h.page.waitForTimeout(350);
  };
  await hover('.buybox__score a');
  const link = await look('.buybox__score a');
  expect(link.colour === 'rgb(56, 88, 233)' && link.line.includes('underline'), `the reviews link hovers in ${link.colour}, ${link.line}`);
  await close(h);
});

// ---------------------------------------------------------------------------
group('Buying');

await check('a billing period and a tier set every price, the button, the saving badge and the purchase bar, and the result is announced', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const read = () => h.page.evaluate(() => ({
    prices: [...document.querySelectorAll('.tier [data-tier-price]')].map((el) => el.textContent),
    was: document.querySelector('.tier [data-tier-anchor]').textContent,
    cta: document.querySelector('[data-cta-label]').textContent,
    save: [...document.querySelectorAll('[data-save-badge]')].map((el) => (el.hidden ? '' : el.textContent)),
    bar: document.querySelector('[data-bar-price]').textContent,
    barPrices: [...document.querySelectorAll('.sticky-buy__tier [data-tier-price]')].map((el) => el.textContent),
    choice: document.querySelector('[data-bar-choice]').textContent,
    pressed: [...document.querySelectorAll('.tier, .sticky-buy__tier, [data-billing]')].map((el) => el.getAttribute('aria-pressed')).join(' '),
    said: document.querySelector('[data-price-status]').textContent,
    role: document.querySelector('[data-price-status]').getAttribute('role'),
  }));
  const start = await read();
  expect(start.cta === 'Purchase\u00a0- $99' && start.bar === '$99/yr' && start.save.join('') === '' && start.said === '', `starts at "${start.cta}", "${start.bar}", saving "${start.save.join('')}", announced "${start.said}"`);
  // In document order: the two billing periods, the three tiers, the bar's three tiers.
  expect(start.pressed === 'true false true false false true false false', `pressed at the start: ${start.pressed}`);

  await h.page.click('[data-billing="lifetime"]');
  const life = await read();
  expect(life.prices.join(' ') === '$299 $499 $999' && life.was === '$1,495' && life.cta === 'Purchase\u00a0- $299' && life.bar === '$299 once', `lifetime: ${life.prices.join(' ')}, was ${life.was}, "${life.cta}", bar "${life.bar}"`);
  expect(life.barPrices.join(' ') === '$299 $499 $999', `the bar's tiers still read ${life.barPrices.join(' ')}`);

  await h.page.click('.tier:nth-child(2)');
  const five = await read();
  expect(five.cta === 'Purchase\u00a0- $499' && five.bar === '$499 once' && five.choice === '5 sites', `5 sites: "${five.cta}", bar "${five.bar}", "${five.choice}"`);
  expect(five.save.join('|') === 'Save $996|Save $996', `saving badges: ${five.save.join('|')}`);
  expect(five.pressed === 'false true false true false false true false', `pressed: ${five.pressed}`);
  expect(five.role === 'status' && /5 sites/.test(five.said) && /\$499 once/.test(five.said) && /Save \$996/.test(five.said), `announced: "${five.said}" (role ${five.role})`);

  await h.page.click('[data-billing="annual"]');
  const year = await read();
  expect(year.cta === 'Purchase\u00a0- $199' && year.bar === '$199/yr' && year.was === '$495' && year.save[0] === 'Save $296', `annual, 5 sites: "${year.cta}", "${year.bar}", was ${year.was}, ${year.save[0]}`);
  await close(h);
  expect(h.errors.length === 0, `script errors: ${h.errors.join(' | ')}`);
});

await check('the purchase bar appears once the buy box has scrolled away, follows the choice, changes it on a wide screen, keeps keyboard focus clear of itself and is gone before the footer', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const state = () => h.page.evaluate(() => ({
    hidden: document.querySelector('.sticky-buy').hidden,
    named: document.documentElement.classList.contains('has-sticky-buy'),
    pad: parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0,
    height: document.querySelector('.sticky-buy').getBoundingClientRect().height,
  }));
  let s = await state();
  expect(s.hidden && !s.named, 'the bar is showing at the top of the page');
  await showBar(h.page);
  s = await state();
  expect(!s.hidden && s.named && s.pad >= s.height, `bar ${s.height}px tall, the page keeps ${s.pad}px clear of it`);
  await h.page.click('.sticky-buy__tier:nth-child(3)');
  const picked = await h.page.evaluate(() => ({ box: document.querySelectorAll('.tier')[2].getAttribute('aria-pressed'), cta: document.querySelector('[data-cta-label]').textContent, bar: document.querySelector('[data-bar-price]').textContent }));
  expect(picked.box === 'true' && picked.cta === 'Purchase\u00a0- $499' && picked.bar === '$499/yr', `after "Unlimited sites" in the bar: buy box pressed ${picked.box}, "${picked.cta}", "${picked.bar}"`);
  await h.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await h.page.waitForFunction(() => document.querySelector('.sticky-buy').hidden, null, { timeout: 3000 }).catch(() => {});
  s = await state();
  expect(s.hidden && !s.named, 'the bar is still up over the footer');
  await close(h);

  const phone = await open(browser, PAGE, { width: 393, height: 852 });
  await setChoice(phone.page, 'lifetime', 2);
  await showBar(phone.page);
  const p = await phone.page.evaluate(() => ({
    tiers: document.querySelector('.sticky-buy__tiers').getBoundingClientRect().width,
    choice: document.querySelector('.sticky-buy__choice').getBoundingClientRect().width > 0 ? document.querySelector('.sticky-buy__choice').textContent : '',
    price: document.querySelector('[data-bar-price]').textContent,
  }));
  await close(phone);
  expect(p.tiers === 0 && p.choice === 'Unlimited sites' && p.price === '$999 once', `phone bar: tier buttons ${p.tiers}px wide, names "${p.choice}", price "${p.price}"`);
});

await check('a purchase button shows a ring until checkout arrives, leaves a click meant for a new tab alone, and recovers when the page comes back from history', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  // The page must stay to be looked at: the click is stopped after the button has seen it.
  await h.page.evaluate(() => document.addEventListener('click', (e) => { if (e.target.closest('[data-buy]')) e.preventDefault(); }));
  const look = () => h.page.evaluate(() => {
    const a = document.querySelector('.buybox [data-buy]');
    return { busy: a.classList.contains('is-busy'), aria: a.getAttribute('aria-busy'), ring: getComputedStyle(a, '::before').animationName, label: getComputedStyle(a.querySelector('span')).opacity, name: a.textContent };
  });
  await h.page.click('.buybox [data-buy]', { modifiers: ['Control'] });
  let s = await look();
  expect(!s.busy, 'a Ctrl-click, which opens a new tab, left this page showing the ring');
  await h.page.click('.buybox [data-buy]');
  s = await look();
  expect(s.busy && s.aria === 'true' && s.ring === 'buy-spin' && s.label === '0' && /Purchase/.test(s.name), `after a click: busy ${s.busy}, aria-busy ${s.aria}, ring "${s.ring}", label opacity ${s.label}, name "${s.name}"`);
  await h.page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  s = await look();
  expect(!s.busy && s.aria === null, 'back from history the button still shows the ring');
  await close(h);
});

// ---------------------------------------------------------------------------
group('Gallery and changelog');

await check('a thumbnail swaps the screenshot and its caption, and is marked as the one on show', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const before = await h.page.evaluate(() => ({ first: document.querySelector('[data-gallery-main]').alt, firstCaption: document.querySelector('[data-gallery-caption]').textContent }));
  await h.page.click('.gallery__thumb:nth-child(3)');
  const r = await h.page.evaluate((before) => {
    const thumbs = [...document.querySelectorAll('.gallery__thumb')];
    const main = document.querySelector('[data-gallery-main]'), cap = document.querySelector('[data-gallery-caption]');
    return {
      ...before,
      same: main.getAttribute('src') === thumbs[2].querySelector('img').getAttribute('src') || main.src === thumbs[2].querySelector('img').src,
      alt: main.alt, caption: cap.textContent, live: cap.getAttribute('aria-live'),
      current: thumbs.map((t) => t.getAttribute('aria-current') || '-').join(''), active: thumbs.map((t) => (t.classList.contains('is-active') ? 'x' : '-')).join(''),
      named: thumbs.every((t) => (t.getAttribute('aria-label') || t.querySelector('img').alt).length > 10),
    };
  }, before);
  await close(h);
  expect(r.same && r.alt.length > 20 && r.alt !== r.first, `main image: ${r.same ? 'swapped' : 'not swapped'}, alt "${r.alt}"`);
  expect(r.caption.length > 10 && r.caption !== r.firstCaption && r.live === 'polite', `caption "${r.caption}" (aria-live ${r.live})`);
  expect(r.current === '--true--' && r.active === '--x--', `current: ${r.current}, active: ${r.active}`);
  expect(r.named, 'a thumbnail has no name');
});

await check('"See what\'s new" opens the changelog; Escape and the close button shut it and give focus back; #changelog opens it', async () => {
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
    expect(log.versions === '3.6.3,3.6.2,3.6.0,3.5.7.2,3.5.7,3.5.6,3.5.5,3.5.4,3.5.3,3.5.2.2,3.5.2.1,3.5.2,3.5.1,3.5,3.4,3.3,3.2,3.1,3.0,2.5.3,2.5.2,2.5.1,2.5,2.4.9,2.4.8,2.4.7,2.4.6,2.4.5,2.4.4,2.4.3,2.4.2,2.4.1,2.4,2.3.1,2.3,2.2,2.1,2.0,1.9,1.8,1.7,1.6,1.5,1.4.1,1.4,1.3,1.2,1.1,1.0', log.versions);
    expect(log.seen && log.close, `${width}px: the last line or the close button is out of reach`);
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

await check('the part made by the landing page tool is connected to the site: buttons, support, jump links, questions, swiped cards', async () => {
  const h = await open(browser, PAGE, { width: 390 });
  const seen = await h.page.evaluate(() => ({
    buy: [...document.querySelectorAll('.lp a[data-product="yaypricing"]')].map((a) => a.getAttribute('href')).join(),
    loose: [...document.querySelectorAll('.lp a')].filter((a) => { const to = a.getAttribute('href'); return !to || (to.startsWith('#') && !document.getElementById(to.slice(1))); }).map((a) => a.textContent),
    support: document.querySelectorAll('.lp a[href="support.html"]').length,
    rows: [...document.querySelectorAll('.yay-swipe')].map((row) => row.scrollWidth > row.clientWidth + 100 && new Set([...row.querySelectorAll('.wp-block-column, .yay-review')].map((c) => Math.round(c.getBoundingClientRect().top))).size === 1),
    open: document.querySelectorAll('.yay-question[open]').length,
    reviews: document.querySelectorAll('#reviews.yay-page').length === 1,
    raw: document.querySelectorAll('blocks').length,
  }));
  await h.page.locator('.yay-question summary').nth(1).click();
  const now = await h.page.locator('.yay-question[open]').count();
  await close(h);
  expect(seen.reviews, 'the rating leads to no reviews');
  expect(seen.buy === 'checkout.html?item=yaypricing', `the closing button leads to ${seen.buy}`);
  expect(!seen.loose.length, `links to nowhere: ${seen.loose.join(', ')}`);
  expect(seen.support === 1 && seen.raw === 0, 'the support link or the blocks are missing');
  expect(seen.rows.length === 3 && seen.rows.every(Boolean), `swiped rows: ${seen.rows}`);
  expect(seen.open === 1 && now === 2, 'the questions do not open');
});

// ---------------------------------------------------------------------------
group('Without script, in forced colours, with reduced motion');

await check('with JavaScript off every question (they open by themselves) and the one-off prices are there, and controls that could do nothing are left out', async () => {
  const bad = [];
  for (const width of [393, 1440]) {
    const h = await open(browser, PAGE, { width, js: false });
    const r = await h.page.evaluate(() => {
      const up = (el) => !!el && el.getBoundingClientRect().height > 0;
      return {
        cls: document.documentElement.className,
        questions: document.querySelectorAll('.yay-question').length,
        answers: [...document.querySelectorAll('.yay-question')].filter((q) => up(q.querySelector('summary'))).length,
        once: [...document.querySelectorAll('.tier__note')].map((n) => n.innerText.trim()).join(' | '),
        shown: ['.billing', '.sticky-buy', '[data-changelog]'].filter((sel) => up(document.querySelector(sel))),
      };
    });
    await close(h);
    if (r.cls !== 'no-js') bad.push(`${width}px: the page is "${r.cls}"`);
    if (!r.questions || r.answers !== r.questions) bad.push(`${width}px: ${r.answers} of ${r.questions} questions on show`);
    if (r.once !== 'For one store, or $299 once | Up to 5 stores, or $499 once | For agencies, or $999 once') bad.push(`${width}px: tier notes "${r.once}"`);
    if (r.shown.length) bad.push(`${width}px: still showing ${r.shown.join(', ')}`);
  }
  const h = await open(browser, PAGE, { width: 1440 });
  const once = await h.page.evaluate(() => [...document.querySelectorAll('.tier__once')].filter((el) => el.getBoundingClientRect().width > 0).length);
  await close(h);
  if (once) bad.push(`with script: ${once} one-off prices on show`);
  expect(bad.length === 0, bad.join(' ; '));
});

await check('forced colours: the chosen billing period, tier and thumbnail are each still marked', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, forcedColors: 'active' });
  await context.route(/^https?:\/\//, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(SITE, `${PAGE}.html`)).href, { waitUntil: 'load' });
  await page.waitForTimeout(150);
  const r = await page.evaluate(() => {
    const cs = (sel, pseudo) => getComputedStyle(document.querySelector(sel), pseudo);
    return {
      forced: matchMedia('(forced-colors: active)').matches,
      billing: cs('.billing button.is-active').backgroundColor !== cs('.billing button:not(.is-active)').backgroundColor,
      tier: cs('.tier.is-active').outlineStyle === 'solid' && cs('.tier:not(.is-active)').outlineStyle === 'none',
      dot: cs('.tier.is-active .tier__dot span').backgroundColor !== cs('.tier:not(.is-active) .tier__dot span').backgroundColor,
      thumb: cs('.gallery__thumb.is-active').outlineStyle === 'solid' && cs('.gallery__thumb:not(.is-active)').outlineStyle === 'none',
      barTier: cs('.sticky-buy__tier.is-active').outlineStyle === 'solid',
    };
  });
  await page.evaluate(() => document.querySelector('[data-changelog-open]').scrollIntoView({ block: 'center' }));
  await page.click('[data-changelog-open]');
  const edge = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-changelog]')).borderTopWidth));
  await context.close();
  expect(r.forced, 'the browser is not in a forced-colours mode');
  const lost = Object.entries(r).filter(([, ok]) => !ok).map(([what]) => what);
  expect(lost.length === 0, `no longer marked: ${lost.join(', ')}`);
  expect(edge >= 1, 'the dialog has no edge against the page');
});

await check('reduced motion: the purchase ring does not turn', async () => {
  const h = await open(browser, PAGE, { width: 393, height: 852, reducedMotion: 'reduce' });
  const ring = await h.page.evaluate(() => {
    const a = document.querySelector('.buybox [data-buy]');
    a.classList.add('is-busy');
    const name = getComputedStyle(a, '::before').animationName;
    a.classList.remove('is-busy');
    return name;
  });
  await close(h);
  expect(ring === 'none', `the ring's animation is "${ring}"`);
});

group('After review');

await check('with script off the tiers read as a price list and the thumbnails, which could do nothing, are gone', async () => {
  const h = await open(browser, PAGE, { js: false });
  const got = await h.page.evaluate(() => ({
    thumbs: document.querySelector('.gallery__thumbs').getBoundingClientRect().height,
    dots: [...document.querySelectorAll('.tier__dot')].filter((d) => d.getBoundingClientRect().height).length,
    borders: new Set([...document.querySelectorAll('.tier')].map((t) => getComputedStyle(t).borderColor + getComputedStyle(t).backgroundColor)).size,
    events: getComputedStyle(document.querySelector('.tier')).pointerEvents,
  }));
  await h.context.close();
  expect(got.thumbs === 0 && got.dots === 0 && got.borders === 1 && got.events === 'none', JSON.stringify(got));
});

await browser.close();
process.exit(report());
