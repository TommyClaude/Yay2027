#!/usr/bin/env node
// Checks for the Checkout (docs/checkout.html).
//
//   node build.mjs && node tests/pages/checkout.test.mjs
//
// Like the shared suite, these drive the built page in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, open, overflowOffenders, SITE, group, check, expect, report } from '../lib.mjs';

const PAGE = 'checkout';
const browser = await launch();
const close = (h) => h.context.close();
const text = (h, sel) => h.page.locator(sel).first().innerText();
const shown = (h, sel) => h.page.locator(sel).first().isVisible();
const focused = (h) => h.page.evaluate(() => { const a = document.activeElement; return a ? (a.id ? '#' + a.id : a.className || a.tagName) : ''; });
const said = async (h) => { await h.page.waitForTimeout(140); return text(h, '[data-status]'); };
const fillCard = async (h) => {
  await h.page.fill('#cc-number', '4242424242424242');
  await h.page.fill('#cc-exp', '1249');
  await h.page.fill('#cc-csc', '123');
};

// ---------------------------------------------------------------------------
group('Checkout: layout');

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

// What the owner would see break: a label on two lines, a placeholder cut
// short, the tick sitting on a tab's label, header pieces touching.
const probe = () => {
  const out = [];
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const ONE = ['.step__title', '.paytab__label', '.summary__head h2', '.summary__count', '.summary__name', '.summary__price', '.coupon__toggle', '.coupon__applied > span:nth-child(2)', '.coupon__remove', '.totals dt', '.totals dd', '[data-pay-label]', '.proof__name', '.proof__verified', '.who__name', '.who__switch', '.checkout-footer > *', '.secure-mark', '.field-label', '.summary__help', '.account-chip__name', '.site-header__actions > .muted', '.promo__timer'];
  for (const sel of ONE) for (const el of document.querySelectorAll(sel)) {
    if (!vis(el)) continue;
    const range = document.createRange(); range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top / 4)));
    const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.2;
    if (el.getBoundingClientRect().height > lh * 1.6 && lines.size > 1) out.push(`"${el.innerText.trim().slice(0, 24)}" wraps`);
  }
  const pen = document.createElement('canvas').getContext('2d');
  for (const el of document.querySelectorAll('.checkout input, .checkout select')) {
    if (!vis(el)) continue;
    const cs = getComputedStyle(el);
    pen.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    // Chromium: an input's clientWidth is its text area alone; a select's includes its padding.
    const room = el.tagName === 'SELECT' ? el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) : el.clientWidth;
    const texts = el.tagName === 'SELECT' ? [...el.options].map((o) => o.text) : [el.value, el.placeholder, el.id === 'cc-number' ? '4242 4242 4242 4242' : ''];
    for (const t of texts) if (t && pen.measureText(t).width > room - 1) out.push(`"${t}" does not fit ${el.id || 'its field'}`);
  }
  const apart = (a, b, what, gap) => {
    const A = document.querySelector(a), B = document.querySelector(b);
    if (!A || !B || !vis(A) || !vis(B)) return;
    const ra = A.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(B); const rb = range.getBoundingClientRect();
    if (ra.left < rb.right + gap && rb.left < ra.right + gap && ra.top < rb.bottom + gap && rb.top < ra.bottom + gap) out.push(what);
  };
  apart('.paytab.is-active .paytab__check', '.paytab.is-active .paytab__label', 'the tick sits on the tab label', 2);
  apart('.who__switch', '.who__name', '"Switch account" touches the name', 6);
  apart('.summary__remove', '.summary__price', 'the remove button touches the price', 4);
  apart('.secure-mark', '.site-header__logo', 'the secure mark touches the logo', 6);
  apart('.site-header__actions', '.secure-mark', 'the account touches the secure mark', 6);
  const tabs = [...document.querySelectorAll('.paytab')].map((t) => t.getBoundingClientRect());
  if (Math.abs(tabs[0].top - tabs[1].top) > 1 || Math.abs(tabs[0].width - tabs[1].width) > 1) out.push('the two payment tabs are not an even pair');
  for (const img of document.querySelectorAll('.paytab__cards img')) { const r = img.getBoundingClientRect(); const t = img.closest('.paytab').getBoundingClientRect(); if (r.left < t.left + 4 || r.right > t.right - 4) out.push('a card mark runs out of its tab'); }
  const hh = Math.round(document.querySelector('.site-header').getBoundingClientRect().height);
  if (hh !== 62 && hh !== 72) out.push(`the header is ${hh}px tall`);
  return [...new Set(out)];
};

await check('from 320px to 1300px, with and without an offer, nothing drawn on one line wraps, every placeholder fits its field, and nothing touches', async () => {
  const bad = new Map();
  for (const hash of ['', '?coupon=SUNNY30']) {
    for (const [from, to] of [[320, 1020], [1030, 1300]]) {
      const h = await open(browser, PAGE, { width: from, hash });
      if (hash) await h.page.click('[data-pay="paypal"]');
      for (let width = from; width <= to; width += 10) {
        await h.page.setViewportSize({ width, height: 900 });
        for (const issue of await h.page.evaluate(probe)) if (!bad.has(issue)) bad.set(issue, width);
      }
      await close(h);
    }
  }
  expect(bad.size === 0, [...bad].slice(0, 5).map(([k, w]) => `${k} (first at ${w}px)`).join(' ; '));
});

