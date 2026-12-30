#!/usr/bin/env node
// Checks for the Support (docs/support.html).
//
//   node build.mjs && node tests/pages/support.test.mjs
//
// Like the shared suite, these drive the built page in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import { launch, open, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const PAGE = 'support';
const browser = await launch();
const close = (h) => h.context.close();

group('Support');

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

// What one width looks like, measured: how many lines each label takes and
// where the parts of a channel card sit.
const measure = (page) => page.evaluate(() => {
  const lines = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const tops = new Set();
    for (const r of range.getClientRects()) if (r.width > 1 && r.height > 10) tops.add(Math.round(r.top / 4));
    return tops.size;
  };
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
  const all = (sel) => [...document.querySelectorAll(sel)];
  const status = document.querySelector('.support-status');
  const dot = box(document.querySelector('.support-status__dot'));
  const statusText = document.createRange();
  statusText.selectNodeContents(status);
  const first = [...statusText.getClientRects()].filter((r) => r.width > 10)[0];
  return {
    h1: lines(document.querySelector('.support-hero h1')),
    status: lines(status),
    answersTitle: lines(document.querySelector('.answers__title')),
    dotOnFirstLine: dot.y >= first.top - 1 && dot.b <= first.bottom + 1 && dot.r <= first.left + 1 && first.left - dot.r < 12,
    oneLine: all('.channel__title, .channel .btn, .answer__title, .answer__note')
      .filter((el) => lines(el) !== 1).map((el) => el.textContent.trim()),
    cards: all('.channel').map((c) => ({
      card: box(c), art: box(c.querySelector('.channel__art')), body: box(c.querySelector('.channel__body')),
      title: box(c.querySelector('.channel__title')), btn: box(c.querySelector('.btn')),
    })),
    answers: all('.answer').map(box),
  };
});

// Runs fn(width, measurements) at every step of a range in one window per
// kind of device, and returns what fn reported.
async function sweep(from, to, step, fn) {
  const bad = [];
  for (const [a, b] of [[from, Math.min(to, 1024)], [Math.max(from, 1025), to]]) {
    if (a > b) continue;
    const h = await open(browser, PAGE, { width: a });
    for (let width = a; width <= b; width += step) {
      await h.page.setViewportSize({ width, height: 900 });
      const why = fn(width, await measure(h.page));
      if (why) bad.push(`${width}px: ${why}`);
    }
    await close(h);
  }
  return bad;
}

