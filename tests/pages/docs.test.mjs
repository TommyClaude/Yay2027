#!/usr/bin/env node
// Checks for the Docs (docs/docs.html).
//
//   node build.mjs && node tests/pages/docs.test.mjs
//
// Like the shared suite, these drive the built page in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { launch, open, overflowOffenders, SITE, group, check, expect, report } from '../lib.mjs';

const PAGE = 'docs';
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

// ---- measurements that run in the page ---------------------------------

// Elements matching `selector` whose words take more than `max` lines.
function wrapped({ selector, max = 1 }) {
  const lines = (el) => {
    const rects = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0.5 && r.height > 0.5) rects.push(r);
    }
    rects.sort((a, b) => a.top - b.top);
    let count = 0, bottom = -1e9;
    for (const r of rects) { if (r.top > bottom - 3) count++; bottom = Math.max(bottom, r.bottom); }
    return count;
  };
  return [...document.querySelectorAll(selector)]
    .filter((el) => el.getBoundingClientRect().width > 0 && lines(el) > max)
    .map((el) => el.textContent.replace(/\s+/g, ' ').trim().slice(0, 30));
}

// The plugins whose cards are on show, in order.
const shownCards = (page) => page.evaluate(() => [...document.querySelectorAll('[data-doc]')]
  .filter((c) => c.getBoundingClientRect().height > 0).map((c) => c.dataset.doc));

const FIELD = '[data-docs-search]';
const chip = (label) => `[data-docs-chip]:text-is("${label}")`;

// ==========================================================================
group('Docs: layout');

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

await check('no sideways scroll with the empty state showing, from 320px to 1300px', async () => {
  const bad = [];
  for (const [from, to] of SWEEPS) {
    const h = await open(browser, PAGE, { width: from, hash: '?q=nothing-matches-this' });
    for (let width = from; width <= to; width += 10) {
      await h.page.setViewportSize({ width, height: 900 });
      const who = await overflowOffenders(h.page);
      if (who.length) bad.push(`${width}px: ${who[0]}`);
    }
    await close(h);
  }
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('an article title, a plugin name and a chip stay on one line at every width', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    const who = await page.evaluate(wrapped, { selector: '.docs-card__links a, .docs-card__name, .docs-card__count, .docs-chip, .ask .btn, .docs-hero h1' });
    if (who.length) bad.push(`${width}px: "${who[0]}"`);
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

// Text here is Roboto; an iPhone's system font runs a few percent wider. A
// title that only just fits would wrap there.
await check('an article title has 6% of room to spare for a wider font, from 360px up', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    if (width < 360) return;
    const tight = await page.evaluate(() => {
      const range = document.createRange();
      return [...document.querySelectorAll('.docs-card__links a')].map((a) => {
        range.selectNodeContents(a.lastChild);
        const text = range.getBoundingClientRect().width;
        const icon = a.querySelector('svg').getBoundingClientRect().width + parseFloat(getComputedStyle(a).columnGap);
        return { name: a.textContent.trim(), short: text * 1.06 + icon - a.getBoundingClientRect().width };
      }).filter((x) => x.short > 0).map((x) => `"${x.name}" is ${Math.ceil(x.short)}px short`);
    });
    if (tight.length) bad.push(`${width}px: ${tight[0]}`);
  });
  expect(bad.length === 0, bad.slice(0, 5).join(' ; '));
});

await check('a "Getting started" label is one line from 621px up and never more than two on a phone', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    const who = await page.evaluate(wrapped, { selector: '.gs-card > span:last-child', max: width > 620 ? 1 : 2 });
    if (who.length) bad.push(`${width}px: "${who[0]}"`);
  });
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('no plugin card is left alone on a row beside an empty column', async () => {
  const bad = [];
  await sweep(async (page, width) => {
    const lonely = await page.evaluate(() => {
      const grid = document.querySelector('.docs-grid');
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      if (columns === 1) return false;
      const cards = [...grid.children];
      const last = cards[cards.length - 1].getBoundingClientRect();
      const mates = cards.filter((c) => Math.abs(c.getBoundingClientRect().top - last.top) < 2).length;
      return mates === 1 && last.width < grid.getBoundingClientRect().width - 2;
    });
    if (lonely) bad.push(`${width}px`);
  });
  expect(bad.length === 0, bad.slice(0, 8).join(' ; '));
});

