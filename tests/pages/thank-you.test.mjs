#!/usr/bin/env node
// Checks for the Thank you (docs/thank-you.html).
//
//   node build.mjs && node tests/pages/thank-you.test.mjs
//
// Like the shared suite, these drive the built page in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import { launch, open, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const PAGE = 'thank-you';
const KEY = 'YAYP-8D4E-2K7M-Q1RX-5B9C';
const browser = await launch();
const close = (h) => h.context.close();

// Replace the clipboard with one the check can read (or one that refuses).
const fakeClipboard = (page, works) => page.evaluate((ok) => {
  window.__copied = null;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (text) => (ok ? (window.__copied = text, Promise.resolve()) : Promise.reject(new Error('refused'))) },
  });
}, works);

const copyState = (page) => page.evaluate(() => ({
  label: document.querySelector('[data-copy-licence]').textContent.trim(),
  status: document.querySelector('[data-copy-status]').textContent.trim(),
  live: document.querySelector('[data-copy-status]').getAttribute('role'),
  copied: window.__copied,
  selected: String(window.getSelection()),
}));

group('Thank you');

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

await check('Copy puts the licence key on the clipboard, says so on the button and to a screen reader, then goes back to Copy', async () => {
  const h = await open(browser, PAGE);
  await fakeClipboard(h.page, true);
  await h.page.click('[data-copy-licence]');
  await h.page.waitForTimeout(100);
  const after = await copyState(h.page);
  expect(after.copied === KEY, `the clipboard holds "${after.copied}"`);
  expect(after.label === 'Copied ✓', `the button says "${after.label}"`);
  expect(after.live === 'status' && /copied/i.test(after.status), `the status line says "${after.status}" (role ${after.live})`);
  const tickHidden = await h.page.evaluate(() => [...document.querySelectorAll('[data-copy-licence] [aria-hidden="true"]')].some((el) => el.textContent.includes('✓')));
  expect(tickHidden, 'the tick is read out as part of the label');
  await h.page.waitForTimeout(2200);
  const later = await copyState(h.page);
  expect(later.label === 'Copy' && later.status === '', `two seconds later the button says "${later.label}" and the status "${later.status}"`);
  await close(h);
});

await check('Copy works from the keyboard', async () => {
  const h = await open(browser, PAGE);
  await fakeClipboard(h.page, true);
  await h.page.focus('[data-copy-licence]');
  await h.page.keyboard.press('Enter');
  await h.page.waitForTimeout(100);
  const s = await copyState(h.page);
  expect(s.copied === KEY, `the clipboard holds "${s.copied}"`);
  await close(h);
});

await check('when the clipboard is refused, Copy selects the key and never claims it was copied', async () => {
  const h = await open(browser, PAGE);
  await fakeClipboard(h.page, false);
  // The old command has to fail as well, as it does where copying is blocked.
  await h.page.evaluate(() => { document.execCommand = () => false; });
  await h.page.click('[data-copy-licence]');
  await h.page.waitForTimeout(100);
  const s = await copyState(h.page);
  expect(!/copied/i.test(s.label), `the button says "${s.label}"`);
  expect(s.selected === KEY, `the selection is "${s.selected}"`);
  expect(/selected/i.test(s.status), `the status line says "${s.status}"`);
  await close(h);
});

await check('without script the key is there to select and no dead Copy button is shown', async () => {
  const h = await open(browser, PAGE, { width: 393, js: false });
  const r = await h.page.evaluate(() => {
    const key = document.querySelector('[data-licence-key]');
    const copy = document.querySelector('[data-copy-licence]');
    return {
      key: key.textContent.trim(), keyShown: key.getBoundingClientRect().width > 0,
      select: getComputedStyle(key).userSelect || getComputedStyle(key).webkitUserSelect,
      copyShown: copy.getBoundingClientRect().width > 0,
      download: document.querySelector('.order__actions .btn').getBoundingClientRect().width > 0,
    };
  });
  expect(r.keyShown && r.key === 'YAYP-8D4E-2K7M-Q1RX-5B9C', 'the key is not shown');
  expect(r.select === 'all', `one tap does not select the whole key (user-select: ${r.select})`);
  expect(!r.copyShown, 'the Copy button is shown although nothing can run it');
  expect(r.download, 'the download button is not shown');
  await close(h);
});