await check('a card title, a button label and the answer links each stay on one line at every 10px from 320px to 1300px', async () => {
  const bad = await sweep(320, 1300, 10, (w, m) => m.oneLine.length ? `wraps: ${m.oneLine.join(' | ')}` : '');
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('the headline is one line from 390px up, the answers title from 350px up, and the status line is one line from 400px up and never more than two, with its dot before the first word', async () => {
  const bad = await sweep(320, 1300, 10, (w, m) => {
    if (m.answersTitle > (w >= 350 ? 1 : 2)) return `the answers title is on ${m.answersTitle} lines`;
    if (w >= 390 && m.h1 !== 1) return `headline on ${m.h1} lines`;
    if (m.h1 > 2) return `headline on ${m.h1} lines`;
    if (w >= 400 && m.status !== 1) return `status on ${m.status} lines`;
    if (m.status > 2) return `status on ${m.status} lines`;
    if (!m.dotOnFirstLine) return 'the status dot has left the first word';
    return '';
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('from 861px the three channels sit side by side, equally tall, with their buttons on one line across', async () => {
  const bad = await sweep(861, 1300, 20, (w, m) => {
    const [a, b, c] = m.cards;
    if (!(a.card.r <= b.card.x && b.card.r <= c.card.x)) return 'cards are not three across';
    if (Math.abs(a.card.h - b.card.h) > 0.6 || Math.abs(b.card.h - c.card.h) > 0.6) return 'cards differ in height';
    if (Math.abs(a.btn.y - b.btn.y) > 0.6 || Math.abs(b.btn.y - c.btn.y) > 0.6) return 'buttons are not level';
    if (m.cards.some((k) => k.art.b > k.body.y + 0.6)) return 'the illustration is not above the copy';
    return '';
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('from 621px to 860px each channel is a row: illustration on the left filling the card\'s height, copy beside it', async () => {
  const bad = await sweep(621, 860, 20, (w, m) => {
    for (const k of m.cards) {
      if (k.card.w < w - 80) return 'a card does not take the row';
      if (k.art.r > k.body.x + 0.6) return 'the illustration is not beside the copy';
      if (Math.abs(k.art.h - (k.card.h - 2)) > 0.6) return 'the illustration does not fill the card\'s height';
      if (k.art.w < 200 || k.art.w > k.body.w) return `the illustration is ${Math.round(k.art.w)}px wide`;
      if (Math.abs(k.title.x - k.btn.x) > 0.6) return 'title and button do not share a left edge';
    }
    return '';
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('on a phone each channel is one compact row: a narrow illustration beside the copy from 381px, stacked and shallow below, with a full-width 44px button', async () => {
  const bad = await sweep(320, 620, 20, (w, m) => {
    for (const k of m.cards) {
      if (Math.abs(k.card.x - 16) > 0.6 || Math.abs(k.card.r - (w - 16)) > 0.6) return 'a card is not 16px from the screen edges';
      if (w > 380) {
        if (k.art.r > k.body.x + 0.6) return 'the illustration is not beside the copy';
        if (k.art.w > 120) return `the illustration is ${Math.round(k.art.w)}px wide`;
        if (k.art.h < k.card.h - 3) return 'the illustration panel is shorter than its card';
        if (k.card.h > 200) return `a card is ${Math.round(k.card.h)}px tall`;
      } else {
        if (k.art.b > k.body.y + 0.6) return 'the illustration is not above the copy';
        if (k.art.h > k.art.w * 0.51) return `the illustration is ${Math.round(k.art.h)}px deep`;
      }
      if (k.btn.h < 44) return `button is ${k.btn.h}px tall`;
      if (Math.abs(k.btn.r - (k.card.r - 17)) > 0.6 || Math.abs(k.btn.x - (k.body.x + 16)) > 1.6) return 'button does not fill the copy column';
    }
    if (m.answers[1].y < m.answers[0].b) return 'the two answer links are not stacked';
    return '';
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('a channel card is light cream and only the panel behind its illustration carries the sampled colour, so a picture that fails to load leaves a coloured panel of the right size', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const got = await h.page.evaluate(() => [...document.querySelectorAll('.channel')].map((c) => {
    const art = c.querySelector('.channel__art');
    return { card: getComputedStyle(c).backgroundColor, art: getComputedStyle(art).backgroundColor, h: art.getBoundingClientRect().height };
  }));
  await close(h);
  expect(got.length === 3, `${got.length} channel cards`);
  expect(got.every((g) => g.card === 'rgb(252, 249, 241)'), `card fills: ${got.map((g) => g.card).join(', ')}`);
  expect(got.map((g) => g.art).join('|') === 'rgb(211, 241, 220)|rgb(241, 239, 211)|rgb(211, 230, 241)', `panel fills: ${got.map((g) => g.art).join(', ')}`);
  expect(got.every((g) => g.h > 200), 'an illustration panel has collapsed');
});

await check('on a touch tablet every channel button has a target at least 44px tall', async () => {
  const h = await open(browser, PAGE, { width: 900, touch: true });
  const got = await h.page.evaluate(() => [...document.querySelectorAll('.channel .btn')].map((b) => {
    const r = b.getBoundingClientRect();
    const hit = (y) => document.elementFromPoint(r.left + r.width / 2, y) === b;
    return hit(r.top - 0.5) && hit(r.bottom + 0.5) && r.height + 2 >= 44;
  }));
  await close(h);
  expect(got.length === 3 && got.every(Boolean), `targets reach 44px: ${got.join(', ')}`);
});

await check('the page has one h1, each channel and the answers block is headed by an h2, and the illustrations are hidden from assistive technology', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const got = await h.page.evaluate(() => ({
    h1: document.querySelectorAll('main h1').length,
    h2: [...document.querySelectorAll('main h2')].map((e) => e.textContent.trim()),
    art: [...document.querySelectorAll('.channel__art')].every((e) => e.getAttribute('aria-hidden') === 'true'),
    unnamed: [...document.querySelectorAll('main section')].filter((s) => !s.getAttribute('aria-label') && !document.getElementById(s.getAttribute('aria-labelledby') || '-')).length,
    links: [...document.querySelectorAll('main a')].filter((a) => !a.getAttribute('href') || !a.textContent.trim()).length,
  }));
  await close(h);
  expect(got.h1 === 1, `${got.h1} h1`);
  expect(got.h2.join('|') === 'Get help via email|Live chat on chat box|Live chat on Messenger|Answers might already be waiting for you', `h2: ${got.h2.join(' | ')}`);
  expect(got.art, 'an illustration is exposed');
  expect(got.unnamed === 0, `${got.unnamed} unnamed sections`);
  expect(got.links === 0, `${got.links} links without an address or a name`);
});

await check('with script off the whole page still reads', async () => {
  const h = await open(browser, PAGE, { width: 393, js: false });
  const got = await h.page.evaluate(() => [...document.querySelectorAll('main h1, main h2, main p, main a')].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width < 1 || r.height < 1 || getComputedStyle(e).visibility === 'hidden';
  }).length);
  await close(h);
  expect(got === 0, `${got} hidden elements`);
});

await browser.close();
process.exit(report());
