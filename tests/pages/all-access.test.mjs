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
  '.aa-hero .eyebrow', '.aa-hero__actions .btn', '.aa-hero__trust > span',
  '.included__value', '.included__name', '.included__price s', '.included__flag',
  '.plan__flag', '.plan__name', '.plan__price', '.plan .btn', '.aa-pricing__alt a',
  '.compare__row--head > span', '.compare__key',
  '.aa-quote__name', '.aa-quote__place', '.cta-solid', '.cta-ghost',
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
      for (const el of document.querySelectorAll('.included__body, .included__item, .plan, .compare__row > *, .plan__feats li, .cta-band--split > div')) {
        if (el.scrollWidth > el.clientWidth + 1) out.push(`.${el.className.split(' ')[0]} "${el.innerText.trim().slice(0, 20)}" is wider than its box`);
      }
      // A plugin's words never run under its price.
      for (const item of document.querySelectorAll('.included__item')) {
        const body = item.querySelector('.included__body').getBoundingClientRect();
        const end = item.lastElementChild.getBoundingClientRect();
        if (body.right > end.left + 0.5) out.push(`"${item.innerText.trim().slice(0, 16)}" runs under its price`);
        if (body.width < 110) out.push(`"${item.innerText.trim().slice(0, 16)}" has ${Math.round(body.width)}px for its words`);
      }
      // The Best value flag stays inside its card's width, and clear of the card above.
      const flag = document.querySelector('.plan__flag').getBoundingClientRect();
      const best = document.querySelector('.plan--best').getBoundingClientRect();
      const first = document.querySelector('.plan').getBoundingClientRect();
      if (flag.right > best.right - 8) out.push('the Best value flag leaves its card');
      if (first.bottom > flag.top && first.right > flag.left && first.left < flag.right && first.top < flag.top - 20) out.push('the Best value flag sits on the Annual card');
      return out;
    });
    for (const line of found) bad.push(`${width}px: ${line}`);
  });
  expect(bad.length === 0, `${bad.length} found: ${bad.slice(0, 6).join(' ; ')}`);
});

group('The bundle');

