#!/usr/bin/env node
// Checks for the YayPricing product page (docs/yaypricing.html).
//
//   node build.mjs && node tests/pages/yaypricing.test.mjs
//
// Like the shared suite, these drive the built page in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, open, overflowOffenders, SITE, group, check, expect, report } from '../lib.mjs';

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
// Anything not on show (a closed tab, a hidden badge) is skipped. Words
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
      const mids = [...el.children].filter(shown).filter((c) => getComputedStyle(c).position !== 'absolute').map((c) => { const r = c.getBoundingClientRect(); return (r.top + r.bottom) / 2; });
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
  await page.evaluate(() => window.scrollTo(0, document.querySelector('.inbox').getBoundingClientRect().top + window.scrollY));
  await page.waitForFunction(() => !document.querySelector('.sticky-buy').hidden, null, { timeout: 3000 });
};

// ---------------------------------------------------------------------------
group('Layout at every width');

// One window per kind of device, resized through every width: a layout that
// "just fits" at the usual test widths comes apart between them.
await check('no sideways scroll at every 10px from 320px to 1300px, with each of the three tabs open', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    for (const tab of ['reviews', 'changelog', 'faq']) {
      await page.evaluate((tab) => document.getElementById(`tab-${tab}`).click(), tab);
      const who = await overflowOffenders(page);
      if (who.length) bad.push(`${width}px, ${tab}: ${who[0]}`);
    }
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

// The things the design drew on one line: a name with its badge, a price, a
// button label, a tab, a row of rating and price. With annual prices and
// with the longest ones (lifetime, the tier that carries an old price).
const ONE_LINE = [
  '.breadcrumb a', '.breadcrumb [aria-current]',
  '.buybox__head h1', '.buybox__head .chip-card', '.buybox__score', '.buybox__installs',
  '.billing button', '.tier__sites', '.tier__note', '.tier__flag', '.tier__price',
  '.buybox__bundle > *', '[data-cta-label]', '.buybox__save', '.buybox__demo a', '.buybox__guarantee', '.buybox__specs dt', '.buybox__specs dd',
  '.product-compat li', '.casestudy__kicker', '.casestudy__stat strong', '.casestudy__link',
  '.tab', '.reviews__count', '.reviews__write', '.badge', '.pager__count', '.pager button',
  '.related__all', '.plugin-card__name', '.plugin-card__price',
  '.cta-solid', '.cta-ghost', '.cta-band__trust > span',
];
const ROWS = ['.breadcrumb', '.buybox__head', '.billing', '.pager__nav', '.plugin-card__meta', '.buybox__pay'];

await check('at every 10px from 320px to 1300px nothing the design drew on one line wraps or leaves the screen, with the shortest prices and with the longest', async () => {
  const bad = [];
  for (const [billing, tier] of [['annual', 0], ['lifetime', 1]]) {
    await sweep(async (page, width) => {
      await setChoice(page, billing, tier);
      // The second pass also looks at the second page of reviews, which has the longest title.
      if (billing === 'lifetime') await page.evaluate(() => { if (document.querySelectorAll('.review')[5].hidden) document.querySelector('[data-review-page="2"]').click(); });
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

await check('phone: all five thumbnails are on screen, the three figures stay side by side inside their cards, and the score sits beside the rating bars', async () => {
  const bad = [];
  for (const width of [320, 360, 393, 430, 620]) {
    const h = await open(browser, PAGE, { width, height: 852 });
    const r = await h.page.evaluate(() => {
      const out = [];
      const edge = document.documentElement.clientWidth;
      const thumbs = [...document.querySelectorAll('.gallery__thumb')].map((t) => t.getBoundingClientRect());
      if (thumbs.length !== 5 || thumbs.some((t) => t.left < 0 || t.right > edge + 0.5 || t.width < 40)) out.push('a thumbnail is off screen or under 40px wide');
      if (new Set(thumbs.map((t) => Math.round(t.top))).size !== 1) out.push('the thumbnails are not one row');
      const stats = [...document.querySelectorAll('.casestudy__stat')];
      if (new Set(stats.map((s) => Math.round(s.getBoundingClientRect().top))).size !== 1) out.push('the figures are not side by side');
      for (const s of stats) {
        const box = s.getBoundingClientRect(), pad = parseFloat(getComputedStyle(s).paddingLeft);
        for (const part of s.children) {
          const range = document.createRange(); range.selectNodeContents(part);
          const t = range.getBoundingClientRect();
          if (t.right > box.right - pad + 1 || t.left < box.left + pad - 1) out.push(`"${part.textContent}" runs out of its card`);
        }
      }
      const score = document.querySelector('.reviews__score').getBoundingClientRect();
      const bars = document.querySelector('.histogram').getBoundingClientRect();
      if (!(bars.left >= score.right && bars.top < score.bottom && bars.width >= 120)) out.push(`the bars (${Math.round(bars.width)}px) are not beside the score`);
      const nav = document.querySelector('.pager__nav').getBoundingClientRect(), count = document.querySelector('.pager__count').getBoundingClientRect();
      if (!(count.top >= nav.bottom)) out.push('the review count is not under the pager');
      if (Math.abs((nav.left + nav.right) / 2 - edge / 2) > 2) out.push('the pager is not centred');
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
    const short = await h.page.evaluate(() => [...document.querySelectorAll('.billing button, .tier, .buybox__bundle, .buybox__cta .btn, .tab, .reviews__write, .pager button, .cta-solid, .cta-ghost')]
      .filter((el) => el.getBoundingClientRect().height > 0 && el.getBoundingClientRect().height < 43.5)
      .map((el) => `${el.innerText.replace(/\s+/g, ' ').trim().slice(0, 20)} is ${Math.round(el.getBoundingClientRect().height)}px tall`));
    bad.push(...short.map((s) => `${width}px: ${s}`));
    const links = await h.page.evaluate(reach, { selector: '.breadcrumb a, .buybox__score a, .buybox__demo a, .casestudy__link, .related__all, .related__more a, .gallery__thumb', min: 44 });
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
    await h.page.evaluate(() => { document.querySelector('#tab-changelog').click(); });
    bad.push(...(await h.page.evaluate(reach, { selector: '.changelog__more', min: 44 })).map((s) => `${width}px: ${s}`));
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
    boxes: [...document.querySelectorAll('.billing button, .tier, .tab, .pager button, .reviews__write, .buybox__demo a, .related__all')].map((el) => { const r = el.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width, r.height].map((n) => Math.round(n * 10) / 10).join(','); }).join(' | '),
  }));
  const mouse = await open(browser, PAGE, { width: 1366, touch: false });
  const drawn = await measure(mouse.page);
  await close(mouse);
  const h = await open(browser, PAGE, { width: 1366, touch: true });
  const touched = await measure(h.page);
  const tight = await h.page.evaluate(reach, { selector: '.tab, .pager button:not(:disabled), .breadcrumb a, .buybox__score a, .buybox__demo a, .casestudy__link, .related__all, .related__more a', min: 44 });
  await h.page.evaluate(() => document.querySelector('[data-review-open]').click());
  const inside = await h.page.evaluate(reach, { selector: '.modal__close, .rating-picker label', min: 44 });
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

await check('each rating bar is filled to its share: 92%, 6%, 1% and two slivers', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const fills = await h.page.evaluate(() => [...document.querySelectorAll('.histogram__track')].map((track) => {
    const fill = track.querySelector('.histogram__fill').getBoundingClientRect();
    return { share: fill.width / track.getBoundingClientRect().width, height: fill.height, colour: getComputedStyle(track.querySelector('.histogram__fill')).backgroundColor };
  }));
  await close(h);
  const want = [0.92, 0.06, 0.01, 0.005, 0.005];
  expect(fills.length === 5, `${fills.length} bars`);
  fills.forEach((f, i) => {
    expect(Math.abs(f.share - want[i]) < 0.004, `bar ${i + 1} is filled to ${(f.share * 100).toFixed(1)}%`);
    expect(f.height === 8 && f.colour === 'rgb(240, 184, 73)', `bar ${i + 1} is ${f.height}px tall in ${f.colour}`);
  });
});

await check('hover, as in the design: "113 reviews" turns blue and underlines, a review page lifts, the current page and a button that can do nothing stay as they are', async () => {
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

  const rest = { one: await look('[data-review-page="1"]'), two: await look('[data-review-page="2"]'), prev: await look('[data-review-prev]') };
  await hover('[data-review-page="2"]');
  const two = await look('[data-review-page="2"]');
  expect(two.shadow !== rest.two.shadow && two.fill === 'rgb(255, 255, 255)', `page 2 under the pointer: fill ${two.fill}, shadow ${two.shadow === rest.two.shadow ? 'unchanged' : 'changed'}`);
  await hover('[data-review-page="1"]');
  const one = await look('[data-review-page="1"]');
  expect(one.fill === rest.one.fill && one.fill === 'rgb(30, 30, 30)', `the current page went from ${rest.one.fill} to ${one.fill}`);
  await hover('[data-review-prev]');
  const prev = await look('[data-review-prev]');
  expect(prev.shadow === rest.prev.shadow, 'the disabled "Prev" reacts to the pointer');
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
group('Gallery, tabs and reviews');

await check('a thumbnail swaps the screenshot and its caption, and is marked as the one on show', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  await h.page.click('.gallery__thumb:nth-child(3)');
  const r = await h.page.evaluate(() => {
    const thumbs = [...document.querySelectorAll('.gallery__thumb')];
    const main = document.querySelector('[data-gallery-main]'), cap = document.querySelector('[data-gallery-caption]');
    return {
      same: main.getAttribute('src') === thumbs[2].querySelector('img').getAttribute('src') || main.src === thumbs[2].querySelector('img').src,
      alt: main.alt, caption: cap.textContent, live: cap.getAttribute('aria-live'),
      current: thumbs.map((t) => t.getAttribute('aria-current') || '-').join(''), active: thumbs.map((t) => (t.classList.contains('is-active') ? 'x' : '-')).join(''),
      named: thumbs.every((t) => (t.getAttribute('aria-label') || t.querySelector('img').alt).length > 10),
    };
  });
  await close(h);
  expect(r.same && r.alt === 'What customers see - sale price and offer description on the product page', `main image: ${r.same ? 'swapped' : 'not swapped'}, alt "${r.alt}"`);
  expect(r.caption === 'What customers see\u00a0- sale price and offer description on the product page' && r.live === 'polite', `caption "${r.caption}" (aria-live ${r.live})`);
  expect(r.current === '--true--' && r.active === '--x--', `current: ${r.current}, active: ${r.active}`);
  expect(r.named, 'a thumbnail has no name');
});

await check('tabs: a click, the arrow keys, Home and End each open a panel; one tab is in the Tab order; the address names the open tab', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const state = () => h.page.evaluate(() => ({
    selected: [...document.querySelectorAll('[role="tab"]')].map((t) => t.getAttribute('aria-selected')).join(' '),
    stops: [...document.querySelectorAll('[role="tab"]')].map((t) => t.tabIndex).join(' '),
    open: [...document.querySelectorAll('[role="tabpanel"]')].filter((p) => !p.hidden && p.getBoundingClientRect().height > 0).map((p) => p.id).join(' '),
    focus: document.activeElement.id, hash: location.hash,
    wired: [...document.querySelectorAll('[role="tab"]')].every((t) => document.getElementById(t.getAttribute('aria-controls')).getAttribute('aria-labelledby') === t.id),
  }));
  let s = await state();
  expect(s.selected === 'true false false' && s.stops === '0 -1 -1' && s.open === 'panel-reviews' && s.wired, `at rest: selected ${s.selected}, tab stops ${s.stops}, open ${s.open}, wired ${s.wired}`);
  await h.page.click('#tab-changelog');
  s = await state();
  expect(s.selected === 'false true false' && s.stops === '-1 0 -1' && s.open === 'panel-changelog' && s.hash === '#changelog', `after a click on Changelog: ${JSON.stringify(s)}`);
  await h.page.keyboard.press('ArrowRight');
  s = await state();
  expect(s.open === 'panel-faq' && s.focus === 'tab-faq' && s.hash === '#faq', `ArrowRight: ${JSON.stringify(s)}`);
  await h.page.keyboard.press('ArrowRight');
  s = await state();
  expect(s.open === 'panel-reviews' && s.focus === 'tab-reviews', `ArrowRight past the last tab: ${JSON.stringify(s)}`);
  await h.page.keyboard.press('End');
  s = await state();
  expect(s.open === 'panel-faq' && s.focus === 'tab-faq', `End: ${JSON.stringify(s)}`);
  await h.page.keyboard.press('ArrowLeft');
  s = await state();
  expect(s.open === 'panel-changelog' && s.focus === 'tab-changelog' && s.stops === '-1 0 -1', `ArrowLeft: ${JSON.stringify(s)}`);
  await h.page.keyboard.press('Home');
  s = await state();
  expect(s.open === 'panel-reviews' && s.focus === 'tab-reviews' && s.selected === 'true false false', `Home: ${JSON.stringify(s)}`);
  await close(h);
  expect(h.errors.length === 0, `script errors: ${h.errors.join(' | ')}`);
});

await check('the address opens a tab: #faq arrives on the FAQ with the tabs at the top of the screen, and "113 reviews" in the buy box leads back to the reviews', async () => {
  const h = await open(browser, PAGE, { width: 1440, hash: '#faq' });
  await h.page.waitForTimeout(300);
  const arrived = await h.page.evaluate(() => ({
    open: [...document.querySelectorAll('[role="tabpanel"]')].filter((p) => !p.hidden).map((p) => p.id).join(' '),
    top: Math.round(document.getElementById('tabs').getBoundingClientRect().top),
    answer: document.querySelector('#panel-faq .faq__a').getBoundingClientRect().height > 0,
  }));
  expect(arrived.open === 'panel-faq' && arrived.answer && Math.abs(arrived.top) <= 2, `#faq: open ${arrived.open}, the tabs section is ${arrived.top}px from the top`);
  await h.page.evaluate(() => window.scrollTo(0, 0));
  await h.page.click('.buybox__score a');
  await h.page.waitForTimeout(300);
  const back = await h.page.evaluate(() => ({
    open: [...document.querySelectorAll('[role="tabpanel"]')].filter((p) => !p.hidden).map((p) => p.id).join(' '),
    top: Math.round(document.getElementById('tabs').getBoundingClientRect().top),
  }));
  await close(h);
  expect(back.open === 'panel-reviews' && Math.abs(back.top) <= 2, `after "113 reviews": open ${back.open}, the tabs section is ${back.top}px from the top`);
});

await check('reviews: five to a page; turning the page shows the next five, announces the range, disables the button with nowhere to go and moves focus to the list', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const state = () => h.page.evaluate(() => ({
    shown: [...document.querySelectorAll('.review')].map((r, i) => (r.getBoundingClientRect().height > 0 ? i + 1 : '')).join(''),
    range: document.querySelector('.pager__count').textContent.replace(/\s+/g, ' ').trim(),
    live: document.querySelector('.pager__count').getAttribute('role'),
    current: [...document.querySelectorAll('[data-review-page]')].map((b) => b.getAttribute('aria-current') || '-').join(' '),
    prev: document.querySelector('[data-review-prev]').disabled, next: document.querySelector('[data-review-next]').disabled,
    focus: document.activeElement.className,
    named: [...document.querySelectorAll('.pager button')].every((b) => /page/i.test(b.getAttribute('aria-label') || '')),
  }));
  let s = await state();
  expect(s.shown === '12345' && s.range === 'Showing 1\u20135 of 113 reviews' && s.prev && !s.next && s.current === 'page -' && s.live === 'status' && s.named, `page 1: ${JSON.stringify(s)}`);
  await h.page.click('[data-review-next]');
  s = await state();
  expect(s.shown === '678910' && s.range === 'Showing 6\u201310 of 113 reviews' && !s.prev && s.next && s.current === '- page', `after Next: ${JSON.stringify(s)}`);
  expect(s.focus === 'reviews__list', `focus is on "${s.focus}" (the button that was pressed is now disabled)`);
  await h.page.click('[data-review-page="1"]');
  s = await state();
  expect(s.shown === '12345' && s.prev && !s.next, `back on page 1: ${JSON.stringify(s)}`);
  await close(h);
});

await check('phone: turning a page of reviews brings the start of the list back on screen', async () => {
  const h = await open(browser, PAGE, { width: 393, height: 852 });
  await h.page.evaluate(() => document.querySelector('[data-review-next]').scrollIntoView({ block: 'center' }));
  const before = await h.page.evaluate(() => document.querySelector('.reviews__list').getBoundingClientRect().top);
  await h.page.tap('[data-review-next]');
  await h.page.waitForTimeout(1500);
  const after = await h.page.evaluate(() => ({ top: document.querySelector('.reviews__list').getBoundingClientRect().top, first: document.querySelectorAll('.review')[5].getBoundingClientRect().top }));
  await close(h);
  expect(before < -200, `the list started ${Math.round(before)}px above the screen: this check needs it out of view`);
  expect(after.top >= 0 && after.top < 60 && after.first >= 0, `after the tap the list starts at ${Math.round(after.top)}px`);
});

// ---------------------------------------------------------------------------
group('Review dialog');

const dialogState = (page) => page.evaluate(() => {
  const d = document.querySelector('[data-review-modal]');
  const a = document.activeElement;
  return {
    open: d.open, modal: d.open && d.matches(':modal'), named: !!document.getElementById(d.getAttribute('aria-labelledby')),
    inside: d.contains(a), focus: a.getAttribute('data-review-open') !== null ? 'opener' : (a.getAttribute('name') || a.id || a.className || a.tagName) + (a.value && a.type === 'radio' ? a.value : ''),
    locked: document.documentElement.classList.contains('is-modal-open') && getComputedStyle(document.documentElement).overflowY === 'hidden',
  };
});

await check('opens as a modal dialog that takes focus, keeps Tab inside and holds the page behind it still; Escape, its ✕ and a click outside close it and hand focus back', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  await h.page.evaluate(() => document.querySelector('[data-review-open]').scrollIntoView({ block: 'center' }));
  await h.page.focus('[data-review-open]');
  await h.page.keyboard.press('Enter');
  let s = await dialogState(h.page);
  expect(s.open && s.modal && s.named && s.inside && s.focus === 'rating5' && s.locked, `opened from the keyboard: ${JSON.stringify(s)}`);
  // Title, review, submit, close, rating, and round again; then the same backwards.
  const seen = [];
  for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
    await h.page.keyboard.press(key);
    const now = await dialogState(h.page);
    expect(now.inside, `${key} left the dialog for "${now.focus}"`);
    seen.push(now.focus.split(' ')[0]);
  }
  expect(seen.join(' ') === 'title review btn modal__close rating5 title rating5 modal__close btn', `Tab went ${seen.join(' ')}`);
  await h.page.keyboard.press('Escape');
  // The browser reports its own closing a moment after it happens.
  await h.page.waitForFunction(() => !document.documentElement.classList.contains('is-modal-open'), null, { timeout: 2000 }).catch(() => {});
  s = await dialogState(h.page);
  expect(!s.open && s.focus === 'opener' && !s.locked, `after Escape: ${JSON.stringify(s)}`);

  await h.page.click('[data-review-open]');
  await h.page.click('.modal__close');
  s = await dialogState(h.page);
  expect(!s.open && s.focus === 'opener' && !s.locked, `after its close button: ${JSON.stringify(s)}`);

  await h.page.click('[data-review-open]');
  // A press that starts in a field and ends outside (selecting text) is not a click outside.
  const field = await h.page.locator('#rv-title').boundingBox();
  await h.page.mouse.move(field.x + 20, field.y + 20);
  await h.page.mouse.down();
  await h.page.mouse.move(20, 20, { steps: 4 });
  await h.page.mouse.up();
  s = await dialogState(h.page);
  expect(s.open, 'letting go of a selection outside the dialog closed it');
  await h.page.mouse.click(20, 20);
  s = await dialogState(h.page);
  expect(!s.open && s.focus === 'opener', `after a click outside: ${JSON.stringify(s)}`);
  await close(h);
  expect(h.errors.length === 0, `script errors: ${h.errors.join(' | ')}`);
});

await check('the rating is a group of radio buttons under the stars: the arrow keys and a click change it, and the stars follow', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  await h.page.evaluate(() => document.querySelector('[data-review-open]').scrollIntoView({ block: 'center' }));
  await h.page.click('[data-review-open]');
  const stars = () => h.page.evaluate(() => ({
    checked: (document.querySelector('.rating-picker input:checked') || {}).value,
    on: [...document.querySelectorAll('.rating-picker label')].map((l) => (getComputedStyle(l.querySelector('svg')).color === 'rgb(240, 184, 73)' ? '★' : '☆')).join(''),
    group: document.querySelector('.rating-picker').getAttribute('role'), label: !!document.getElementById(document.querySelector('.rating-picker').getAttribute('aria-labelledby')),
    names: [...document.querySelectorAll('.rating-picker input')].map((i) => i.getAttribute('aria-label')).join(', '),
    size: Math.round(document.querySelector('.rating-picker input').getBoundingClientRect().width),
  }));
  let s = await stars();
  expect(s.checked === '5' && s.on === '★★★★★' && s.group === 'radiogroup' && s.label && s.names === '1 star, 2 stars, 3 stars, 4 stars, 5 stars' && s.size === 34, `at rest: ${JSON.stringify(s)}`);
  await h.page.keyboard.press('ArrowLeft');
  await h.page.keyboard.press('ArrowLeft');
  s = await stars();
  expect(s.checked === '3' && s.on === '★★★☆☆', `two presses of ArrowLeft: rating ${s.checked}, ${s.on}`);
  await h.page.click('.rating-picker label:nth-child(2)');
  s = await stars();
  expect(s.checked === '2' && s.on === '★★☆☆☆', `a click on the second star: rating ${s.checked}, ${s.on}`);
  await close(h);
});

await check('submitting thanks the visitor and moves focus to the message; the next review starts from an empty form, and one left unfinished is kept', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  await h.page.evaluate(() => document.querySelector('[data-review-open]').scrollIntoView({ block: 'center' }));
  const view = () => h.page.evaluate(() => {
    const d = document.querySelector('[data-review-modal]');
    const up = (sel) => { const el = d.querySelector(sel); return !!el && el.getBoundingClientRect().height > 0; };
    return { open: d.open, form: up('[data-review-form]'), done: up('[data-review-done]'), focus: document.activeElement.textContent.replace(/\s+/g, ' ').trim().slice(0, 30), title: d.querySelector('#rv-title').value, body: d.querySelector('#rv-body').value, rating: d.querySelector('.rating-picker input:checked').value };
  });
  await h.page.click('[data-review-open]');
  await h.page.click('.rating-picker label:nth-child(4)');
  await h.page.fill('#rv-title', 'Half a thought');
  await h.page.keyboard.press('Escape');
  await h.page.click('[data-review-open]');
  let s = await view();
  expect(s.form && !s.done && s.title === 'Half a thought' && s.rating === '4', `reopened after Escape: ${JSON.stringify(s)}`);

  await h.page.fill('#rv-body', 'It does what it says.');
  await h.page.focus('#rv-title');
  await h.page.keyboard.press('Enter');
  s = await view();
  expect(s.open && !s.form && s.done && s.focus === 'Thanks - your review is in.', `after Enter in the title field: ${JSON.stringify(s)}`);
  await h.page.click('[data-review-done] [data-review-close]');
  s = await view();
  expect(!s.open, 'the "Done" button left the dialog open');
  await h.page.click('[data-review-open]');
  s = await view();
  expect(s.form && !s.done && s.title === '' && s.body === '' && s.rating === '5', `a new review: ${JSON.stringify(s)}`);
  await close(h);
});

await check('the dialog fits a 320x568 screen with every field at 16px, and on a shorter screen it scrolls inside itself while the page behind stays put', async () => {
  const h = await open(browser, PAGE, { width: 320, height: 568 });
  await h.page.evaluate(() => document.querySelector('[data-review-open]').scrollIntoView({ block: 'center' }));
  const at = await h.page.evaluate(() => window.scrollY);
  await h.page.tap('[data-review-open]');
  const fit = await h.page.evaluate(() => {
    const d = document.querySelector('[data-review-modal]').getBoundingClientRect();
    const send = document.querySelector('[data-review-submit]').getBoundingClientRect();
    return {
      top: d.top, bottom: d.bottom, left: d.left, right: d.right, send: send.bottom, sendHeight: send.height,
      small: [...document.querySelectorAll('.modal .input, .modal .textarea')].map((f) => parseFloat(getComputedStyle(f).fontSize)).filter((n) => n < 16),
      targets: [...document.querySelectorAll('.modal__close, .rating-picker label')].map((el) => Math.round(Math.min(el.getBoundingClientRect().width, el.getBoundingClientRect().height))).filter((n) => n < 44),
    };
  });
  expect(fit.top >= 0 && fit.bottom <= 568 && fit.left >= 0 && fit.right <= 320 && fit.send <= fit.bottom, `dialog from ${Math.round(fit.top)} to ${Math.round(fit.bottom)}px of a 568px screen, its button ends at ${Math.round(fit.send)}px`);
  expect(fit.small.length === 0, `field text at ${fit.small.join(', ')}px`);
  expect(fit.targets.length === 0 && fit.sendHeight >= 44, `close button or stars ${fit.targets.join(', ')}px, submit ${fit.sendHeight}px tall`);

  await h.page.setViewportSize({ width: 320, height: 380 });
  const short = await h.page.evaluate(() => {
    const d = document.querySelector('[data-review-modal]'), body = d.querySelector('.modal__body');
    const box = d.getBoundingClientRect();
    document.querySelector('[data-review-submit]').scrollIntoView({ block: 'end' });
    const send = document.querySelector('[data-review-submit]').getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, scrolls: body.scrollHeight > body.clientHeight + 1, moved: body.scrollTop > 0, send: send.bottom, head: d.querySelector('.modal__head').getBoundingClientRect().top - box.top };
  });
  const now = await h.page.evaluate(() => window.scrollY);
  await close(h);
  expect(short.top >= 0 && short.bottom <= 380, `on a 380px tall screen the dialog runs from ${Math.round(short.top)} to ${Math.round(short.bottom)}px`);
  expect(short.scrolls && short.moved && short.send <= short.bottom + 0.5 && Math.abs(short.head) < 1.5, `its body ${short.scrolls ? 'scrolls' : 'does not scroll'}; the submit button ends at ${Math.round(short.send)}px; its title bar moved ${Math.round(short.head)}px`);
  expect(Math.abs(now - at) < 2, `the page behind moved from ${at} to ${now}`);
});