await check('on a phone the four chips make two rows of two under their label', async () => {
  for (const width of [320, 360, 393, 430]) {
    const h = await open(browser, PAGE, { width });
    const rows = await h.page.evaluate(() => {
      const tops = [...document.querySelectorAll('.docs-chip')].map((c) => Math.round(c.getBoundingClientRect().top));
      const label = document.querySelector('.docs-hero__popular > span').getBoundingClientRect();
      return { tops, labelAbove: label.bottom <= Math.min(...tops) };
    });
    await close(h);
    expect(rows.tops[0] === rows.tops[1] && rows.tops[2] === rows.tops[3] && rows.tops[0] < rows.tops[2] && rows.labelAbove,
      `${width}px: chip rows at ${rows.tops.join(', ')}; label above: ${rows.labelAbove}`);
  }
});

await check('on a touch screen every chip has a 44px target and no two targets overlap', async () => {
  for (const width of [320, 393, 768, 1024]) {
    const h = await open(browser, PAGE, { width, touch: true });
    const bad = await h.page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.docs-chip')].map((c) => {
        const r = c.getBoundingClientRect();
        const a = getComputedStyle(c, '::after');
        const grow = (side) => (a.content === 'none' ? 0 : -parseFloat(a[side]) || 0);
        return { name: c.textContent, top: r.top - grow('top'), bottom: r.bottom + grow('bottom'), left: r.left - grow('left'), right: r.right + grow('right') };
      });
      const out = boxes.filter((b) => b.bottom - b.top < 43.5).map((b) => `${b.name} is ${Math.round(b.bottom - b.top)}px tall`);
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) out.push(`${a.name} overlaps ${b.name}`);
      }
      return out;
    });
    await close(h);
    expect(bad.length === 0, `${width}px: ${bad.join(' ; ')}`);
  }
});

await check('on a phone the search field has 16px text and a placeholder that fits it', async () => {
  for (const width of [320, 393, 620, 660]) {
    const h = await open(browser, PAGE, { width });
    const f = await h.page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const cs = getComputedStyle(el);
      const probe = document.createElement('span');
      probe.style.cssText = `position:absolute; visibility:hidden; white-space:nowrap; font:${cs.font};`;
      probe.textContent = el.placeholder;
      document.body.append(probe);
      const need = probe.getBoundingClientRect().width;
      probe.remove();
      return { size: parseFloat(cs.fontSize), need, room: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), text: el.placeholder };
    }, FIELD);
    await close(h);
    expect(f.size >= 16, `${width}px: the field's text is ${f.size}px`);
    expect(f.need * 1.06 <= f.room, `${width}px: "${f.text}" needs ${Math.round(f.need)}px and has ${Math.round(f.room)}px`);
  }
});

await check('a search never leaves a hole at the end of the cards: the last tile fills the row, three, two and one across', async () => {
  for (const width of [390, 768, 1000, 1440]) {
    const h = await open(browser, PAGE, { width });
    for (const query of ['', 'license', 'cart', 'email', 'pricing']) {
      await h.page.fill(FIELD, query);
      const got = await h.page.evaluate(() => {
        const box = (el) => el.getBoundingClientRect();
        const grid = box(document.querySelector('.docs-grid')), ask = box(document.querySelector('.docs-grid > .ask'));
        const last = box([...document.querySelectorAll('.docs-card')].filter((c) => box(c).width > 0).pop());
        const beside = Math.abs(ask.top - last.top) < 1;
        return Math.abs(ask.right - grid.right) < 1 && (beside ? ask.left - last.right < 24 : Math.abs(ask.left - grid.left) < 1 && Math.abs(last.right - grid.right) < 1);
      });
      expect(got, `${width}px, "${query}": the last row has a hole`);
    }
    await close(h);
  }
});

await check('from 661px up the search field shows the whole of the design\'s placeholder, also at a touched field\'s 16px', async () => {
  for (const width of [661, 700, 1024, 1280]) {
    const h = await open(browser, PAGE, { width });
    const f = await h.page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const cs = getComputedStyle(el);
      const probe = document.createElement('span');
      probe.style.cssText = `position:absolute; visibility:hidden; white-space:nowrap; font:${cs.font};`;
      probe.textContent = el.placeholder;
      document.body.append(probe);
      const need = probe.getBoundingClientRect().width;
      probe.remove();
      return { need, room: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), text: el.placeholder };
    }, FIELD);
    await close(h);
    expect(/currency/.test(f.text), `${width}px: the placeholder is "${f.text}"`);
    expect(f.need * 1.04 <= f.room, `${width}px: the placeholder needs ${Math.round(f.need)}px and has ${Math.round(f.room)}px`);
  }
});