await check('from 1280px up the form and the summary fill the site\'s 1200px, the chosen tab is the size of the other, and the rows of the summary share their edges', async () => {
  const bad = [];
  for (const width of [1280, 1440, 1920]) {
    const h = await open(browser, PAGE, { width, hash: '?coupon=SUNNY30' });
    const m = await h.page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const edges = ['.summary__head h2', '.summary__line', '.bump', '.totals', '[data-pay-card]'].map((s) => Math.round(box(s).left));
      return { step: box('.step').width, summary: box('.summary').width, grid: box('.checkout__grid').width, edges, tabs: [...document.querySelectorAll('.paytab')].map((t) => t.getBoundingClientRect().height) };
    });
    await close(h);
    if (m.grid !== 1200 || m.step !== 700 || m.summary !== 460) bad.push(`${width}px: ${m.step} + ${m.summary} in ${m.grid}`);
    if (new Set(m.edges).size !== 1) bad.push(`${width}px left edges in the summary: ${m.edges.join('/')}`);
    if (m.tabs[0] !== m.tabs[1]) bad.push(`${width}px tabs ${m.tabs.join('/')}`);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await check('on a phone the cards are padded once (16px), the rows of the summary are as wide as its words, fields are 44px, and the card number has its own row', async () => {
  const bad = [];
  for (const width of [320, 360, 393, 430]) {
    const h = await open(browser, PAGE, { width });
    const m = await h.page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const card = box('.summary__card'), head = box('.summary__line'), title = box('.summary__head h2'), step = box('.step'), stepTitle = box('.step__num');
      const f = ['#cc-number', '#cc-exp', '#cc-csc'].map(box);
      return { gutter: step.left, stepPad: stepTitle.left - step.left - 1, rule: head.width - (card.width - 32), sumPad: title.left - card.left,
        heights: [...document.querySelectorAll('.checkout .input, .checkout .select')].filter((e) => e.offsetParent).map((e) => e.offsetHeight).join(','),
        numberRow: f[0].bottom <= f[1].top && Math.abs(f[1].top - f[2].top) < 1, numberW: f[0].width, payW: box('.payfields').width, bump: box('.bump').width - (card.width - 32) };
    });
    await close(h);
    if (m.gutter !== 16) bad.push(`${width}px gutter ${m.gutter}`);
    if (Math.abs(m.stepPad - 16) > 0.5 || Math.abs(m.sumPad - 16) > 0.5) bad.push(`${width}px padding step ${m.stepPad} summary ${m.sumPad}`);
    if (Math.abs(m.rule) > 0.5) bad.push(`${width}px the order line is ${m.rule}px off the panel's inner width`);
    if (!/^(44,?)+$/.test(m.heights)) bad.push(`${width}px field heights ${m.heights}`);
    if (!m.numberRow || m.numberW < m.payW - 1) bad.push(`${width}px card fields are not number / expiry + CVC`);
    if (Math.abs(m.bump) > 0.5) bad.push(`${width}px the upgrade box is ${m.bump}px off the card's inner width`);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await check('on touch every stand-alone control has a 44px target, on a phone and on a tablet', async () => {
  const bad = [];
  for (const width of [393, 768]) {
    const h = await open(browser, PAGE, { width, hash: '?coupon=SUNNY30' });
    const probeTargets = () => h.page.evaluate(() => {
      const out = [];
      for (const sel of ['.who__switch', '.summary__remove', '.coupon__toggle', '.coupon__remove', '.summary__help a', '.account-chip', '.checkout-footer a', '.paytab', '.bump', '[data-pay-card]', '.coupon__form .btn', '.coupon__form .input']) {
        for (const el of document.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect();
          if (r.width === 0) continue;
          el.scrollIntoView({ block: 'center' });
          const b = el.getBoundingClientRect(); const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
          const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
          if (!(hit(cx, cy - 21) && hit(cx, cy + 21))) out.push(`${sel} is under 44px tall to a thumb`);
          if (!(hit(Math.max(b.left + 1, cx - 21), cy) && hit(Math.min(b.right - 1, cx + 21), cy))) out.push(`${sel} is under 44px wide to a thumb`);
        }
      }
      return out;
    });
    bad.push(...(await probeTargets()).map((s) => `${width}px ${s}`));
    await h.page.click('[data-coupon-remove]');
    bad.push(...(await probeTargets()).map((s) => `${width}px ${s}`));
    await close(h);
  }
  expect(bad.length === 0, [...new Set(bad)].slice(0, 6).join(' ; '));
});

await check('a tablet gets one column no wider than 640px; from 861px the summary sits beside the form and never under 340px', async () => {
  const at = async (width) => { const h = await open(browser, PAGE, { width }); const m = await h.page.evaluate(() => { const s = document.querySelector('.checkout__steps').getBoundingClientRect(), a = document.querySelector('.summary').getBoundingClientRect(); return { beside: a.left >= s.right, stepsW: s.width, sumW: a.width, sticky: getComputedStyle(document.querySelector('.summary')).position }; }); await close(h); return m; };
  for (const width of [621, 700, 768, 860]) { const m = await at(width); expect(!m.beside && m.stepsW <= 640.5 && m.sticky === 'static', `${width}px: beside ${m.beside}, column ${m.stepsW}px, ${m.sticky}`); }
  for (const width of [861, 900, 1024, 1180, 1279]) { const m = await at(width); expect(m.beside && m.sumW >= 339.5 && m.sumW <= 460.5 && m.stepsW >= 420, `${width}px: beside ${m.beside}, form ${m.stepsW}px, summary ${m.sumW}px`); }
});

await check('the phone header keeps "Secure checkout" ("Secure" on small phones), and the support offer the header drops is at the end of the summary', async () => {
  for (const [width, words, offerInHeader] of [[320, 'Secure', false], [380, 'Secure', false], [393, 'Secure checkout', false], [700, 'Secure checkout', false], [701, 'Secure checkout', true], [1280, 'Secure checkout', true]]) {
    const h = await open(browser, PAGE, { width });
    const mark = (await text(h, '.secure-mark')).trim();
    const inHeader = await shown(h, '.site-header__actions > .muted');
    const inSummary = await shown(h, '.summary__help');
    const name = await h.page.getAttribute('.account-chip', 'aria-label');
    await close(h);
    expect(mark === words, `${width}px: the mark reads "${mark}"`);
    expect(inHeader === offerInHeader && inSummary === !offerInHeader, `${width}px: support offer in header ${inHeader}, in summary ${inSummary}`);
    expect(/Trung/.test(name || ''), 'the account link has no name of its own for when only the initials show');
  }
});

await check('the slim footer keeps "Built for WordPress" whole at every width and puts its links first on a phone', async () => {
  const bad = [];
  const h = await open(browser, PAGE, { width: 320 });
  for (let width = 320; width <= 1020; width += 20) {
    await h.page.setViewportSize({ width, height: 900 });
    const m = await h.page.evaluate(() => { const b = document.querySelector('.checkout-footer__built'); const a = document.querySelector('.checkout-footer a').getBoundingClientRect(), l = document.querySelector('.checkout-footer__legal').getBoundingClientRect(); return { built: b.getBoundingClientRect().height, linksFirst: a.top < l.top, mark: document.querySelector('.checkout-footer__built img').getBoundingClientRect().width }; });
    if (m.built > 22) bad.push(`${width}px: "Built for" is ${m.built}px tall`);
    if (width <= 620 && !m.linksFirst) bad.push(`${width}px: the copyright comes before the links`);
    if (m.mark !== 15) bad.push(`${width}px: WordPress mark ${m.mark}px`);
  }
  await close(h);
  expect(bad.length === 0, bad.slice(0, 5).join(' ; '));
});

// ---------------------------------------------------------------------------
group('Checkout: the order');

await check('choosing PayPal swaps the card fields for the redirect note and the pay button for PayPal\'s, and says which is chosen', async () => {
  const h = await open(browser, PAGE);
  await h.page.click('[data-pay="paypal"]');
  const a = { pressed: await h.page.getAttribute('[data-pay="paypal"]', 'aria-pressed'), other: await h.page.getAttribute('[data-pay="card"]', 'aria-pressed'), fields: await shown(h, '.payfields'), note: await shown(h, '.payredirect'), paypal: await shown(h, '[data-pay-paypal]'), card: await shown(h, '[data-pay-card]'), tick: await shown(h, '[data-pay="paypal"] .paytab__check') };
  await h.page.click('[data-pay="card"]');
  const back = await shown(h, '.payfields') && await shown(h, '[data-pay-card]') && !(await shown(h, '.payredirect'));
  const group = await h.page.getAttribute('.paytabs', 'aria-label');
  await close(h);
  expect(a.pressed === 'true' && a.other === 'false' && a.tick, `pressed ${a.pressed}/${a.other}, tick ${a.tick}`);
  expect(!a.fields && a.note && a.paypal && !a.card, `fields ${a.fields}, note ${a.note}, PayPal button ${a.paypal}, card button ${a.card}`);
  expect(back && group === 'Payment method', 'choosing the card again does not bring its fields back, or the group lost its name');
});

await check('ticking the upgrade swaps the cart line for All Access, updates the total and the pay button, and says so', async () => {
  const h = await open(browser, PAGE);
  await h.page.click('[data-bump]');
  const on = { pressed: await h.page.getAttribute('[data-bump]', 'aria-pressed'), bundle: await shown(h, '[data-line-bundle]'), item: await shown(h, '[data-line-item]'), total: await text(h, '[data-total]'), pay: await text(h, '[data-pay-label]'), note: await text(h, '[data-bump-note]'), said: await said(h) };
  await h.page.click('[data-bump]');
  const off = { total: await text(h, '[data-total]'), item: await shown(h, '[data-line-item]'), said: await said(h) };
  await close(h);
  expect(on.pressed === 'true' && on.bundle && !on.item, `pressed ${on.pressed}, bundle ${on.bundle}, item ${on.item}`);
  expect(on.total === '$299.00' && on.pay === 'Pay $299.00' && /replaces/.test(on.note), `total ${on.total}, button "${on.pay}", note "${on.note}"`);
  expect(/All Access/.test(on.said) && /\$299\.00/.test(on.said), `announced "${on.said}"`);
  expect(off.total === '$199.00' && off.item && /\$199\.00/.test(off.said), `unticked: total ${off.total}, announced "${off.said}"`);
});

await check('the cart holds what the visitor chose: plugin, sites, yearly or once; an unknown one is the sample order', async () => {
  const bad = [];
  for (const [query, want] of [
    ['', 'YayPricing Pro|5 sites, billed yearly|$199|$199.00|Only $100 more.|$299 /year'],
    ['?item=yayboost', 'YayBoost Pro|1 site, billed yearly|$99|$99.00|Only $200 more.|$299 /year'],
    ['?item=yayboost&plan=2&period=annual', 'YayBoost Pro|Unlimited sites, billed yearly|$499|$499.00|$200 less than your cart.|$299 /year'],
    ['?item=yaymail', 'YayMail Pro|1 site, billed yearly|$99|$99.00|Only $200 more.|$299 /year'],
    ['?item=yaycheckout&plan=1', 'YayCheckout Pro|5 sites, billed yearly|$199|$199.00|Only $100 more.|$299 /year'],
    ['?item=yayreviews', 'YayReviews Pro|1 site, billed yearly|$99|$99.00|Only $200 more.|$299 /year'],
    ['?item=yayswatches&plan=1', 'YaySwatches Pro|5 sites, billed yearly|$199|$199.00|Only $100 more.|$299 /year'],
    ['?item=yaymagic&plan=1', 'YayMagic Pro|5 sites, billed yearly|$139|$139.00|Only $160 more.|$299 /year'],
    ['?item=yayextra&plan=1', 'YayExtra Pro|5 sites, billed yearly|$199|$199.00|Only $100 more.|$299 /year'],
    ['?item=yaycurrency&plan=1', 'YayCurrency Pro|5 sites, billed yearly|$199|$199.00|Only $100 more.|$299 /year'],
    ['?item=yay-bulk-order&plan=1', 'Yay Bulk Order Pro|5 sites, billed yearly|$139|$139.00|Only $160 more.|$299 /year'],
    ['?item=yaywholesale&plan=1', 'Yay Wholesale B2B Pro|5 sites, billed yearly|$199|$199.00|Only $100 more.|$299 /year'],
    ['?item=yaysmtp', 'YaySMTP Pro|1 site, billed yearly|$49|$49.00|Only $250 more.|$299 /year'],
    ['?item=yaymatik&plan=1', 'YayMatik Pro|5 sites, billed yearly|$139|$139.00|Only $160 more.|$299 /year'],
    ['?item=yaymatik&plan=2&period=lifetime', 'YayMatik Pro|Unlimited sites, pay once|$799|$799.00|Only $200 more.|$999 once'],
    ['?item=yaypricing&plan=2&period=lifetime', 'YayPricing Pro|Unlimited sites, pay once|$999|$999.00|Same price as your cart.|$999 once'],
    ['?item=all-access&period=lifetime', 'All Access|14 plugins, 25 sites, pay once|$999|$999.00|none|none'],
    ['?item=constructor&plan=9', 'YayPricing Pro|5 sites, billed yearly|$199|$199.00|Only $100 more.|$299 /year'],
  ]) {
    const h = await open(browser, PAGE, { hash: query });
    const got = await h.page.evaluate(() => {
      const t = (s) => document.querySelector(s).textContent.replace(/\s+/g, ' ').trim();
      const bump = !document.querySelector('[data-bump]').hidden;
      return [t('[data-item-name]'), t('[data-item-meta]'), t('[data-item-price]'), t('[data-total]'), bump ? t('[data-bump-note]') : 'none', bump ? t('.bump__price') : 'none'].join('|');
    });
    await close(h);
    if (got !== want) bad.push(`${query || '(none)'}: ${got}`);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await check('the buy button of a product page carries the plan to the cart, and the order to the thank-you page', async () => {
  const h = await open(browser, 'yayboost');
  await h.page.click('[data-billing="lifetime"]');
  await h.page.click('.tier >> nth=1');
  await h.page.click('[data-buy] >> nth=0');
  await h.page.waitForURL(/checkout\.html/);
  const cart = `${await text(h, '[data-item-name]')}, ${await text(h, '[data-item-meta]')}, ${await text(h, '[data-total]')}`;
  await fillCard(h);
  await h.page.click('[data-pay-card]');
  await h.page.waitForURL(/thank-you\.html/);
  const order = `${await text(h, '#order-name')}, ${await text(h, '[data-order-terms]')}, ${await text(h, '[data-order-total]')}, discount ${await shown(h, '[data-order-discount]')}`;
  await close(h);
  expect(cart === 'YayBoost Pro, 5 sites, pay once, $499.00', `cart: ${cart}`);
  expect(order === 'YayBoost Pro, 5 sites, yours for life, $499.00, discount false', `order: ${order}`);
});

await check('a coupon: the link opens the field and focuses it, a wrong code is explained and tied to the field, the right one applies 30% and can be removed', async () => {
  const h = await open(browser, PAGE);
  expect(!(await shown(h, '.coupon__form')) && await h.page.getAttribute('[data-coupon-toggle]', 'aria-expanded') === 'false', 'the coupon field is open before it is asked for');
  await h.page.click('[data-coupon-toggle]');
  expect(await shown(h, '.coupon__form') && /input/.test(await focused(h)), `after opening, focus is on "${await focused(h)}"`);
  await h.page.keyboard.type('nope');
  await h.page.keyboard.press('Enter');
  const wrong = { error: await shown(h, '[data-coupon-error]'), invalid: await h.page.getAttribute('[data-coupon-field]', 'aria-invalid'), tied: await h.page.getAttribute('[data-coupon-field]', 'aria-describedby'), said: await said(h), total: await text(h, '[data-total]') };
  expect(wrong.error && wrong.invalid === 'true' && wrong.tied === 'coupon-error' && /isn't valid/.test(wrong.said) && wrong.total === '$199.00', `wrong code: shown ${wrong.error}, aria-invalid ${wrong.invalid}, described by ${wrong.tied}, announced "${wrong.said}"`);
  await h.page.fill('[data-coupon-field]', ' sunny30 ');
  expect(!(await shown(h, '[data-coupon-error]')) && !(await h.page.getAttribute('[data-coupon-field]', 'aria-invalid')), 'typing again does not clear the complaint');
  await h.page.keyboard.press('Enter');
  const ok = { applied: await shown(h, '[data-coupon-applied]'), sub: await text(h, '[data-subtotal]'), disc: await text(h, '[data-discount]'), total: await text(h, '[data-total]'), pay: await text(h, '[data-pay-label]'), focus: await focused(h), said: await said(h), banner: await shown(h, '[data-auto-applied]') };
  expect(ok.applied && ok.sub === '$199.00' && ok.disc === '−$59.70' && ok.total === '$139.30' && ok.pay === 'Pay $139.30', `applied ${ok.applied}: ${ok.sub} ${ok.disc} ${ok.total} "${ok.pay}"`);
  expect(/coupon__remove/.test(ok.focus) && /SUNNY30 applied/.test(ok.said) && !ok.banner, `focus on "${ok.focus}", announced "${ok.said}", offer banner ${ok.banner}`);
  await h.page.keyboard.press('Enter');
  const gone = { total: await text(h, '[data-total]'), rows: await shown(h, '[data-row-discount]'), focus: await focused(h), form: await shown(h, '.coupon__form'), value: await h.page.inputValue('[data-coupon-field]') };
  await close(h);
  expect(gone.total === '$199.00' && !gone.rows && gone.form && /input/.test(gone.focus) && gone.value === '', `after Remove: total ${gone.total}, discount row ${gone.rows}, focus "${gone.focus}", field "${gone.value}"`);
});

await check('a campaign link applies its code on arrival, with the offer banner; an unknown code in the address does nothing', async () => {
  const h = await open(browser, PAGE, { hash: '?coupon=sunny30' });
  const a = { banner: await shown(h, '[data-auto-applied]'), total: await text(h, '[data-total]'), entry: await shown(h, '[data-coupon-toggle]') };
  await close(h);
  const g = await open(browser, PAGE, { hash: '?coupon=FREE100' });
  const b = { banner: await shown(g, '[data-auto-applied]'), total: await text(g, '[data-total]') };
  await close(g);
  expect(a.banner && a.total === '$139.30' && !a.entry, `SUNNY30: banner ${a.banner}, total ${a.total}`);
  expect(!b.banner && b.total === '$199.00', `FREE100: banner ${b.banner}, total ${b.total}`);
});

await check('removing the cart line shows the empty cart and moves focus to "Undo remove"; undoing brings the order back and focus with it', async () => {
  const h = await open(browser, PAGE);
  await h.page.focus('[data-remove-item]');
  await h.page.keyboard.press('Enter');
  const a = { empty: await shown(h, '[data-cart-empty]'), body: await shown(h, '[data-order-body]'), count: await text(h, '[data-summary-count]'), focus: await focused(h), said: await said(h) };
  await h.page.keyboard.press('Enter');
  const b = { empty: await shown(h, '[data-cart-empty]'), pay: await shown(h, '[data-pay-card]'), count: await text(h, '[data-summary-count]'), focus: await focused(h) };
  await close(h);
  expect(a.empty && !a.body && a.count === '0 items' && /btn--tertiary/.test(a.focus) && /removed/.test(a.said), `removed: empty ${a.empty}, order ${a.body}, "${a.count}", focus "${a.focus}", announced "${a.said}"`);
  expect(!b.empty && b.pay && b.count === '1 item' && /summary__remove/.test(b.focus), `undone: empty ${b.empty}, pay ${b.pay}, "${b.count}", focus "${b.focus}"`);
});

// ---------------------------------------------------------------------------
group('Checkout: the form');

await check('Pay with empty or malformed fields stays on the page, explains each one under itself, and puts focus on the first', async () => {
  const h = await open(browser, PAGE);
  await h.page.fill('#b-last', '  ');
  await h.page.fill('#cc-exp', '0020');
  await h.page.click('[data-pay-card]');
  await h.page.waitForTimeout(150);
  const m = await h.page.evaluate(() => Object.fromEntries(['b-first', 'b-last', 'cc-number', 'cc-exp', 'cc-csc'].map((id) => { const f = document.getElementById(id), e = document.getElementById(id + '-error'); return [id, { invalid: f.getAttribute('aria-invalid'), tied: f.getAttribute('aria-describedby') === e.id, msg: e.hidden ? '' : e.textContent, below: e.hidden || e.getBoundingClientRect().top >= f.getBoundingClientRect().bottom }]; })));
  const where = { url: h.page.url(), focus: await focused(h) };
  await h.page.keyboard.type('N');
  const after = await h.page.evaluate(() => [document.getElementById('b-last').getAttribute('aria-invalid'), document.getElementById('b-last-error').hidden, document.getElementById('cc-number').getAttribute('aria-invalid')]);
  await close(h);
  expect(/checkout\.html/.test(where.url), `left the page for ${where.url}`);
  expect(!m['b-first'].invalid && !m['b-first'].msg, 'a filled-in first name was flagged');
  for (const id of ['b-last', 'cc-number', 'cc-exp', 'cc-csc']) expect(m[id].invalid === 'true' && m[id].tied && m[id].msg.length > 5 && m[id].below, `${id}: aria-invalid ${m[id].invalid}, tied ${m[id].tied}, message "${m[id].msg}"`);
  expect(/MM/.test(m['cc-exp'].msg) && /card number/.test(m['cc-number'].msg), `messages: "${m['cc-exp'].msg}", "${m['cc-number'].msg}"`);
  expect(where.focus === '#b-last', `focus went to ${where.focus}`);
  expect(after[0] === null && after[1] === true && after[2] === 'true', 'a complaint is not cleared by typing in its own field, or is cleared by typing in another');
});

await check('a complete form goes through to the thank-you page with nothing typed in the address, by the button or by Enter in a field', async () => {
  for (const how of ['button', 'enter']) {
    const h = await open(browser, PAGE);
    await fillCard(h);
    if (how === 'button') await h.page.click('[data-pay-card]'); else { await h.page.focus('#cc-csc'); await h.page.keyboard.press('Enter'); }
    await h.page.waitForURL(/thank-you\.html/, { timeout: 5000 }).catch(() => {});
    const url = h.page.url();
    await close(h);
    expect(/thank-you\.html$/.test(url), `${how}: ended at ${url.split('/').pop()}`);
  }
  const named = await (async () => { const h = await open(browser, PAGE); const n = await h.page.evaluate(() => [...document.querySelectorAll('.checkout input, .checkout select')].filter((e) => e.name).length); await close(h); return n; })();
  expect(named === 0, `${named} fields carry a name and would travel in the address without script`);
});

await check('with PayPal chosen the card fields are not asked for, and a card complaint already showing is withdrawn', async () => {
  const h = await open(browser, PAGE);
  await h.page.click('[data-pay-card]');
  await h.page.click('[data-pay="paypal"]');
  const stale = await h.page.evaluate(() => document.getElementById('cc-number').getAttribute('aria-invalid'));
  await h.page.click('[data-pay-paypal]');
  await h.page.waitForURL(/thank-you\.html/, { timeout: 5000 }).catch(() => {});
  const url = h.page.url();
  await close(h);
  expect(stale === null, 'the card number is still marked invalid after switching to PayPal');
  expect(/thank-you\.html$/.test(url), `PayPal with empty card fields ended at ${url.split('/').pop()}`);
});

await check('the card fields ask a phone for its number pad, name themselves for autofill, and write their own spaces and slash', async () => {
  const h = await open(browser, PAGE);
  const attrs = await h.page.evaluate(() => Object.fromEntries(['cc-number', 'cc-exp', 'cc-csc', 'b-first', 'b-last', 'b-country'].map((id) => { const e = document.getElementById(id); return [id, `${e.getAttribute('inputmode') || ''}|${e.getAttribute('autocomplete')}|${e.labels.length}`]; })));
  const type = async (sel, keys) => { await h.page.fill(sel, ''); await h.page.click(sel); await h.page.keyboard.type(keys); return h.page.inputValue(sel); };
  const v = { visa: await type('#cc-number', '4242424242424242'), amex: await type('#cc-number', '378282246310005'), long: await type('#cc-number', '12345678901234567890123') };
  await type('#cc-number', '42424242');
  await h.page.evaluate(() => document.getElementById('cc-number').setSelectionRange(2, 2));
  await h.page.keyboard.type('9');
  v.mid = `${await h.page.inputValue('#cc-number')}@${await h.page.evaluate(() => document.getElementById('cc-number').selectionStart)}`;
  v.exp = await type('#cc-exp', '1228'); v.exp5 = await type('#cc-exp', '5'); v.exp13 = await type('#cc-exp', '13'); v.extra = await type('#cc-exp', '12281');
  await h.page.keyboard.press('Backspace'); await h.page.keyboard.press('Backspace'); v.del = await h.page.inputValue('#cc-exp');
  await h.page.fill('#cc-exp', '08/2028'); v.filled = await h.page.inputValue('#cc-exp');
  await h.page.fill('#cc-exp', '8/28'); v.short = await h.page.inputValue('#cc-exp');
  v.cvc = await type('#cc-csc', '12a3456');
  await close(h);
  expect(attrs['cc-number'] === 'numeric|cc-number|1' && attrs['cc-exp'] === 'numeric|cc-exp|1' && attrs['cc-csc'] === 'numeric|cc-csc|1', `card fields: ${JSON.stringify(attrs)}`);
  expect(attrs['b-first'] === '|given-name|1' && attrs['b-last'] === '|family-name|1' && attrs['b-country'] === '|country-name|1', `billing fields: ${JSON.stringify(attrs)}`);
  expect(v.visa === '4242 4242 4242 4242' && v.amex === '3782 822463 10005' && v.long === '1234 5678 9012 3456 789', `numbers: "${v.visa}", "${v.amex}", "${v.long}"`);
  expect(v.mid === '4294 2424 2@3', `editing in the middle: ${v.mid}`);
  expect(v.exp === '12 / 28' && v.exp5 === '05 / ' && v.exp13 === '01 / 3' && v.extra === '12 / 28' && v.del === '12', `expiry typed: "${v.exp}", "${v.exp5}", "${v.exp13}", "${v.extra}", after two backspaces "${v.del}"`);
  expect(v.filled === '08 / 28' && v.short === '08 / 28' && v.cvc === '1234', `filled in: "${v.filled}", "${v.short}"; CVC "${v.cvc}"`);
});

await check('the card fields are empty by the time the page is left for the thank-you page', async () => {
  const h = await open(browser, PAGE);
  await fillCard(h);
  await h.page.evaluate(() => window.addEventListener('pagehide', () => sessionStorage.setItem('left-behind', ['cc-number', 'cc-exp', 'cc-csc'].map((id) => document.getElementById(id).value).join(''))));
  await h.page.click('[data-pay-card]');
  await h.page.waitForURL(/thank-you\.html/, { timeout: 5000 }).catch(() => {});
  const left = await h.page.evaluate(() => sessionStorage.getItem('left-behind'));
  await close(h);
  expect(left === '', `left in the fields: "${left}"`);
});

// ---------------------------------------------------------------------------
group('Checkout: without script, and in forced colours');

await check('with JavaScript off the controls that need it are left out, what remains reads in full, and the browser holds the order while a field is empty', async () => {
  for (const width of [393, 1440]) {
    const h = await open(browser, PAGE, { width, js: false });
    const m = await h.page.evaluate(() => {
      const on = (s) => { const e = document.querySelector(s); return !!e && e.getBoundingClientRect().height > 0; };
      const f = document.getElementById('checkout-form');
      return { dead: ['.paytabs', '.bump', '.coupon', '.summary__remove'].filter(on), alive: ['.payfields', '.totals', '[data-pay-card]', '.summary__line', '.guarantee', 'h1'].filter((s) => !on(s)), held: !f.noValidate && !f.checkValidity(), button: document.querySelector('[data-pay-card]').form === f, note: document.querySelector('[data-bump-note]').textContent.length };
    });
    await close(h);
    expect(m.dead.length === 0, `${width}px: shown although nothing can work them: ${m.dead.join(', ')}`);
    expect(m.alive.length === 0, `${width}px: missing: ${m.alive.join(', ')}`);
    expect(m.held && m.button, `${width}px: an empty card number is not held back (${m.held}), or the pay button is not the form's (${m.button})`);
  }
});

await check('in forced colours the chosen tab keeps its tick, a ticked upgrade shows a tick and an unticked one does not, and the PayPal button keeps an edge', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, forcedColors: 'active' });
  await context.route(/^https?:\/\//, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(SITE, `${PAGE}.html`)).href, { waitUntil: 'load' });
  const read = () => page.evaluate(() => {
    const cs = (s) => getComputedStyle(document.querySelector(s));
    const tick = document.querySelector('.bump__box svg'), box = cs('.bump__box');
    return { badge: cs('.paytab.is-active .paytab__check').backgroundColor !== cs('.paytab.is-active').backgroundColor, tickSeen: getComputedStyle(tick).visibility === 'visible' && getComputedStyle(tick).color !== box.backgroundColor, tickHidden: getComputedStyle(tick).visibility === 'hidden' };
  });
  const before = await read();
  await page.click('[data-bump]');
  await page.click('[data-pay="paypal"]');
  const after = await read();
  const edge = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.pay__paypal')).borderTopWidth));
  await page.focus('#b-first');
  const ring = await page.evaluate(() => getComputedStyle(document.getElementById('b-first')).outlineStyle);
  await context.close();
  expect(before.badge && after.badge, 'the chosen tab\'s tick has the same colour as the tab');
  expect(before.tickHidden && after.tickSeen, `unticked box hides its tick: ${before.tickHidden}; ticked box shows it: ${after.tickSeen}`);
  expect(edge >= 1 && ring === 'solid', `PayPal button edge ${edge}px, focused field outline ${ring}`);
});

await check('the page has one outline: an h1, a heading per step and for the summary, every field labelled, and a status region for what changes', async () => {
  const h = await open(browser, PAGE);
  const m = await h.page.evaluate(() => ({ h2: [...document.querySelectorAll('.checkout h2')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()), unlabelled: [...document.querySelectorAll('.checkout input, .checkout select')].filter((e) => !e.labels.length && !e.getAttribute('aria-label')).length, status: document.querySelector('.checkout [role="status"]') ? 1 : 0, aside: document.querySelector('.summary').getAttribute('aria-labelledby'), stars: document.querySelector('.proof .stars').getAttribute('aria-label'), alts: [...document.querySelectorAll('.checkout img')].filter((i) => !i.alt).length }));
  await close(h);
  expect(m.h2.join('|') === '1 Your account|2 Billing details|3 Payment|Order summary', `headings: ${m.h2.join(' | ')}`);
  expect(m.unlabelled === 0 && m.status === 1 && m.aside === 'summary-title' && /5 out of 5/.test(m.stars || '') && m.alts === 0, `unlabelled fields ${m.unlabelled}, status region ${m.status}, summary labelled by ${m.aside}, stars "${m.stars}", images without alt ${m.alts}`);
});

group('Checkout: after review');

await check('on a phone held sideways every field is 16px and 44px tall, and the emptied cart offers two 44px buttons on a phone', async () => {
  const h = await open(browser, PAGE, { width: 852, height: 393, touch: true });
  const got = await h.page.evaluate(() => [...document.querySelectorAll('.checkout .input, .checkout .select')].filter((e) => e.getBoundingClientRect().height).map((e) => ({ id: e.id, h: e.getBoundingClientRect().height, f: parseFloat(getComputedStyle(e).fontSize) })));
  await h.context.close();
  expect(got.length >= 6 && got.every((g) => g.f >= 16 && g.h >= 44), got.filter((g) => g.f < 16 || g.h < 44).map((g) => `${g.id} ${g.h}px/${g.f}px`).join(' ; ') || `${got.length} fields`);
  const p = await open(browser, PAGE, { width: 393 });
  await p.page.click('.summary__remove');
  await p.page.waitForTimeout(300);
  const btns = await p.page.evaluate(() => [...document.querySelectorAll('.summary__empty .btn')].map((b) => b.getBoundingClientRect()).map((r) => ({ h: r.height, w: Math.round(r.width) })));
  await p.context.close();
  expect(btns.length === 2 && btns.every((b) => b.h >= 44) && Math.abs(btns[0].w - btns[1].w) <= 1, JSON.stringify(btns));
});

await check('an expiry in the past is refused, a four-digit year typed by hand is read as that year, and Enter with an emptied cart places no order', async () => {
  const h = await open(browser, PAGE);
  await h.page.fill('#cc-number', '4242 4242 4242 4242');
  await h.page.fill('#cc-csc', '123');
  await h.page.fill('#cc-exp', '01 / 20');
  await h.page.click('[data-pay-card]');
  await h.page.waitForTimeout(150);
  const past = await h.page.evaluate(() => document.getElementById('cc-exp-error').textContent);
  expect(/expired/i.test(past) && /checkout\.html/.test(h.page.url()), `01 / 20 gave "${past}" at ${h.page.url()}`);
  await h.page.fill('#cc-exp', '');
  await h.page.click('#cc-exp');
  await h.page.keyboard.type('12/2040');
  const typed = await h.page.inputValue('#cc-exp');
  expect(typed === '12 / 40', `typing 12/2040 left "${typed}"`);
  await h.page.click('.summary__remove');
  await h.page.waitForTimeout(200);
  await h.page.focus('#b-first');
  await h.page.keyboard.press('Enter');
  await h.page.waitForTimeout(300);
  const where = { url: h.page.url(), focus: await h.page.evaluate(() => document.activeElement.hasAttribute('data-restore-cart')) };
  await h.context.close();
  expect(/checkout\.html/.test(where.url) && where.focus, `Enter with an empty cart went to ${where.url}, focus on Undo: ${where.focus}`);
});

await browser.close();
process.exit(report());
