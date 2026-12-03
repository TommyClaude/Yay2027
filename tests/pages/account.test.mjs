#!/usr/bin/env node
// Checks for the My account (docs/account.html).
//
//   node build.mjs && node tests/pages/account.test.mjs
//
// Like the shared suite, these drive the built page in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import { launch, open, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const PAGE = 'account';
const browser = await launch();
const close = (h) => h.context.close();

group('My account');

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


// Every view, the order detail and an open sites panel: the default view is
// the least likely to break.
const STATES = ['', '#purchases', '#order-YC-10221', '#downloads', '#licenses', '#profile'];
const openSites = (page) => page.evaluate(() => document.querySelectorAll('.account-view:not([hidden]) .licence-toggle').forEach((b) => b.click()));
const shownView = (page) => page.evaluate(() => [...document.querySelectorAll('.account-view')].filter((v) => !v.hidden).map((v) => v.dataset.view || 'order-' + v.dataset.orderView).join(','));

await check('no sideways scroll in any view (orders, an order, downloads, licences with sites open, profile) from 320px to 1300px', async () => {
  const bad = [];
  for (const hash of STATES.slice(1)) {
    for (const [from, to] of [[320, 1020], [1030, 1300]]) {
      const h = await open(browser, PAGE, { width: from, hash });
      await openSites(h.page);
      for (let width = from; width <= to; width += 20) {
        await h.page.setViewportSize({ width, height: 900 });
        const who = await overflowOffenders(h.page);
        if (who.length) bad.push(`${hash} ${width}px: ${who[0]}`);
      }
      await close(h);
    }
  }
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

group('My account: views and the address');

await check('the hash picks the view, and an order has an address of its own', async () => {
  const want = { '': 'dashboard', '#purchases': 'purchases', '#downloads': 'downloads', '#licenses': 'licenses', '#profile': 'profile', '#order-YC-10221': 'order-1', '#nonsense': 'dashboard' };
  const bad = [];
  for (const [hash, view] of Object.entries(want)) {
    const h = await open(browser, PAGE, { hash });
    const got = await shownView(h.page);
    const current = await h.page.evaluate(() => [...document.querySelectorAll('.account-nav [aria-current="page"]')].map((b) => b.dataset.viewLink).join(','));
    const tab = view.startsWith('order') ? 'purchases' : view;
    if (got !== view || current !== tab) bad.push(`${hash || '(none)'}: shows ${got}, sidebar marks ${current}`);
    await close(h);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await check('a move on the page changes the address, and Back undoes it one step at a time', async () => {
  const h = await open(browser, PAGE);
  const { page } = h;
  await page.click('[data-view-link="purchases"]');
  expect(new URL(page.url()).hash === '#purchases', `after Purchases the hash is "${new URL(page.url()).hash}"`);
  await page.click('.table--orders [data-open-order="2"]');
  expect(new URL(page.url()).hash === '#order-YC-09876' && await shownView(page) === 'order-2', `opening an order gives ${page.url()} showing ${await shownView(page)}`);
  await page.goBack();
  expect(await shownView(page) === 'purchases', `Back from an order shows ${await shownView(page)}`);
  await page.goBack();
  expect(await shownView(page) === 'dashboard' && new URL(page.url()).hash === '', `Back again shows ${await shownView(page)} at ${page.url()}`);
  await page.goForward();
  expect(await shownView(page) === 'purchases', `Forward shows ${await shownView(page)}`);
  await close(h);
});

await check('a placeholder link (Invoice, Changelog, a footer link) leaves the visitor on the view they were on', async () => {
  const h = await open(browser, PAGE, { hash: '#downloads', width: 393, height: 500 });
  const { page } = h;
  await page.evaluate(() => scrollTo(0, 300));
  await page.click('.download-row .btn--tertiary');
  const y = await page.evaluate(() => scrollY);
  expect(y > 200, `Changelog scrolled the page to ${y}px`);
  expect(await shownView(page) === 'downloads' && new URL(page.url()).hash === '#downloads', `after Changelog: ${await shownView(page)} at ${page.url()}`);
  // Outside the account block the page script cannot stop the click itself.
  await page.evaluate(() => { location.hash = ''; });
  await page.waitForTimeout(100);
  expect(await shownView(page) === 'downloads' && new URL(page.url()).hash === '#downloads', `after a bare "#": ${await shownView(page)} at ${page.url()}`);
  await close(h);
});

await check('a link that replaces the view moves focus to the new view, which carries its name', async () => {
  const h = await open(browser, PAGE);
  const { page } = h;
  const focused = () => page.evaluate(() => {
    const el = document.activeElement;
    return (el.dataset.view || (el.dataset.orderView ? 'order-' + el.dataset.orderView : el.tagName)) + ':' + (el.getAttribute('aria-label') || '');
  });
  await page.click('.account-notice [data-goto="downloads"]');
  expect(await focused() === 'downloads:Downloads', `after "Get the update" focus is on ${await focused()}`);
  await page.click('[data-view-link="purchases"]');
  await page.click('.table--orders [data-open-order="0"]');
  expect(await focused() === 'order-0:Order #YC-10482', `after opening an order focus is on ${await focused()}`);
  await page.click('.account-view:not([hidden]) [data-close-order]');
  expect(await focused() === 'purchases:Purchases', `after the breadcrumb focus is on ${await focused()}`);
  await close(h);
});

await check('the sidebar works from the keyboard and focus stays on the item pressed', async () => {
  const h = await open(browser, PAGE);
  const { page } = h;
  await page.focus('[data-view-link="licenses"]');
  await page.keyboard.press('Enter');
  const got = await page.evaluate(() => document.activeElement.dataset.viewLink + '/' + document.activeElement.getAttribute('aria-current'));
  expect(got === 'licenses/page' && await shownView(page) === 'licenses', `focus on ${got}, showing ${await shownView(page)}`);
  await close(h);
});

group('My account: licences');

await check('Copy says "Copied" and announces it, then goes back to "Copy"', async () => {
  const h = await open(browser, PAGE, { hash: '#licenses' });
  const { page } = h;
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } } }));
  await page.click('.licence-copy');
  await page.waitForTimeout(150);
  const during = await page.evaluate(() => ({
    label: document.querySelector('.licence-copy').textContent.trim(),
    said: document.querySelector('[data-account-status]').textContent,
    role: document.querySelector('[data-account-status]').getAttribute('role'),
  }));
  expect(during.label === 'Copied' && during.said === 'License key copied' && during.role === 'status', JSON.stringify(during));
  await page.waitForTimeout(1900);
  const after = await page.evaluate(() => document.querySelector('.licence-copy').textContent.trim());
  expect(after === 'Copy', `after two seconds the button still says "${after}"`);
  await close(h);
});