// ==========================================================================
group('Docs: search');

await check('typing shows only the plugins whose name, keywords or articles match', async () => {
  const h = await open(browser, PAGE);
  await h.page.fill(FIELD, 'Swatch');
  expect((await shownCards(h.page)).join() === 'YaySwatches', `"Swatch" shows ${await shownCards(h.page)}`);
  await h.page.fill(FIELD, '  SMTP ');
  expect((await shownCards(h.page)).join() === 'YaySMTP', `" SMTP " shows ${await shownCards(h.page)}`);
  await h.page.fill(FIELD, 'countdown');
  expect((await shownCards(h.page)).join() === 'YayPricing,YayBoost', `"countdown" shows ${await shownCards(h.page)}`);
  // Name and keywords are matched apart: nothing is found across their seam.
  await h.page.fill(FIELD, 'yaymail license');
  expect((await shownCards(h.page)).length === 0, `"yaymail license" shows ${await shownCards(h.page)}`);
  await h.page.fill(FIELD, '');
  expect((await shownCards(h.page)).length === 14, 'an emptied field does not bring all fourteen cards back');
  expect(h.errors.length === 0, h.errors.join(' ; '));
  await close(h);
});

await check('a search that matches nothing shows the message with the words typed, and "Clear search" brings everything back', async () => {
  const h = await open(browser, PAGE);
  await h.page.fill(FIELD, 'zebra');
  const state = await h.page.evaluate(() => ({
    title: document.querySelector('.docs-empty__title').innerText,
    shown: document.querySelector('[data-docs-empty]').getBoundingClientRect().height > 0,
    grid: document.querySelector('.docs-grid').getBoundingClientRect().height,
  }));
  expect(state.shown && state.title === 'No docs match "zebra"', `message: ${state.shown ? state.title : 'not shown'}`);
  expect(state.grid === 0, `the empty grid still takes ${state.grid}px`);
  await h.page.click('[data-docs-clear]');
  expect((await shownCards(h.page)).length === 14, 'the cards did not come back');
  const after = await h.page.evaluate((sel) => ({
    value: document.querySelector(sel).value,
    focused: document.activeElement === document.querySelector(sel),
    empty: document.querySelector('[data-docs-empty]').hidden,
  }), FIELD);
  expect(after.value === '' && after.empty, `field "${after.value}", message hidden: ${after.empty}`);
  expect(after.focused, 'focus was left on a button that is no longer there');
  await close(h);
});

await check('every popular chip finds at least one plugin, fills the field and is marked pressed', async () => {
  const h = await open(browser, PAGE);
  for (const label of ['License activation', 'Email template', 'Currency rates', 'Countdown timer']) {
    await h.page.click(chip(label));
    const shown = await shownCards(h.page);
    const state = await h.page.evaluate((sel) => ({
      value: document.querySelector(sel).value,
      pressed: [...document.querySelectorAll('[data-docs-chip][aria-pressed="true"]')].map((c) => c.textContent),
    }), FIELD);
    expect(shown.length > 0, `"${label}" finds nothing`);
    expect(state.value === label.toLowerCase(), `"${label}" put "${state.value}" in the field`);
    expect(state.pressed.join() === label, `pressed: ${state.pressed.join() || 'none'}`);
  }
  expect((await shownCards(h.page)).join() === 'YayPricing,YayBoost', `"Countdown timer" shows ${await shownCards(h.page)}`);
  await close(h);
});

await check('a pressed chip pressed again takes its search away, and typing something else releases it', async () => {
  const h = await open(browser, PAGE);
  await h.page.click(chip('Currency rates'));
  expect((await shownCards(h.page)).join() === 'YayCurrency', `shows ${await shownCards(h.page)}`);
  await h.page.fill(FIELD, 'currency');
  expect(await h.page.locator('[data-docs-chip][aria-pressed="true"]').count() === 0, 'the chip stayed pressed after the field changed');
  await h.page.click(chip('Currency rates'));
  await h.page.click(chip('Currency rates'));
  const value = await h.page.inputValue(FIELD);
  expect(value === '' && (await shownCards(h.page)).length === 14, `field "${value}", ${(await shownCards(h.page)).length} cards`);
  await close(h);
});