// ---------------------------------------------------------------------------
group('Without script, in forced colours, with reduced motion');

await check('with JavaScript off the three panels follow one another under headings, all ten reviews and the one-off prices can be read, and controls that could do nothing are left out', async () => {
  const bad = [];
  for (const width of [393, 1440]) {
    const h = await open(browser, PAGE, { width, js: false });
    const r = await h.page.evaluate(() => {
      const up = (el) => !!el && el.getBoundingClientRect().height > 0;
      return {
        cls: document.documentElement.className,
        panels: [...document.querySelectorAll('.tabpanel')].map((p) => (up(p) ? p.querySelector('.tabpanel__title').textContent : '')).join(' / '),
        headings: [...document.querySelectorAll('.tabpanel__title')].map((t) => Math.round(t.getBoundingClientRect().height)),
        reviews: [...document.querySelectorAll('.review')].filter(up).length,
        answers: [...document.querySelectorAll('.faq__a')].filter(up).length,
        once: [...document.querySelectorAll('.tier__note')].map((n) => n.innerText.trim()).join(' | '),
        dead: ['.tablist', '.pager', '.reviews__write', '.billing'].filter((sel) => up(document.querySelector(sel))),
        bar: up(document.querySelector('.sticky-buy')), dialog: up(document.querySelector('[data-review-modal]')),
      };
    });
    await close(h);
    if (r.cls !== 'no-js') bad.push(`${width}px: the page is "${r.cls}"`);
    if (r.panels !== 'Reviews / Changelog / FAQ' || r.headings.some((n) => n < 20)) bad.push(`${width}px: panels "${r.panels}", headings ${r.headings.join('/')}px tall`);
    if (r.reviews !== 10 || r.answers !== 6) bad.push(`${width}px: ${r.reviews} reviews and ${r.answers} answers on show`);
    if (r.once !== 'For one store, or $299 once | Up to 5 stores, or $499 once | For agencies, or $999 once') bad.push(`${width}px: tier notes "${r.once}"`);
    if (r.dead.length || r.bar || r.dialog) bad.push(`${width}px: still showing ${[...r.dead, r.bar ? 'the purchase bar' : '', r.dialog ? 'the dialog' : ''].filter(Boolean).join(', ')}`);
  }
  // With script on, none of that layer shows.
  const h = await open(browser, PAGE, { width: 1440 });
  const on = await h.page.evaluate(() => ({
    once: [...document.querySelectorAll('.tier__once')].filter((el) => el.getBoundingClientRect().width > 0).length,
    headings: [...document.querySelectorAll('.tabpanel__title')].filter((el) => el.getBoundingClientRect().width > 2).length,
    reviews: [...document.querySelectorAll('.review')].filter((el) => el.getBoundingClientRect().height > 0).length,
  }));
  await close(h);
  if (on.once || on.headings || on.reviews !== 5) bad.push(`with script: ${on.once} one-off prices, ${on.headings} panel headings and ${on.reviews} reviews on show`);
  expect(bad.length === 0, bad.join(' ; '));
});