await check('Manage sites opens its own panel and says so (aria-expanded, aria-controls, label)', async () => {
  const h = await open(browser, PAGE, { hash: '#licenses' });
  const { page } = h;
  const state = () => page.evaluate(() => [...document.querySelectorAll('.licence-toggle')].map((b) => {
    const panel = document.getElementById(b.getAttribute('aria-controls'));
    return `${b.getAttribute('aria-expanded')}/${panel && !panel.hidden}/${b.textContent}`;
  }).join(' '));
  expect(await state() === 'false/false/Manage sites false/false/Manage sites false/false/Manage sites', `closed: ${await state()}`);
  await page.focus('.licence-toggle');
  await page.keyboard.press('Enter');
  expect(await state() === 'true/true/Hide sites false/false/Manage sites false/false/Manage sites', `open: ${await state()}`);
  await page.keyboard.press('Enter');
  expect((await state()).startsWith('false/false/Manage sites'), `closed again: ${await state()}`);
  await close(h);
});

await check('a licence key never breaks or leaves its card, with "Copied" beside it, from 320px to 1300px', async () => {
  const bad = [];
  for (const hash of ['#licenses', '#order-YC-10221']) {
    const h = await open(browser, PAGE, { width: 320, hash });
    await h.page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } } }));
    await h.page.evaluate(() => document.querySelectorAll('.licence-copy').forEach((b) => b.click()));
    await h.page.waitForTimeout(50);
    for (let width = 320; width <= 1300; width += 20) {
      await h.page.setViewportSize({ width, height: 900 });
      const who = await h.page.evaluate(() => [...document.querySelectorAll('.account-view:not([hidden]) code')].filter((code) => {
        if (!/\*{4}/.test(code.textContent)) return false;
        const card = code.closest('.licence-card, .order-keys').getBoundingClientRect();
        const r = code.getBoundingClientRect();
        const copy = code.parentElement.querySelector('.licence-copy');
        const c = copy ? copy.getBoundingClientRect() : r;
        // "Copied" stays on the key's line rather than dropping under it.
        if (copy && (c.top > r.bottom || c.bottom < r.top)) return true;
        return code.getClientRects().length !== 1 || r.height > 30 || r.left < card.left || Math.max(r.right, c.right) > card.right - 12 || code.scrollWidth > code.clientWidth;
      }).map((code) => code.textContent));
      if (who.length) bad.push(`${hash} ${width}px: ${who[0]}`);
    }
    await close(h);
  }
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

