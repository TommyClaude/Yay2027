#!/usr/bin/env node
// Checks for the Contact page (docs/contact.html).
//
//   node build.mjs && node tests/pages/contact.test.mjs
//
// Like the shared suite, these drive the built page in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import { launch, open, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const PAGE = 'contact';
const browser = await launch();
const close = (h) => h.context.close();

group('Contact');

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

// ---- the form ----------------------------------------------------------

const submit = '[data-contact-form] button[type="submit"]';
const state = (page) => page.evaluate(() => {
  const email = document.querySelector('#c-email');
  const note = document.querySelector('#c-email-error');
  return {
    formHidden: document.querySelector('[data-contact-form]').hidden,
    sentHidden: document.querySelector('[data-contact-sent]').hidden,
    invalid: email.getAttribute('aria-invalid'),
    describedBy: email.getAttribute('aria-describedby'),
    noteShown: !note.hidden && note.getBoundingClientRect().height > 0,
    noteText: note.textContent,
    focus: document.activeElement.id || document.activeElement.tagName,
  };
});

await check('the email address is written in by script and is not in the page source', async () => {
  const { readFileSync } = await import('node:fs');
  const { SITE } = await import('../lib.mjs');
  const source = readFileSync(`${SITE}/contact.html`, 'utf8');
  expect(!/hi@yaycommerce\.com/.test(source) && !/mailto:/.test(source), 'the address is in contact.html');
  const h = await open(browser, PAGE, { width: 1440 });
  const link = await h.page.evaluate(() => { const a = document.querySelector('[data-contact-email]'); return { text: a.textContent, href: a.getAttribute('href') }; });
  expect(link.text === 'hi@yaycommerce.com' && link.href === 'mailto:hi@yaycommerce.com', JSON.stringify(link));
  expect(h.errors.length === 0, h.errors.join(' ; '));
  await close(h);
});

await check('sending without an email address keeps the form, says what is missing next to the field and puts focus in it', async () => {
  const h = await open(browser, PAGE, { width: 393 });
  await h.page.fill('#c-msg', 'An idea');
  await h.page.tap(submit);
  const s = await state(h.page);
  expect(!s.formHidden && s.sentHidden, 'the form was sent without an address');
  expect(s.invalid === 'true' && s.describedBy === 'c-email-error', `aria-invalid ${s.invalid}, described by ${s.describedBy}`);
  expect(s.noteShown && /email address/i.test(s.noteText), `message: "${s.noteText}"`);
  expect(s.focus === 'c-email', `focus is on ${s.focus}`);
  expect(await h.page.inputValue('#c-msg') === 'An idea', 'the message typed so far was lost');
  await close(h);
});

await check('an address without a domain ending is refused, and the complaint goes as soon as the field is edited', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  for (const bad of ['maria', 'maria@store', 'maria @store.com']) {
    await h.page.fill('#c-email', bad);
    await h.page.click(submit);
    const s = await state(h.page);
    expect(!s.formHidden && s.invalid === 'true' && s.noteShown, `"${bad}" was accepted`);
  }
  await h.page.type('#c-email', 'x');
  const s = await state(h.page);
  expect(s.invalid === null && !s.noteShown && s.describedBy === null, 'the message stayed after the field was edited');
  await close(h);
});

await check('a valid address sends: the confirmation replaces the form and takes focus, at desktop and on a phone', async () => {
  for (const width of [1440, 393]) {
    const h = await open(browser, PAGE, { width });
    await h.page.fill('#c-email', 'maria@store.com');
    await h.page.focus('#c-email');
    await h.page.keyboard.press('Enter');          // Enter in a field sends, as in any form
    const s = await state(h.page);
    expect(s.formHidden && !s.sentHidden, `${width}px: the confirmation did not appear`);
    expect(s.focus === 'c-sent-title', `${width}px: focus is on ${s.focus}`);
    const seen = await h.page.evaluate(() => { const b = document.querySelector('#c-sent-title').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; });
    expect(seen, `${width}px: the confirmation is off screen`);
    await close(h);
  }
});

