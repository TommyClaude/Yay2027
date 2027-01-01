#!/usr/bin/env node
// Checks for the All Access (docs/all-access.html).
//
//   node build.mjs && node tests/pages/all-access.test.mjs
//
// Like the shared suite, these drive the built page in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, open, overflowOffenders, SITE, group, check, expect, report } from '../lib.mjs';

const PAGE = 'all-access';
const browser = await launch();
const close = (h) => h.context.close();

// Every 10px from the narrowest phone to past the drawn width, in two
// windows: one that is touched (up to the drawer step) and one with a mouse.
const SWEEPS = [[320, 1020], [1030, 1300]];
const sweep = async (visit) => {
  for (const [from, to] of SWEEPS) {
    const h = await open(browser, PAGE, { width: from });
    for (let width = from; width <= to; width += 10) {
      await h.page.setViewportSize({ width, height: 900 });
      await visit(h.page, width);
    }
    await close(h);
  }
};

// Text that takes more than one line, spills out of its box or leaves the
// screen sideways.
// Words written for screen readers only are not part of what is seen.
function loose(oneLine) {
  const out = [];
  const name = (el) => `.${String(el.className).split(' ')[0]} "${(el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 26)}"`;
  const edge = document.documentElement.clientWidth;
  for (const sel of oneLine) {
    for (const el of document.querySelectorAll(sel)) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const rects = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim() || n.parentElement.closest('.visually-hidden')) continue;
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.width > 0.5 && r.height > 0.5) rects.push(r);
      }
      rects.sort((x, y) => x.top - y.top);
      let count = 0, bottom = -1e9;
      for (const r of rects) { if (r.top > bottom - 3) count++; bottom = Math.max(bottom, r.bottom); }
      if (count > 1) out.push(`${name(el)} takes ${count} lines`);
      if (box.left < -0.5 || box.right > edge + 0.5) out.push(`${name(el)} leaves the screen`);
      // A label that may not wrap spills out of its button instead.
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) out.push(`${name(el)} is wider than its box`);
    }
  }
  return out;
}

// What the design drew on one line and this build keeps on one line at
// every width: button labels, prices, flags, names, the guarantees.
const ONE_LINE = [
  '.aa-hero__actions .btn', '.aa-hero__save', '.license__name', '.license__price',
  '.bundle__item h3', '.bundle__price', '.bundle__sum dd',
  '.plan__flag', '.plan__name', '.plan__price', '.plan .btn', '.aa-pricing__alt a', '.closing .btn',
];

// A font about 6% wider than the one these checks render in, which is what
// an iPhone's own font can amount to on a tight line.
const widen = (page) => page.addStyleTag({ content: 'body, button, input { letter-spacing: .03em !important; word-spacing: .06em !important; }' });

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

await check('button labels, prices, flags and plugin names stay on one line at every 10px from 320px to 1300px', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    for (const line of await page.evaluate(loose, ONE_LINE)) bad.push(`${width}px: ${line}`);
  });
  expect(bad.length === 0, `${bad.length} found: ${bad.slice(0, 6).join(' ; ')}`);
});

await check('the same lines stay whole in a wider font on phones (320px to 430px)', async () => {
  const bad = [];
  const h = await open(browser, PAGE, { width: 320 });
  await widen(h.page);
  for (const width of [320, 340, 360, 375, 390, 393, 412, 430]) {
    await h.page.setViewportSize({ width, height: 800 });
    for (const line of await h.page.evaluate(loose, ONE_LINE)) bad.push(`${width}px: ${line}`);
    const who = await overflowOffenders(h.page);
    if (who.length) bad.push(`${width}px scrolls sideways: ${who[0]}`);
  }
  await close(h);
  expect(bad.length === 0, `${bad.length} found: ${bad.slice(0, 6).join(' ; ')}`);
});

await check('no text is cut off by its box and no two blocks of a section overlap, at every 10px', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    const found = await page.evaluate(() => {
      const out = [];
      // Text wider than the box that holds it.
      for (const el of document.querySelectorAll('.bundle__item, .bundle__sum dl > div, .plan, .plan__feats li, .closing .panel__text')) {
        if (el.scrollWidth > el.clientWidth + 1) out.push(`.${el.className.split(' ')[0]} "${el.innerText.trim().slice(0, 20)}" is wider than its box`);
      }
      // The Best value flag stays inside its card's width, and clear of the card above.
      const flag = document.querySelector('.plan__flag').getBoundingClientRect();
      const best = document.querySelector('.plan--best').getBoundingClientRect();
      const name = document.querySelector('.plan--best .plan__name').getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(document.querySelector('.plan--best .plan__name'));
      if (flag.right > best.right - 8 || flag.left < best.left) out.push('the Best value flag leaves its card');
      if (range.getBoundingClientRect().right > flag.left - 4 && name.top < flag.bottom && name.bottom > flag.top) out.push('the Best value flag sits on the name');
      return out;
    });
    for (const line of found) bad.push(`${width}px: ${line}`);
  });
  expect(bad.length === 0, `${bad.length} found: ${bad.slice(0, 6).join(' ; ')}`);
});