await check('forced colours: the chosen billing period, tier, tab, review page and thumbnail are each still marked, and the rating bars are still drawn', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, forcedColors: 'active' });
  await context.route(/^https?:\/\//, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(SITE, `${PAGE}.html`)).href, { waitUntil: 'load' });
  await page.waitForTimeout(150);
  const r = await page.evaluate(() => {
    const cs = (sel, pseudo) => getComputedStyle(document.querySelector(sel), pseudo);
    const page = cs('body').backgroundColor;
    return {
      forced: matchMedia('(forced-colors: active)').matches,
      billing: cs('.billing button.is-active').backgroundColor !== cs('.billing button:not(.is-active)').backgroundColor,
      tier: cs('.tier.is-active').outlineStyle === 'solid' && cs('.tier:not(.is-active)').outlineStyle === 'none',
      dot: cs('.tier.is-active .tier__dot span').backgroundColor !== cs('.tier:not(.is-active) .tier__dot span').backgroundColor,
      tab: cs('.tab.is-active', '::after').backgroundColor !== page,
      pager: cs('.pager__page.is-active').backgroundColor !== cs('.pager__page:not(.is-active)').backgroundColor,
      thumb: cs('.gallery__thumb.is-active').outlineStyle === 'solid' && cs('.gallery__thumb:not(.is-active)').outlineStyle === 'none',
      bars: cs('.histogram__fill').backgroundColor !== page && parseFloat(cs('.histogram__track').borderTopWidth) > 0,
      barTier: cs('.sticky-buy__tier.is-active').outlineStyle === 'solid',
    };
  });
  await page.evaluate(() => document.querySelector('[data-review-open]').scrollIntoView({ block: 'center' }));
  await page.click('[data-review-open]');
  await page.keyboard.press('ArrowLeft');
  const stars = await page.evaluate(() => [...document.querySelectorAll('.rating-picker label svg')].map((svg) => (getComputedStyle(svg).fill === 'none' ? 'o' : 'x')).join(''));
  const edge = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-review-modal]')).borderTopWidth));
  await context.close();
  expect(r.forced, 'the browser is not in a forced-colours mode');
  const lost = Object.entries(r).filter(([, ok]) => !ok).map(([what]) => what);
  expect(lost.length === 0, `no longer marked: ${lost.join(', ')}`);
  expect(stars === 'xxxxo', `four stars chosen, drawn as ${stars} (x filled, o outlined)`);
  expect(edge >= 1, 'the dialog has no edge against the page');
});