await check('a chip works from the keyboard and keeps focus, so a phone keyboard does not cover the results', async () => {
  const h = await open(browser, PAGE);
  await h.page.focus(chip('Email template'));
  await h.page.keyboard.press('Enter');
  const state = await h.page.evaluate(() => ({ focus: document.activeElement.textContent, pressed: document.activeElement.getAttribute('aria-pressed') }));
  expect(state.focus === 'Email template' && state.pressed === 'true', `focus on "${state.focus}", pressed ${state.pressed}`);
  expect((await shownCards(h.page)).join() === 'YayMail,YayMagic', `shows ${await shownCards(h.page)}`);
  await close(h);
});

// Chromium empties a search field on Escape by itself; other browsers do
// not. The field is made a plain text field here so that it is the page's
// own handling that is checked.
await check('Escape in the field clears the search', async () => {
  const h = await open(browser, PAGE);
  await h.page.evaluate((sel) => { document.querySelector(sel).type = 'text'; }, FIELD);
  await h.page.fill(FIELD, 'smtp');
  await h.page.focus(FIELD);
  await h.page.keyboard.press('Escape');
  expect(await h.page.inputValue(FIELD) === '' && (await shownCards(h.page)).length === 14, 'the search is still applied');
  await close(h);
});

await check('what a search found is announced: how many plugins, none, or all of them again', async () => {
  const h = await open(browser, PAGE);
  const said = () => h.page.evaluate(() => {
    const el = document.querySelector('[data-docs-status]');
    return el.getAttribute('role') + ': ' + el.textContent;
  });
  expect(await said() === 'status: ', `before any search it says "${await said()}"`);
  await h.page.fill(FIELD, 'email');
  await h.page.waitForTimeout(450);
  expect(await said() === 'status: 5 plugins match "email".', await said());
  await h.page.fill(FIELD, 'smtp');
  await h.page.waitForTimeout(450);
  expect(await said() === 'status: 1 plugin matches "smtp".', await said());
  await h.page.fill(FIELD, 'zebra');
  await h.page.waitForTimeout(450);
  expect(await said() === 'status: No docs match "zebra".', await said());
  await h.page.fill(FIELD, '');
  await h.page.waitForTimeout(450);
  expect(await said() === 'status: Showing all 14 plugins.', await said());
    // Typed a letter at a time it is said once, when the typing stops.
  const heard = await h.page.evaluate(() => { window.__said = []; new MutationObserver(() => window.__said.push(document.querySelector('[data-docs-status]').textContent)).observe(document.querySelector('[data-docs-status]'), { childList: true, characterData: true, subtree: true }); });
  await h.page.type(FIELD, 'license', { delay: 30 });
  await h.page.waitForTimeout(500);
  const all = await h.page.evaluate(() => window.__said);
  expect(all.length === 1 && /"license"/.test(all[0]), `typing "license" was announced ${all.length} times`);
await close(h);
});

// A file:// address cannot be rewritten, so this one check reads the built
// site through a made-up web address that is answered from the folder.
await check('the search is kept in the address, so a reload opens on the same results', async () => {
  const h = await open(browser, PAGE);
  const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png', gif: 'image/gif', jpg: 'image/jpeg', webp: 'image/webp' };
  await h.page.route('http://site.test/**', async (route) => {
    const file = path.join(SITE, decodeURIComponent(new URL(route.request().url()).pathname));
    try {
      await route.fulfill({ status: 200, contentType: types[file.split('.').pop()] || 'application/octet-stream', body: await readFile(file) });
    } catch { await route.fulfill({ status: 404, body: '' }); }
  });
  await h.page.goto('http://site.test/docs.html');
  const address = () => h.page.evaluate(() => window.location.href);
  await h.page.fill(FIELD, 'gmail');
  expect(await address() === 'http://site.test/docs.html?q=gmail', `address: ${await address()}`);
  await h.page.reload();
  expect(await h.page.inputValue(FIELD) === 'gmail' && (await shownCards(h.page)).join() === 'YaySMTP', `after a reload: "${await h.page.inputValue(FIELD)}", ${await shownCards(h.page)}`);
  await h.page.fill(FIELD, '');
  expect(await address() === 'http://site.test/docs.html', `an emptied search left ${await address()}`);
  await close(h);
});