await check('"Send another message" brings back an empty form with focus in its first field', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  await h.page.fill('#c-name', 'Maria');
  await h.page.fill('#c-email', 'maria@store.com');
  await h.page.click(submit);
  await h.page.keyboard.press('Tab');              // from the confirmation's title to its one button
  await h.page.keyboard.press('Enter');
  const s = await state(h.page);
  expect(!s.formHidden && s.sentHidden, 'the form did not come back');
  expect(s.focus === 'c-name', `focus is on ${s.focus}`);
  expect(await h.page.inputValue('#c-name') === '' && await h.page.inputValue('#c-email') === '', 'the fields kept the last message');
  await close(h);
});

await check('a page restored by the Back button shows the form, not the confirmation of a message sent earlier', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  await h.page.fill('#c-email', 'maria@store.com');
  await h.page.click(submit);
  await h.page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  const s = await state(h.page);
  expect(!s.formHidden && s.sentHidden, 'the confirmation is still showing');
  expect(await h.page.inputValue('#c-email') === '', 'the field kept the address');
  await close(h);
});

await check('without script the email line, which has no address to show, gives way to a note that the form needs JavaScript', async () => {
  const h = await open(browser, PAGE, { width: 1440, js: false });
  const r = await h.page.evaluate(() => {
    const shown = (sel) => { const el = document.querySelector(sel); return !!el && el.getBoundingClientRect().height > 0; };
    return { mail: shown('.contact-form__mail'), note: shown('.contact-form__noscript'), form: shown('[data-contact-form]'), sent: shown('[data-contact-sent]') };
  });
  expect(!r.mail && r.note && r.form && !r.sent, JSON.stringify(r));
  await close(h);
  const on = await open(browser, PAGE, { width: 1440 });
  const note = await on.page.evaluate(() => document.querySelector('.contact-form__noscript').getBoundingClientRect().height);
  expect(note === 0, 'the note shows with script running');
  await close(on);
});

await check('on a phone every field has 16px text and a 44px height, the email field asks for the email keyboard, and the links under the button have 44px targets', async () => {
  const h = await open(browser, PAGE, { width: 393 });
  const r = await h.page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('[data-contact-form] .input, [data-contact-form] .textarea')) {
      const c = getComputedStyle(el), b = el.getBoundingClientRect();
      if (parseFloat(c.fontSize) < 16) bad.push(`${el.id} text ${c.fontSize}`);
      if (b.height < 44) bad.push(`${el.id} ${b.height}px tall`);
    }
    const email = document.querySelector('#c-email');
    if (email.type !== 'email' || email.autocomplete !== 'email' || email.inputMode !== 'email') bad.push('email field type/autocomplete/inputmode');
    if (document.querySelector('#c-name').autocomplete !== 'name') bad.push('name field autocomplete');
    for (const a of document.querySelectorAll('.contact-form__mail a, .contact-form__redirect a')) {
      const b = a.getBoundingClientRect();
      const top = document.elementFromPoint(b.left + b.width / 2, b.top - 10), bottom = document.elementFromPoint(b.left + b.width / 2, b.bottom + 10);
      if (top !== a && bottom !== a) bad.push(`"${a.textContent}" target is ${b.height}px`);
      if (parseFloat(getComputedStyle(a, '::after').height) < 44) bad.push(`"${a.textContent}" target ${getComputedStyle(a, '::after').height}`);
    }
    const again = document.querySelector('[data-contact-again]');
    document.querySelector('[data-contact-sent]').hidden = false;
    if (again.getBoundingClientRect().height < 44) bad.push(`Send another message ${again.getBoundingClientRect().height}px`);
    return bad;
  });
  expect(r.length === 0, r.join(' ; '));
  await close(h);
});

// ---- layout --------------------------------------------------------------

await check('at 1280px and up the photograph keeps the 4:4.5 box of the design beside the form', async () => {
  const h = await open(browser, PAGE, { width: 1440 });
  const r = await h.page.evaluate(() => {
    const p = document.querySelector('.contact__photo').getBoundingClientRect(), f = document.querySelector('.contact-form').getBoundingClientRect();
    return { ratio: p.width / p.height, beside: p.right < f.left, w: p.width };
  });
  expect(Math.abs(r.ratio - 4 / 4.5) < 0.005 && r.beside && Math.abs(r.w - 476.1) < 1, JSON.stringify(r));
  await close(h);
});