await check('only the last band has the blue ground with the yellow disc, at every kind of width', async () => {
  const bad = [];
  for (const width of [390, 768, 1000, 1280, 1600]) {
    const h = await open(browser, PAGE, { width });
    const found = await h.page.evaluate(() => [...document.querySelectorAll('main > section:not(.aa-hero)')].filter((s) => getComputedStyle(s).backgroundImage !== 'none').map((s) => s.className.split(' ')[0]));
    await close(h);
    if (found.join() !== 'closing') bad.push(`${width}px: ${found.join(', ') || 'none'}`);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

group('The bundle');

await check('fourteen plugins, four, three or two across, the sum in the places left, and their prices add up to the $1,156 shown', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    const m = await page.evaluate(() => {
      const items = [...document.querySelectorAll('.bundle__item')];
      return {
        count: items.length,
        hole: (() => { const g = document.querySelector('.bundle__grid').getBoundingClientRect(), s = document.querySelector('.bundle__sum').getBoundingClientRect(), l = items[items.length - 1].getBoundingClientRect(); return Math.abs(s.right - g.right) > 1 || (innerWidth > 700 ? Math.abs(s.top - l.top) > 1 : Math.abs(s.left - g.left) > 1); })(),
        cols: new Set(items.map((i) => Math.round(i.getBoundingClientRect().left))).size,
        sum: items.reduce((n, i) => n + Number(i.querySelector('.bundle__price').textContent.match(/\d+/)[0]), 0),
        shown: [document.querySelector('.bundle__sum .strike').textContent, document.querySelector('.aa-hero__save .strike').textContent].map((t) => Number(t.replace(/,/g, '').match(/\d+/)[0])),
        saved: Number(document.querySelector('.bundle__save dd').textContent.match(/\d+/)[0]),
        percent: Number(document.querySelector('.aa-hero__save strong').textContent.match(/\d+/)[0]),
      };
    });
    if (m.count !== 14 || m.shown.some((n) => n !== m.sum)) bad.push(`${width}px: ${m.count} plugins, $${m.sum} against ${m.shown}`);
    if (m.saved !== m.sum - 299 || m.percent !== Math.round((1 - 299 / m.sum) * 100)) bad.push(`${width}px: saves $${m.saved} and ${m.percent}% of $${m.sum}`);
    if (m.hole) bad.push(`${width}px: the sum does not end the grid`);
    const want = width > 1024 ? 4 : width > 700 ? 3 : 2;
    if (m.cols !== want) bad.push(`${width}px: ${m.cols} across, expected ${want}`);
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

group('The two plans');

await check('the plans are side by side from 701px with their names, prices, lists and buttons level, and stacked below', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    const m = await page.evaluate(() => {
      const [a, b] = [...document.querySelectorAll('.plan')];
      const top = (el, sel) => Math.round(el.querySelector(sel).getBoundingClientRect().top);
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return {
        side: Math.abs(ra.top - rb.top) < 1 && rb.left >= ra.right,
        stacked: rb.top >= ra.bottom && Math.abs(ra.left - rb.left) < 1,
        level: ['.plan__name', '.plan__amount', '.plan__feats', '.btn'].filter((sel) => Math.abs(top(a, sel) - top(b, sel)) > 1),
        sameHeight: Math.abs(ra.height - rb.height) < 1,
        width: Math.round(ra.width),
      };
    });
    if (width > 700) {
      if (!m.side) bad.push(`${width}px: not side by side`);
      else if (m.level.length || !m.sameHeight) bad.push(`${width}px: not level: ${m.level.join(', ') || 'heights'}`);
    } else {
      if (!m.stacked) bad.push(`${width}px: not stacked`);
      if (m.width > 480) bad.push(`${width}px: a plan is ${m.width}px wide`);
    }
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('each plan button leads to the checkout and fills its card', async () => {
  const h = await open(browser, PAGE, { width: 393 });
  const m = await h.page.evaluate(() => [...document.querySelectorAll('.plan')].map((plan) => {
    const btn = plan.querySelector('.btn');
    const cs = getComputedStyle(plan);
    return { href: btn.getAttribute('href'), fills: Math.abs(btn.getBoundingClientRect().width - (plan.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))) < 1, pad: cs.paddingLeft, h: btn.getBoundingClientRect().height };
  }));
  await close(h);
  expect(m.length === 2 && m.every((x) => /^checkout\.html/.test(x.href)), `links: ${m.map((x) => x.href).join(', ')}`);
  expect(m.every((x) => x.fills && x.h >= 44), 'a plan button does not fill its card or is under 44px tall');
  expect(m.every((x) => x.pad === '20px'), `a plan pads ${m[0].pad} a side on a phone`);
});

group('The hero');

for (const width of [2560, 1920, 1440, 1024, 768, 621, 620, 390, 320]) {
  await check(`${width}px: the icons fill the belt from start to end, the two halves in step`, async () => {
    const h = await open(browser, PAGE, { width });
    const r = await h.page.evaluate(() => {
      const out = [];
      const belt = document.querySelector('.pass__belt').getBoundingClientRect();
      const down = innerWidth <= 620;
      for (const when of [0, .5, .999]) {
        const at = [];
        for (const a of document.getAnimations()) if (a.animationName === 'pass-run') { a.pause(); a.currentTime = when * a.effect.getTiming().duration; }
        for (const row of document.querySelectorAll('.pass__row')) {
          const b = row.getBoundingClientRect(), last = row.lastElementChild.getBoundingClientRect(), first = row.firstElementChild.getBoundingClientRect();
          at.push(Math.round(down ? b.top : b.left));
          if (down ? first.top > belt.top + 1 || last.bottom < belt.bottom - 40 : first.left > belt.left + 1 || last.right < belt.right - 1) out.push(`a gap at ${when}`);
        }
        if (at[0] !== at[2] || at[1] !== at[3]) out.push(`the halves are apart at ${when}: ${at}`);
      }
      return out;
    });
    await close(h);
    expect(r.length === 0, r.join(' ; '));
  });
}

await check('the icon under the pointer is named and the rows stop; with reduced motion they stand still', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const icon = await h.page.evaluate(() => {
    const card = document.querySelector('.pass__card').getBoundingClientRect();
    for (const el of document.querySelectorAll('.pass__half:not(.pass__half--pale) .pass__tile')) {
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (r.left > card.right + 60 && r.right < innerWidth - 200 && document.elementFromPoint(x, y) === el) return { x, y };
    }
    return null;
  });
  await h.page.mouse.move(icon.x, icon.y);
  await h.page.waitForTimeout(150);
  const place = () => document.querySelector('.pass__row').getBoundingClientRect().left;
  const a = await h.page.evaluate(place); await h.page.waitForTimeout(250); const b = await h.page.evaluate(place);
  const tip = await h.page.evaluate(({ x, y }) => ({ text: document.querySelector('.pass__tip').textContent, shown: !document.querySelector('.pass__tip').hidden, own: document.elementFromPoint(x, y).dataset.name }), icon);
  await close(h);
  expect(tip.shown && tip.text === tip.own, `named "${tip.text}", expected "${tip.own}"`);
  expect(a === b, 'the rows keep moving under the pointer');
  const still = await open(browser, PAGE, { width: 1440, reducedMotion: 'reduce' });
  const n = await still.page.evaluate(() => document.getAnimations().filter((x) => x.animationName === 'pass-run').length);
  await close(still);
  expect(n === 0, `${n} rows move with reduced motion`);
});

await check('the hero buttons lead to the plans and the bundle, and their targets are not hidden under the header', async () => {
  for (const width of [393, 1440]) {
    const h = await open(browser, PAGE, { width });
    for (const id of ['pricing', 'included']) {
      await h.page.evaluate(() => window.scrollTo(0, 0));
      await h.page.locator(`.aa-hero__actions a[href="#${id}"]`).click();
      await h.page.waitForTimeout(250);
      const m = await h.page.evaluate((id) => {
        const title = document.querySelector(`#${id} h2`).getBoundingClientRect();
        const hit = document.elementFromPoint(title.left + 10, title.top + title.height / 2);
        return { top: Math.round(title.top), seen: !!hit && !!hit.closest(`#${id}`), vh: innerHeight };
      }, id);
      expect(m.seen && m.top >= 0 && m.top < m.vh, `${width}px: after "#${id}" its heading is at ${m.top}px and ${m.seen ? 'visible' : 'covered'}`);
    }
    await close(h);
  }
});

await check('on a phone the page is compact: 16px gutters, hero buttons a full-width stack, sections padded 48px or less', async () => {
  const h = await open(browser, PAGE, { width: 393 });
  const m = await h.page.evaluate(() => {
    const pads = [...document.querySelectorAll('main > section:not(.aa-hero)')].map((s) => { const cs = getComputedStyle(s); return { cls: s.className.split(' ')[0], side: cs.paddingLeft, block: Math.max(parseFloat(cs.paddingTop), parseFloat(cs.paddingBottom)) }; });
    const btns = [...document.querySelectorAll('.aa-hero__actions .btn')].map((b) => b.getBoundingClientRect());
    return { pads, stack: btns[1].top >= btns[0].bottom && btns.every((b) => Math.abs(b.width - 361) < 1 && b.height >= 44)};
  });
  await close(h);
  const wide = m.pads.filter((p) => p.side !== '16px');
  const tall = m.pads.filter((p) => p.block > 48);
  expect(wide.length === 0, `gutters: ${wide.map((p) => `${p.cls} ${p.side}`).join(', ')}`);
  expect(tall.length === 0, `paddings: ${tall.map((p) => `${p.cls} ${p.block}px`).join(', ')}`);
  expect(m.stack, 'the hero buttons are not a full-width stack');
});

group('Behaviour');

await check('the FAQ opens one answer at a time, says so with aria-expanded, and works from the keyboard', async () => {
  const h = await open(browser, PAGE, { width: 1280 });
  const state = () => h.page.evaluate(() => [...document.querySelectorAll('.faq__item')].map((item) => `${item.querySelector('.faq__q').getAttribute('aria-expanded')}/${item.querySelector('.faq__a').getBoundingClientRect().height > 0}`).join(' '));
  expect(await state() === 'true/true false/false false/false false/false false/false', `at rest: ${await state()}`);
  await h.page.locator('.faq__q').nth(2).focus();
  await h.page.keyboard.press('Enter');
  expect(await state() === 'false/false false/false true/true false/false false/false', `after Enter on the third: ${await state()}`);
  await h.page.keyboard.press('Space');
  expect(await state() === 'false/false false/false false/false false/false false/false', `after Space on it again: ${await state()}`);
  expect(h.errors.length === 0, h.errors.join(' ; '));
  await close(h);
});

await check('with script off every answer can be read', async () => {
  const h = await open(browser, PAGE, { width: 393, js: false });
  const hidden = await h.page.evaluate(() => [...document.querySelectorAll('.faq__a')].filter((a) => a.getBoundingClientRect().height === 0).length);
  await close(h);
  expect(hidden === 0, `${hidden} answers hidden`);
});

await check('on touch the "Browse plugins" link answers in a 44px band, on a phone and on a tablet', async () => {
  for (const width of [393, 768]) {
    const h = await open(browser, PAGE, { width });
    const band = await h.page.evaluate(() => {
      const el = document.querySelector('.aa-pricing__alt a');
      el.scrollIntoView({ block: 'center' });
      const r = el.getClientRects()[0];
      const x = r.left + 20, mid = (r.top + r.bottom) / 2;
      const answers = (y) => { const hit = document.elementFromPoint(x, y); return !!hit && (hit === el || el.contains(hit)); };
      let up = 0, down = 0;
      while (up < 60 && answers(mid - up - 1)) up++;
      while (down < 60 && answers(mid + down + 1)) down++;
      return up + down + 1;
    });
    await close(h);
    expect(band >= 44, `${width}px: it answers in a ${band}px band`);
  }
});

await check('the portrait keeps its 64px circle when the picture does not load, and the stars say what they are', async () => {
  const context = await browser.newContext({ viewport: { width: 393, height: 800 } });
  await context.route(/people\//, (route) => route.abort());
  await context.route(/^https?:\/\//, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(SITE, `${PAGE}.html`)).href, { waitUntil: 'load' });
  const m = await page.evaluate(() => {
    const img = document.querySelector('.aa-quote__avatar');
    img.scrollIntoView();
    const r = img.getBoundingClientRect();
    const stars = document.querySelector('.aa-quote .stars');
    return { w: r.width, h: r.height, tag: img.tagName, lazy: img.loading, alt: img.getAttribute('alt'), stars: `${stars.getAttribute('role')}: ${stars.getAttribute('aria-label')}` };
  });
  await context.close();
  expect(m.tag === 'IMG' && m.w === 64 && m.h === 64, `${m.tag} ${m.w}x${m.h}`);
  expect(m.lazy === 'lazy' && m.alt === '', `loading ${m.lazy}, alt "${m.alt}"`);
  expect(m.stars === 'img: 5 out of 5 stars', m.stars);
});

await check('in forced colours the plans and the bundle keep their edges', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, forcedColors: 'active' });
  await context.route(/^https?:\/\//, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(SITE, `${PAGE}.html`)).href, { waitUntil: 'load' });
  const bare = await page.evaluate(() => ['.plan', '.plan--best', '.bundle__item', '.plan__flag', '.plan .btn--primary', '.plan .btn--secondary'].filter((sel) => {
    const cs = getComputedStyle(document.querySelector(sel));
    return !(parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') && !(cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0);
  }));
  await context.close();
  expect(bare.length === 0, `no edge on: ${bare.join(', ')}`);
});

await browser.close();
process.exit(report());