group('My account: below the design width');

await check('all five views are in sight in the tab row, on one line each, from 320px to 1024px, and Log out is beside the title', async () => {
  const bad = [];
  const h = await open(browser, PAGE, { width: 320 });
  for (let width = 320; width <= 1024; width += 8) {
    await h.page.setViewportSize({ width, height: 900 });
    const r = await h.page.evaluate(() => {
      const nav = document.querySelector('.account-nav').getBoundingClientRect();
      const items = [...document.querySelectorAll('.account-nav__item')];
      const out = [];
      items.forEach((item, i) => {
        const b = item.getBoundingClientRect();
        const label = item.querySelector('span');
        const l = label.getBoundingClientRect();
        if (b.left < nav.left || b.right > nav.right + 0.5) out.push(label.textContent + ' is outside the row');
        if (label.getClientRects().length !== 1 || l.height > 22) out.push(label.textContent + ' wraps');
        if (l.left < b.left || l.right > b.right + 0.5) out.push(label.textContent + ' is wider than its tab');
        if (b.height < 44) out.push(label.textContent + ' is ' + b.height + 'px tall');
        if (i && b.top !== items[0].getBoundingClientRect().top) out.push(label.textContent + ' is on a second row');
      });
      const logout = document.querySelector('.account-nav .menu-item').getBoundingClientRect();
      const h1 = document.querySelector('.account h1').getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(document.querySelector('.account h1'));
      const words = range.getBoundingClientRect();
      if (logout.bottom < h1.top || logout.top > h1.bottom) out.push('Log out is not level with the title');
      if (logout.left < words.right + 8) out.push('Log out touches the title');
      if (logout.height < 44) out.push('Log out is ' + logout.height + 'px tall');
      if (logout.right > innerWidth) out.push('Log out leaves the screen');
      return out;
    });
    if (r.length) bad.push(`${width}px: ${r[0]}`);
  }
  await close(h);
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('above 1024px the views are a sidebar beside the content, down to 1025px', async () => {
  const h = await open(browser, PAGE, { width: 1025 });
  const r = await h.page.evaluate(() => {
    const nav = document.querySelector('.account-nav').getBoundingClientRect();
    const view = document.querySelector('.account-view:not([hidden])').getBoundingClientRect();
    return { beside: nav.right <= view.left, view: view.width };
  });
  await close(h);
  expect(r.beside && r.view >= 700, JSON.stringify(r));
});

await check('on a phone an order is a block (number, status, plugin, amount, date, receipt), nothing clipped, nothing wrapped mid-phrase', async () => {
  const bad = [];
  const h = await open(browser, PAGE, { width: 320, hash: '#purchases' });
  for (let width = 320; width <= 760; width += 20) {
    await h.page.setViewportSize({ width, height: 900 });
    const r = await h.page.evaluate(() => {
      const out = [];
      const card = document.querySelector('.account-view:not([hidden]) .panel-card');
      if (card.scrollWidth > card.clientWidth) out.push('the card scrolls sideways');
      document.querySelectorAll('.table--orders tbody tr').forEach((tr) => {
        const row = tr.getBoundingClientRect();
        [...tr.children].forEach((td, i) => {
          const b = td.getBoundingClientRect();
          if (!b.width || !b.height) out.push('cell ' + (i + 1) + ' is not shown');
          if (b.left < row.left || b.right > row.right + 0.5) out.push('cell ' + (i + 1) + ' leaves its row');
          if (i !== 2 && b.height > 30) out.push('cell ' + (i + 1) + ' wraps: ' + td.textContent.trim());
        });
      });
      return out;
    });
    if (r.length) bad.push(`${width}px: ${r[0]}`);
  }
  await close(h);
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('from 761px the orders are a table whose dates, amounts and receipt links stay on one line', async () => {
  const bad = [];
  const h = await open(browser, PAGE, { width: 761, hash: '#purchases' });
  for (let width = 761; width <= 1300; width += 11) {
    await h.page.setViewportSize({ width, height: 900 });
    const r = await h.page.evaluate(() => {
      const card = document.querySelector('.account-view:not([hidden]) .panel-card');
      const out = card.scrollWidth > card.clientWidth ? ['the table is wider than its card'] : [];
      document.querySelectorAll('.table--orders tbody td').forEach((td) => { if (td.cellIndex !== 2 && td.getBoundingClientRect().height > 50) out.push('wraps: ' + td.textContent.trim()); });
      return out;
    });
    if (r.length) bad.push(`${width}px: ${r[0]}`);
  }
  await close(h);
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('on a phone nothing in a view overlaps or wraps that was drawn on one line: names, badges, buttons, figures', async () => {
  const bad = [];
  for (const hash of ['', '#downloads', '#licenses', '#order-YC-10221', '#profile']) {
    const h = await open(browser, PAGE, { width: 320, hash });
    await openSites(h.page);
    for (const width of [320, 340, 360, 375, 393, 414, 430, 480, 540, 620]) {
      await h.page.setViewportSize({ width, height: 900 });
      const r = await h.page.evaluate(() => {
        const out = [];
        const view = document.querySelector('.account-view:not([hidden])');
        const oneLine = '.badge, .btn, .stat-tile__value, .stat-tile__label, .licence-card__name, .download-row__name, .order-row__id, .order-row__total, .licence-copy, .licence-toggle, .site-row__off, .order-detail__title b, .field-label, .order-sums dd';
        view.querySelectorAll(oneLine).forEach((el) => {
          const b = el.getBoundingClientRect();
          if (!b.width) return;
          const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.4;
          const text = el.matches('.btn') ? null : el;
          if (text && b.height > lh * 1.9) out.push('wraps: ' + el.textContent.trim().slice(0, 30));
          if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline' && getComputedStyle(el, '::after').position !== 'absolute') out.push('clipped: ' + el.textContent.trim().slice(0, 30));
        });
        view.querySelectorAll('.btn span, .btn').forEach((el) => { if (el.children.length === 0 && el.getClientRects().length > 1) out.push('button label wraps: ' + el.textContent.trim()); });
        // Siblings in a row must not sit on top of each other.
        view.querySelectorAll('.stat-tile, .order-row, .download-row, .licence-card, .site-row, .sites__add, .order-keys__row, .profile__foot').forEach((row) => {
          const kids = [...row.querySelectorAll(':scope > *, :scope > .licence-card__head > *')].filter((k) => k.getBoundingClientRect().width && getComputedStyle(k).display !== 'contents');
          const box = row.getBoundingClientRect();
          kids.forEach((k) => { const b = k.getBoundingClientRect(); if (b.left < box.left - 0.5 || b.right > box.right + 0.5) out.push('leaves .' + row.className.split(' ')[0] + ': ' + k.textContent.trim().slice(0, 20)); });
          for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
            const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
            if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push('overlap in .' + row.className.split(' ')[0] + ': ' + kids[i].textContent.trim().slice(0, 16) + ' / ' + kids[j].textContent.trim().slice(0, 16));
          }
        });
        return out;
      });
      if (r.length) bad.push(`${hash || 'dashboard'} ${width}px: ${r[0]}`);
    }
    await close(h);
  }
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('on a phone every stand-alone control in every view has a target at least 44px tall, and no two targets overlap', async () => {
  const bad = [];
  for (const hash of STATES) {
    const h = await open(browser, PAGE, { width: 393, hash });
    await openSites(h.page);
    const r = await h.page.evaluate(() => {
      const out = [];
      const view = document.querySelector('.account-view:not([hidden])');
      const area = (el) => {
        const b = el.getBoundingClientRect();
        const after = getComputedStyle(el, '::after');
        if (after.content === 'none' || after.position !== 'absolute') return b;
        const t = parseFloat(after.top), r = parseFloat(after.right), bo = parseFloat(after.bottom), l = parseFloat(after.left);
        return { left: b.left + l, right: b.right - r, top: b.top + t, bottom: b.bottom - bo, height: b.height - t - bo, width: b.width - l - r };
      };
      const controls = [...view.querySelectorAll('a, button, input, select'), ...document.querySelectorAll('.account-nav a, .account-nav button')].filter((el) => el.getBoundingClientRect().width && el.type !== 'checkbox');
      const inText = (el) => el.matches('.account-notice a, .upsell a, .panel-note a, .licence-list > p a');
      const areas = controls.map(area);
      controls.forEach((el, i) => {
        if (inText(el)) return;
        if (areas[i].height < 43.5) out.push((el.textContent.trim() || el.id || el.name).slice(0, 24) + ' is ' + Math.round(areas[i].height) + 'px tall');
        for (let j = i + 1; j < controls.length; j++) {
          const a = areas[i], b = areas[j];
          if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5 && !el.contains(controls[j]) && !controls[j].contains(el)) out.push('targets overlap: ' + el.textContent.trim().slice(0, 16) + ' / ' + controls[j].textContent.trim().slice(0, 16));
        }
      });
      return out;
    });
    if (r.length) bad.push(`${hash || 'dashboard'}: ${r.slice(0, 3).join(', ')}`);
    await close(h);
  }
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

group('My account: the profile form');

await check('every field has a label, a name and an autocomplete hint, and Save changes submits the form', async () => {
  const h = await open(browser, PAGE, { hash: '#profile' });
  const r = await h.page.evaluate(() => {
    const out = [];
    document.querySelectorAll('#profile-form input, #profile-form select').forEach((el) => {
      const id = el.id || el.name;
      if (!el.labels || !el.labels.length) out.push(id + ' has no label');
      if (!el.name) out.push(id + ' has no name');
      if (el.type !== 'checkbox' && !el.autocomplete) out.push(id + ' has no autocomplete');
    });
    const save = document.querySelector('.profile__foot .btn');
    if (save.type !== 'submit' || save.form !== document.getElementById('profile-form')) out.push('Save changes does not submit the form');
    if (document.getElementById('p-email').type !== 'email') out.push('the email field is not type=email');
    if (document.querySelector('.toggle input').getAttribute('role') !== 'switch') out.push('the toggle is not a switch');
    return out;
  });
  await close(h);
  expect(r.length === 0, r.join(' ; '));
});

await check('the email toggle switches with the Space key and shows that it has focus', async () => {
  const h = await open(browser, PAGE, { hash: '#profile' });
  const { page } = h;
  await page.focus('#p-pw2');
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => document.activeElement.matches('.toggle input') && getComputedStyle(document.querySelector('.toggle__track')).boxShadow !== 'none');
  await page.keyboard.press('Space');
  const off = await page.evaluate(() => document.querySelector('.toggle input').checked);
  await close(h);
  expect(ring && off === false, `focus ring ${ring}, checked after Space ${off}`);
});

group('My account: without script');

await check('with script off every view, every order and every list of sites is laid out under a heading, and nothing dead is offered', async () => {
  const h = await open(browser, PAGE, { js: false, width: 393 });
  const r = await h.page.evaluate(() => {
    const shown = (el) => { const b = el.getBoundingClientRect(); return b.width > 1 && b.height > 1; };
    const out = [];
    document.querySelectorAll('.account-view').forEach((v) => {
      if (!shown(v)) out.push((v.dataset.view || 'order ' + v.dataset.orderView) + ' is hidden');
      const head = getComputedStyle(v, '::before');
      if (head.content !== JSON.stringify(v.getAttribute('aria-label')) || head.display === 'none') out.push((v.dataset.view || 'order') + ' has no visible heading');
    });
    document.querySelectorAll('.sites').forEach((s) => { if (!shown(s)) out.push(s.id + ' is hidden'); });
    document.querySelectorAll('.account-nav__item, .licence-copy, .licence-toggle, [data-close-order]').forEach((b) => { if (shown(b)) out.push('a dead control is shown: ' + b.textContent.trim()); });
    if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');
    return out;
  });
  await close(h);
  expect(r.length === 0, r.slice(0, 6).join(' ; '));
});

group('My account: after review');

await check('on a phone the activations line is one line with its link from 381px, and count over link on smaller phones, open or closed', async () => {
  const bad = [];
  for (const width of [320, 360, 380, 381, 393, 430, 600]) {
    const h = await open(browser, PAGE, { width, hash: '#licenses' });
    await h.page.waitForTimeout(150);
    await h.page.click('.licence-toggle');
    await h.page.waitForTimeout(150);
    const got = await h.page.evaluate(() => [...document.querySelectorAll('.licence-card')].map((c) => {
      const t = c.querySelector('.licence-toggle').getBoundingClientRect();
      const v = t && c.querySelector('.licence-toggle').closest('.licence-card__value').getBoundingClientRect();
      return { h: Math.round(v.height), sameLine: t.top - v.top < 6 };
    }));
    const sw = await h.page.evaluate(() => document.documentElement.scrollWidth);
    await h.context.close();
    if (sw > width) bad.push(`${width}px: page is ${sw}px wide`);
    if (width > 380 && got.some((g) => !g.sameLine)) bad.push(`${width}px: a link dropped under its count`);
    if (width <= 380 && got.some((g) => g.sameLine)) bad.push(`${width}px: cards disagree about where the link sits`);
    if (new Set(got.map((g) => g.h)).size !== 1) bad.push(`${width}px: line heights ${got.map((g) => g.h).join('/')}`);
  }
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('on a touch tablet the account buttons and fields are 44px tall and fields are 16px', async () => {
  const bad = [];
  for (const [hash, sel] of [['#downloads', '.download-row .btn:not(.btn--tertiary)'], ['#licenses', '.licence-card .btn'], ['#profile', '.profile__foot .btn, .profile .input, .profile .select']]) {
    const h = await open(browser, PAGE, { width: 768, touch: true, hash });
    await h.page.waitForTimeout(150);
    const got = await h.page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().height).map((e) => ({ h: e.getBoundingClientRect().height, f: parseFloat(getComputedStyle(e).fontSize), field: e.matches('input, select') })), sel);
    await h.context.close();
    if (!got.length) bad.push(`${hash}: nothing measured`);
    if (got.some((g) => g.h < 44)) bad.push(`${hash}: ${Math.min(...got.map((g) => g.h))}px tall`);
    if (got.some((g) => g.field && g.f < 16)) bad.push(`${hash}: a field under 16px`);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await check('when the clipboard refuses, Copy says so instead of claiming a copy', async () => {
  const h = await open(browser, PAGE, { hash: '#licenses' });
  await h.page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('no')) } }));
  await h.page.click('.licence-copy');
  await h.page.waitForTimeout(150);
  const got = await h.page.evaluate(() => ({ label: document.querySelector('.licence-copy').textContent.trim(), said: document.querySelector('[data-account-status]').textContent, on: document.querySelector('.licence-copy').classList.contains('is-copied') }));
  await h.context.close();
  expect(got.label === 'Failed' && !got.on && /could not/.test(got.said), JSON.stringify(got));
});

await check('with script off on a phone no empty tab bar is left behind', async () => {
  const h = await open(browser, PAGE, { width: 393, js: false });
  const nav = await h.page.evaluate(() => document.querySelector('.account-nav').getBoundingClientRect().height);
  await h.context.close();
  expect(nav === 0, `the bar is ${nav}px tall`);
});

await browser.close();
process.exit(report());