await check('from 320px to 1300px nothing in a card pokes out of it, the number cards in a row are the same width, no button or number wraps, and the headline is at most two lines with "right choice!" in one piece', async () => {
  const bad = [];
  for (const [from, to] of [[320, 1020], [1030, 1300]]) {
    const h = await open(browser, PAGE, { width: from });
    for (let width = from; width <= to; width += 10) {
      await h.page.setViewportSize({ width, height: 900 });
      const found = await h.page.evaluate(() => {
        const out = [];
        const lines = (el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size; };
        for (const card of document.querySelectorAll('.stat-card, .contact-form')) {
          const c = card.getBoundingClientRect(), pad = parseFloat(getComputedStyle(card).paddingRight);
          for (const el of card.querySelectorAll('*')) {
            const b = el.getBoundingClientRect();
            if (b.width && (b.right > c.right - pad + 0.5 || b.left < c.left + pad - 0.5)) { out.push(`${el.className || el.tagName} leaves its card`); break; }
          }
        }
        for (const el of document.querySelectorAll('main .btn, .stat-card__value, .field-label, .statement .eyebrow')) {
          if (el.getBoundingClientRect().height && lines(el) > 1) out.push(`"${el.textContent.trim()}" wraps`);
        }
        // A card whose contents cannot shrink takes width from its neighbour.
        const cards = [...document.querySelectorAll('.stat-card')].map((c) => c.getBoundingClientRect());
        for (let i = 1; i < cards.length; i++) {
          if (Math.abs(cards[i].top - cards[i - 1].top) < 1 && Math.abs(cards[i].width - cards[i - 1].width) > 1) out.push(`number cards ${Math.round(cards[i - 1].width)}px and ${Math.round(cards[i].width)}px wide in one row`);
        }
        const tiles = [...document.querySelectorAll('.stat-card__icons .ptile')].map((t) => t.getBoundingClientRect());
        if (tiles.some((t) => Math.abs(t.width - t.height) > 0.5 || t.width < 20)) out.push('a plugin icon is squashed');
        const h1 = document.querySelector('.contact-hero h1');
        const words = [];
        const walk = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          for (const m of n.textContent.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); words.push(Math.round(r.getBoundingClientRect().top)); }
        }
        const rows = [...new Set(words)];
        if (rows.length > 2) out.push(`headline on ${rows.length} lines`);
        const mark = document.querySelector('.contact-hero__mark').getClientRects().length;
        if (mark > 1) out.push('"right choice!" breaks under its underline');
        return out;
      });
      if (found.length) bad.push(`${width}px: ${found[0]}`);
    }
    await close(h);
  }
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('where the page is one column the form comes before the photograph, and on a phone the gutters are 16px', async () => {
  const bad = [];
  for (const width of [320, 393, 620, 768, 860]) {
    const h = await open(browser, PAGE, { width });
    const r = await h.page.evaluate(() => {
      const f = document.querySelector('.contact-form').getBoundingClientRect(), p = document.querySelector('.contact__photo').getBoundingClientRect();
      return { formFirst: f.bottom <= p.top, left: f.left, right: innerWidth - f.right, photo: p.height };
    });
    if (!r.formFirst) bad.push(`${width}px: the photograph is above the form`);
    if (width <= 620 && (Math.abs(r.left - 16) > 0.5 || Math.abs(r.right - 16) > 0.5)) bad.push(`${width}px: gutters ${r.left}/${r.right}`);
    if (r.photo > 0.6 * 900) bad.push(`${width}px: the photograph is ${Math.round(r.photo)}px tall`);
    await close(h);
  }
  expect(bad.length === 0, bad.join(' ; '));
});

await check('on a phone the form, from its heading to the Send button, is no taller than 520px, so it fits the screen with the browser bars showing', async () => {
  const h = await open(browser, PAGE, { width: 393, height: 852 });
  const r = await h.page.evaluate(() => document.querySelector('[data-contact-form] button[type="submit"]').getBoundingClientRect().bottom - document.querySelector('#c-title').getBoundingClientRect().top);
  expect(r <= 520, `heading to button is ${Math.round(r)}px`);
  await close(h);
});

await check('with script off there is no Send button to press, only the note and the address to write to', async () => {
  const h = await open(browser, PAGE, { js: false });
  const got = await h.page.evaluate(() => ({ send: document.querySelector('.contact-form button[type="submit"]').getBoundingClientRect().height, note: document.querySelector('.contact-form__noscript').getBoundingClientRect().height }));
  await h.context.close();
  expect(got.send === 0 && got.note > 0, JSON.stringify(got));
});

await browser.close();
process.exit(report());