await check('reduced motion: the purchase ring does not turn, and turning a page of reviews jumps to the list instead of gliding', async () => {
  const h = await open(browser, PAGE, { width: 393, height: 852, reducedMotion: 'reduce' });
  const ring = await h.page.evaluate(() => {
    const a = document.querySelector('.buybox [data-buy]');
    a.classList.add('is-busy');
    const name = getComputedStyle(a, '::before').animationName;
    a.classList.remove('is-busy');
    return name;
  });
  await h.page.evaluate(() => document.querySelector('[data-review-next]').scrollIntoView({ block: 'center' }));
  // One frame is enough for a jump and far too little for a glide.
  const top = await h.page.evaluate(() => new Promise((done) => {
    document.querySelector('[data-review-next]').click();
    requestAnimationFrame(() => requestAnimationFrame(() => done(document.querySelector('.reviews__list').getBoundingClientRect().top)));
  }));
  await close(h);
  expect(ring === 'none', `the ring's animation is "${ring}"`);
  expect(top >= 0 && top < 60, `two frames after the tap the list starts at ${Math.round(top)}px`);
});

group('After review');

await check('the "(113 reviews)" link in the buy box opens the Reviews tab and leaves it selected', async () => {
  for (const width of [393, 1440]) {
    const h = await open(browser, PAGE, { width });
    await h.page.click('[data-tab-link="reviews"]');
    await h.page.waitForTimeout(250);
    const got = await h.page.evaluate(() => [...document.querySelectorAll('[role="tab"][data-tab]')].map((t) => `${t.dataset.tab}:${t.getAttribute('aria-selected')}:${t.getAttribute('tabindex') ?? '0'}`).join(' '));
    await h.context.close();
    expect(/reviews:true:0/.test(got) && (got.match(/:true:/g) || []).length === 1, `${width}px: ${got}`);
  }
});

await check('from 621 to 860px each feature keeps its text beside its screenshot, so the page is not longer than on a phone', async () => {
  const bad = [];
  for (const width of [621, 768, 860]) {
    const h = await open(browser, PAGE, { width });
    const got = await h.page.evaluate(() => [...document.querySelectorAll('.feature')].map((f) => {
      const t = f.querySelector('.feature__text').getBoundingClientRect(); const m = f.querySelector('.feature__media').getBoundingClientRect();
      return t.top < m.bottom && m.top < t.bottom && Math.min(t.width, m.width) > 250;
    }));
    const sw = await h.page.evaluate(() => document.documentElement.scrollWidth);
    await h.context.close();
    if (!got.length || got.some((x) => !x)) bad.push(`${width}px: a feature is stacked or squeezed`);
    if (sw > width) bad.push(`${width}px: page is ${sw}px wide`);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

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