await check('a link with ?q= opens on its results with the field filled and its chip pressed', async () => {
  const linked = await open(browser, PAGE, { hash: '?q=countdown%20timer' });
  expect((await shownCards(linked.page)).join() === 'YayPricing,YayBoost', `?q=countdown timer shows ${await shownCards(linked.page)}`);
  expect(await linked.page.inputValue(FIELD) === 'countdown timer', `the field holds "${await linked.page.inputValue(FIELD)}"`);
  expect(await linked.page.locator('[data-docs-chip][aria-pressed="true"]').textContent() === 'Countdown timer', 'its chip is not pressed');
  await close(linked);
});

await check('with a search showing, two columns keep every card the same shape', async () => {
  const h = await open(browser, PAGE, { width: 768, hash: '?q=license' });
  const widths = await h.page.evaluate(() => [...document.querySelectorAll('[data-doc]:not([hidden])')].map((c) => Math.round(c.getBoundingClientRect().width)));
  await close(h);
  expect(widths.length === 11 && new Set(widths).size === 1, `card widths: ${widths.join(', ')}`);
});

await check('all fourteen plugins of the Shop have a card, and "Can\'t find what you need?" ends the grid', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const names = await h.page.evaluate(() => [...document.querySelectorAll('[data-doc]')].map((c) => c.dataset.doc).sort());
  const last = await h.page.evaluate(() => { const g = document.querySelector('.docs-grid'); return g.lastElementChild.className === 'ask' && Math.abs(g.lastElementChild.getBoundingClientRect().right - g.getBoundingClientRect().right) < 1; });
  await close(h);
  const shop = await open(browser, 'shop', { width: 1440 });
  const sold = await shop.page.evaluate(() => [...document.querySelectorAll('.shop-card')].map((c) => c.dataset.plugin).sort());
  await close(shop);
  expect(names.join('|') === sold.join('|'), `docs: ${names.join(', ')}`);
  expect(last, 'the tile does not end the grid');
});

// ==========================================================================
group('Docs: without script');

await check('with script off every plugin card shows and the search that could do nothing is left out', async () => {
  const h = await open(browser, PAGE, { js: false });
  const state = await h.page.evaluate(() => ({
    cards: [...document.querySelectorAll('[data-doc]')].filter((c) => c.getBoundingClientRect().height > 0).length,
    field: document.querySelector('[data-docs-search]').getBoundingClientRect().height,
    chips: document.querySelector('.docs-hero__popular').getBoundingClientRect().height,
    empty: document.querySelector('[data-docs-empty]').getBoundingClientRect().height,
  }));
  await close(h);
  expect(state.cards === 14, `${state.cards} cards show`);
  expect(state.field === 0 && state.chips === 0, `field ${state.field}px, chips ${state.chips}px`);
  expect(state.empty === 0, 'the empty message shows');
});

group('Docs: after review');

await check('on a phone a search puts its results straight under the field: the Getting started tiles step aside and come back when it is cleared', async () => {
  const h = await open(browser, PAGE, { width: 393 });
  const at = () => h.page.evaluate(() => ({
    tiles: document.querySelector('.docs-start').getBoundingClientRect().height,
    gap: document.querySelector('[data-doc]:not([hidden])').getBoundingClientRect().top - document.querySelector('.docs-hero').getBoundingClientRect().bottom,
  }));
  const before = await at();
  await h.page.fill('[data-docs-search]', 'mail');
  const during = await at();
  await h.page.fill('[data-docs-search]', '');
  const after = await at();
  await h.context.close();
  const wide = await open(browser, PAGE, { width: 1440 });
  await wide.page.fill('[data-docs-search]', 'mail');
  const desktop = await wide.page.evaluate(() => document.querySelector('.docs-start').getBoundingClientRect().height);
  await wide.context.close();
  expect(before.tiles > 100 && after.tiles === before.tiles, `tiles ${before.tiles}px before, ${after.tiles}px after clearing`);
  expect(during.tiles === 0 && during.gap < 120, `while searching the tiles are ${during.tiles}px and the first result is ${Math.round(during.gap)}px under the hero`);
  expect(desktop > 50, 'the tiles also left the desktop page, which the design keeps');
});

await check('a long unbroken search that finds nothing wraps inside the message instead of widening the page', async () => {
  const bad = [];
  for (const width of [320, 393, 768]) {
    const h = await open(browser, PAGE, { width });
    await h.page.fill('[data-docs-search]', 'a'.repeat(80));
    const sw = await h.page.evaluate(() => document.documentElement.scrollWidth);
    if (sw > width) bad.push(`${width}px: page is ${sw}px wide`);
    await h.context.close();
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await browser.close();
process.exit(report());