await check('one h1, a heading on each card, and the three steps are an ordered list', async () => {
  const h = await open(browser, PAGE);
  const r = await h.page.evaluate(() => ({
    h1: document.querySelectorAll('h1').length,
    h2: [...document.querySelectorAll('main h2')].map((el) => el.textContent.trim()),
    steps: [...document.querySelectorAll('main ol > li h3')].map((el) => el.textContent.trim()),
    unnamed: [...document.querySelectorAll('main section')].filter((s) => !document.getElementById(s.getAttribute('aria-labelledby') || '-')).length,
  }));
  expect(r.h1 === 1, `${r.h1} h1 elements`);
  expect(r.h2.length === 3, `card headings: ${r.h2.join(' | ')}`);
  expect(r.steps.length === 3, `steps in the list: ${r.steps.join(' | ')}`);
  expect(r.unnamed === 0, `${r.unnamed} sections without a name`);
  await close(h);
});

// The key, the button labels, the step titles and the totals are single
// lines by design; at no width may one of them break in two.
await check('the key, every button label, every step title and every amount stay on one line from 320px to 1300px', async () => {
  const bad = [];
  for (const [from, to] of [[320, 1020], [1030, 1300]]) {
    const h = await open(browser, PAGE, { width: from });
    for (let width = from; width <= to; width += 10) {
      await h.page.setViewportSize({ width, height: 900 });
      const wrapped = await h.page.evaluate(() => {
        const lines = (el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          // Lines are tops more than 8px apart: a code chip sits 2px off its words.
          const tops = [...range.getClientRects()].filter((r) => r.width > 1).map((r) => r.top).sort((x, y) => x - y);
          return tops.filter((top, i) => i === 0 || top - tops[i - 1] > 8).length;
        };
        const sel = '.licence__key, main .btn, .steps__name, .steps__title, .order__name, .order__totals dd, .order__totals dt, .order__when, .order__docs, .licence__label';
        return [...document.querySelectorAll(sel)].filter((el) => el.getClientRects().length && lines(el) > 1)
          .map((el) => (el.className || el.tagName) + ' "' + el.textContent.trim().slice(0, 24) + '"');
      });
      if (wrapped.length) bad.push(`${width}px: ${wrapped[0]}`);
    }
    await close(h);
  }
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('the key is never clipped by its box, at every 10px from 320px to 1300px', async () => {
  const bad = [];
  const h = await open(browser, PAGE, { width: 320 });
  for (let width = 320; width <= 1300; width += 10) {
    await h.page.setViewportSize({ width, height: 900 });
    const over = await h.page.evaluate(() => {
      const key = document.querySelector('[data-licence-key]');
      const range = document.createRange();
      range.selectNodeContents(key);
      const text = range.getBoundingClientRect(), box = key.getBoundingClientRect();
      return Math.max(box.left - text.left, text.right - box.right);
    });
    if (over > -4) bad.push(`${width}px: the key comes within ${(-over).toFixed(1)}px of its box edge`);
  }
  await close(h);
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('on a phone the download button and Copy span the card and every control is a 44px target that overlaps no other', async () => {
  const bad = [];
  const h = await open(browser, PAGE, { width: 320 });
  for (let width = 320; width <= 620; width += 20) {
    await h.page.setViewportSize({ width, height: 900 });
    const r = await h.page.evaluate(() => {
      // The area a finger can hit: the element's box and its ::after.
      const target = (el) => {
        const b = el.getBoundingClientRect();
        const a = getComputedStyle(el, '::after');
        if (a.content === 'none' || a.position !== 'absolute') return { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
        const px = (v) => parseFloat(v) || 0;
        const top = b.top + px(a.top), bottom = b.bottom - px(a.bottom);
        // A target with a minimum height is centred on its control.
        const grow = Math.max(0, px(a.minHeight) - (bottom - top)) / 2;
        return { top: top - grow, bottom: bottom + grow, left: b.left + px(a.left), right: b.right - px(a.right) };
      };
      const item = document.querySelector('.order__item'), cs = getComputedStyle(item);
      const inner = item.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const controls = [...document.querySelectorAll('main a, main button, .site-header a')].filter((el) => el.getClientRects().length).map((el) => ({ name: el.textContent.trim() || el.className, ...target(el) }));
      const out = [];
      for (const c of controls) if (c.bottom - c.top < 43.5) out.push(`"${c.name}" is ${(c.bottom - c.top).toFixed(1)}px tall`);
      for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
        const a = controls[i], b = controls[j];
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.push(`"${a.name}" and "${b.name}" overlap`);
      }
      // Copy stands inside the key's own box, which is padded 16px more.
      for (const [sel, inset] of [['.order__actions .btn', 0], ['[data-copy-licence]', 32], ['.confirm-help .btn', 0]]) {
        const w = document.querySelector(sel).getBoundingClientRect().width;
        if (Math.abs(w + inset - inner) > 1) out.push(`${sel} is ${w.toFixed(0)}px wide in a ${inner.toFixed(0)}px card`);
      }
      const gutter = document.querySelector('.order').getBoundingClientRect().left;
      if (Math.abs(gutter - 16) > 0.5) out.push(`the side gutter is ${gutter}px`);
      return out;
    });
    if (r.length) bad.push(`${width}px: ${r[0]}`);
  }
  await close(h);
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('the three steps sit side by side or as three numbered rows, never two and one', async () => {
  const bad = [];
  const h = await open(browser, PAGE, { width: 320 });
  for (let width = 320; width <= 1300; width += 10) {
    await h.page.setViewportSize({ width, height: 900 });
    const r = await h.page.evaluate(() => {
      const items = [...document.querySelectorAll('.steps__grid > li')].map((li) => {
        const b = li.getBoundingClientRect(), n = li.querySelector('.steps__num').getBoundingClientRect(), t = li.querySelector('.steps__name').getBoundingClientRect();
        return { top: Math.round(b.top), width: b.width, beside: n.right <= t.left && Math.abs((n.top + n.bottom) / 2 - (t.top + t.bottom) / 2) < 3, above: n.bottom <= t.top };
      });
      const rows = new Set(items.map((i) => i.top)).size;
      if (rows === 1) return items.every((i) => i.above && i.width >= 170) ? '' : 'three columns, but one is under 170px or its number is not above its title';
      if (rows === 3) return items.every((i) => i.beside) ? '' : 'three rows, but a number is not level with its title';
      return `${rows} rows`;
    });
    if (r) bad.push(`${width}px: ${r}`);
  }
  await close(h);
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('at the design width the order row keeps its download button on the right and the key shares a row with Copy', async () => {
  const h = await open(browser, PAGE, { width: 1280 });
  const r = await h.page.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect();
    const name = box('.order__name'), dl = box('.order__actions .btn'), docs = box('.order__docs'), key = box('.licence__key'), copy = box('[data-copy-licence]'), card = box('.order');
    return {
      dlRight: dl.left > name.right && Math.abs(card.right - 32 - dl.right) < 0.6,
      docsUnder: docs.top >= dl.bottom && Math.abs((docs.left + docs.right) / 2 - (dl.left + dl.right) / 2) < 0.6,
      keyRow: key.right <= copy.left && key.top < copy.bottom && copy.top < key.bottom,
      width: card.width,
    };
  });
  expect(r.width === 760, `the column is ${r.width}px wide, not 760`);
  expect(r.dlRight, 'the download button is not at the right edge of the row');
  expect(r.docsUnder, 'Documentation is not centred under the download button');
  expect(r.keyRow, 'the key and Copy are not on one row');
  await close(h);
});

await browser.close();
process.exit(report());