await check('the bundle is a list of eleven: two columns from 701px, one below, and the future-plugin row never sits alone beside a hole under 861px', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    const m = await page.evaluate(() => {
      const grid = document.querySelector('.included__grid');
      const items = [...grid.children];
      const lefts = new Set(items.map((i) => Math.round(i.getBoundingClientRect().left)));
      const last = items[items.length - 1].getBoundingClientRect();
      const g = grid.getBoundingClientRect();
      return { tag: grid.tagName, count: items.length, cols: lefts.size, lastFull: Math.abs(last.width - g.width) < 1 };
    });
    if (m.tag !== 'UL' || m.count !== 11) bad.push(`${width}px: ${m.count} items in a ${m.tag}`);
    const want = width > 700 ? 2 : 1;
    if (m.cols !== want) bad.push(`${width}px: ${m.cols} columns, expected ${want}`);
    if (width <= 860 && !m.lastFull) bad.push(`${width}px: the future-plugin row does not span the list`);
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('on a phone the value of the bundle sits under the heading, not beside it', async () => {
  const h = await open(browser, PAGE, { width: 393 });
  const m = await h.page.evaluate(() => {
    const t = document.querySelector('.included__head h2').getBoundingClientRect();
    const v = document.querySelector('.included__value').getBoundingClientRect();
    return { under: v.top >= t.bottom - 1, sameLeft: Math.abs(v.left - t.left) < 1, titleLines: Math.round(t.height / parseFloat(getComputedStyle(document.querySelector('.included__head h2')).lineHeight)) };
  });
  await close(h);
  expect(m.under && m.sameLeft, `value under heading: ${m.under}, aligned: ${m.sameLeft}`);
  expect(m.titleLines === 1, `the heading takes ${m.titleLines} lines at 393px`);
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
  expect(m.every((x) => x.pad === '16px'), `a plan pads ${m[0].pad} a side on a phone`);
});

group('The comparison');

await check('the comparison is announced as a table: six rows, each a row header and two cells, under two named columns', async () => {
  const h = await open(browser, PAGE, { width: 393 });
  const m = await h.page.evaluate(() => {
    const table = document.querySelector('.compare__table');
    const rows = [...table.querySelectorAll('[role="row"]')];
    return {
      role: table.getAttribute('role'),
      name: (document.getElementById(table.getAttribute('aria-labelledby')) || {}).textContent,
      heads: [...rows[0].querySelectorAll('[role="columnheader"]')].map((c) => c.textContent.trim()),
      body: rows.slice(1).map((r) => [...r.children].map((c) => c.getAttribute('role')).join(' ')),
    };
  });
  await close(h);
  expect(m.role === 'table' && /All Access vs/.test(m.name || ''), `role ${m.role}, named "${m.name}"`);
  expect(m.heads.length === 3 && m.heads.every(Boolean), `column headers: ${JSON.stringify(m.heads)}`);
  expect(m.body.length === 6 && m.body.every((r) => r === 'rowheader cell cell'), `rows: ${JSON.stringify(m.body)}`);
});

await check('the comparison has three columns from 621px; on a phone each question sits above its two answers, each answer under its own column heading', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    const m = await page.evaluate(() => {
      const heads = [...document.querySelectorAll('.compare__row--head > span')].map((s) => s.getBoundingClientRect());
      const rows = [...document.querySelectorAll('.compare__row:not(.compare__row--head)')].map((row) => [...row.children].map((c) => c.getBoundingClientRect()));
      const table = document.querySelector('.compare__table');
      return {
        threeAcross: rows.every(([k, s, a]) => k.right <= s.left + 1 && s.right <= a.left + 1 && Math.abs((s.top + s.bottom) - (a.top + a.bottom)) < 40),
        stacked: rows.every(([k, s, a]) => k.bottom <= s.top + 1 && k.bottom <= a.top + 1 && Math.abs(s.left - heads[1].left) < 1 && Math.abs(a.left - heads[2].left) < 1 && s.right <= a.left + 1),
        cornerShown: heads[0].width > 0,
        fits: table.scrollWidth <= table.clientWidth,
      };
    });
    if (!m.fits) bad.push(`${width}px: the table is wider than its card`);
    if (width > 620 && !m.threeAcross) bad.push(`${width}px: not three across`);
    if (width <= 620 && (!m.stacked || m.cornerShown)) bad.push(`${width}px: not question over two answers`);
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

group('The closing band and the hero');

await check('the closing band is a headline beside two buttons from 1025px, a centred headline over them below, and full-width buttons on a phone', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    const m = await page.evaluate(() => {
      const band = document.querySelector('.cta-band--split');
      const copy = band.firstElementChild.getBoundingClientRect();
      const actions = band.querySelector('.cta-band__actions');
      const ar = actions.getBoundingClientRect();
      const [a, b] = [...actions.children].map((c) => c.getBoundingClientRect());
      const inner = band.clientWidth - parseFloat(getComputedStyle(band).paddingLeft) - parseFloat(getComputedStyle(band).paddingRight);
      return {
        beside: ar.left >= copy.right && ar.top < copy.bottom,
        over: ar.top >= copy.bottom,
        centred: Math.abs((ar.left + ar.right) / 2 - band.clientWidth / 2) < 1 && getComputedStyle(band).textAlign === 'center',
        row: Math.abs(a.top - b.top) < 1,
        full: Math.abs(a.width - inner) < 1 && Math.abs(b.width - inner) < 1 && b.top >= a.bottom,
        gap: Math.round(ar.top - band.querySelector('p').getBoundingClientRect().bottom),
      };
    });
    if (width > 1024 && !(m.beside && m.row)) bad.push(`${width}px: not side by side`);
    if (width <= 1024 && !(m.over && m.centred)) bad.push(`${width}px: not centred over the buttons`);
    if (width <= 1024 && width > 620 && !m.row) bad.push(`${width}px: the buttons are not in a row`);
    if (width <= 620 && !m.full) bad.push(`${width}px: the buttons are not a full-width stack`);
    if (width <= 1024 && m.gap > 30) bad.push(`${width}px: ${m.gap}px between the words and the buttons`);
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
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
    const pads = [...document.querySelectorAll('main > section')].map((s) => { const cs = getComputedStyle(s); return { cls: s.className.split(' ')[0], side: cs.paddingLeft, block: Math.max(parseFloat(cs.paddingTop), parseFloat(cs.paddingBottom)) }; });
    const btns = [...document.querySelectorAll('.aa-hero__actions .btn')].map((b) => b.getBoundingClientRect());
    return { pads, stack: btns[1].top >= btns[0].bottom && btns.every((b) => Math.abs(b.width - 361) < 1 && b.height >= 44), guarantees: [...document.querySelectorAll('.aa-hero__trust > span')].filter((s) => s.getBoundingClientRect().width > 0).length };
  });
  await close(h);
  const wide = m.pads.filter((p) => p.side !== '16px');
  const tall = m.pads.filter((p) => p.block > 48);
  expect(wide.length === 0, `gutters: ${wide.map((p) => `${p.cls} ${p.side}`).join(', ')}`);
  expect(tall.length === 0, `paddings: ${tall.map((p) => `${p.cls} ${p.block}px`).join(', ')}`);
  expect(m.stack, 'the hero buttons are not a full-width stack');
  expect(m.guarantees === 1, `${m.guarantees} guarantees shown under the buttons`);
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

await check('the portrait keeps its 44px circle when the picture does not load, and the stars say what they are', async () => {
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
  expect(m.tag === 'IMG' && m.w === 44 && m.h === 44, `${m.tag} ${m.w}x${m.h}`);
  expect(m.lazy === 'lazy' && m.alt === '', `loading ${m.lazy}, alt "${m.alt}"`);
  expect(m.stars === 'img: 5 out of 5 stars', m.stars);
});

await check('in forced colours the plans, the bundle rows and the comparison keep their edges', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, forcedColors: 'active' });
  await context.route(/^https?:\/\//, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(SITE, `${PAGE}.html`)).href, { waitUntil: 'load' });
  const bare = await page.evaluate(() => ['.plan', '.plan--best', '.included__item', '.compare__table', '.plan__flag', '.plan .btn--primary', '.plan .btn--secondary'].filter((sel) => {
    const cs = getComputedStyle(document.querySelector(sel));
    return !(parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') && !(cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0);
  }));
  await context.close();
  expect(bare.length === 0, `no edge on: ${bare.join(', ')}`);
});

group('After review');

await check('from 621 to 1023px every comparison answer stays on one line', async () => {
  const bad = [];
  const h = await open(browser, PAGE, { width: 621 });
  for (const width of [621, 660, 700, 768, 860, 1023]) {
    await h.page.setViewportSize({ width, height: 900 });
    const two = await h.page.evaluate(() => [...document.querySelectorAll('.compare__row:not(.compare__row--head) > *')].filter((e) => e.getBoundingClientRect().height > 60).map((e) => e.textContent.trim()));
    if (two.length) bad.push(`${width}px: ${two[0]}`);
  }
  await h.context.close();
  expect(bad.length === 0, bad.join(' ; '));
});

await browser.close();
process.exit(report());
