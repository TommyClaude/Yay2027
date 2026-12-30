#!/usr/bin/env node
// Checks for the All Access section of Home (docs/index.html): the icons that
// run behind the card. The rest of Home is covered by the shared suite.
//
//   node build.mjs && node tests/pages/home.test.mjs
//
// Exit code is the number of failed checks.

import { launch, open, group, check, expect, report } from '../lib.mjs';

const browser = await launch();
const close = (h) => h.context.close();
const show = (h) => h.page.locator('.access').scrollIntoViewIfNeeded();

// An icon of the colored half that is wholly on show, with its middle.
const freeIcon = () => {
  const belt = document.querySelector('.access__belt').getBoundingClientRect();
  const card = document.querySelector('.access__card').getBoundingClientRect();
  for (const el of document.querySelectorAll('.access__half:not(.access__half--pale) .access__tile')) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const clear = innerWidth <= 620 ? r.top > card.bottom && r.bottom < belt.bottom - 20 : r.left > card.right && r.right < belt.right - 90;
    if (clear && document.elementFromPoint(x, y) === el) return { x, y, name: el.dataset.name };
  }
  return null;
};
const tip = () => {
  const t = document.querySelector('.access__tip'), r = t.getBoundingClientRect(), s = document.querySelector('.access').getBoundingClientRect();
  return { shown: !t.hidden, text: t.textContent, inside: r.left >= s.left && r.right <= s.right && r.top >= s.top, bottom: r.bottom };
};
const place = () => document.querySelector('.access__half--pale .access__row').getBoundingClientRect().toJSON();

group('Home: All Access');

await check('twelve plugins, each named once, and a pale copy of each', async () => {
  const h = await open(browser, 'index');
  const r = await h.page.evaluate(() => {
    const names = (sel) => [...new Set([...document.querySelectorAll(sel)].map((el) => el.dataset.name))].sort().join();
    return { full: names('.access__half:not(.access__half--pale) .access__tile'), pale: names('.access__half--pale .access__tile') };
  });
  await close(h);
  expect(r.full.split(',').length === 12, `${r.full.split(',').length} names`);
  expect(r.full === r.pale, 'the two halves differ');
});

for (const width of [1920, 1440, 1024, 768, 621, 620, 390, 320]) {
  await check(`${width}px: the rows fill the belt from start to end, halves in step, nothing wider than the page`, async () => {
    const h = await open(browser, 'index', { width });
    await show(h);
    const r = await h.page.evaluate(() => {
      const out = [];
      const belt = document.querySelector('.access__belt').getBoundingClientRect();
      const down = innerWidth <= 620;
      for (const when of [0, .5, .999]) {
        const at = [];
        for (const a of document.getAnimations()) if (a.animationName === 'access-run') { a.pause(); a.currentTime = when * a.effect.getTiming().duration; }
        for (const row of document.querySelectorAll('.access__row')) {
          const b = row.getBoundingClientRect(), last = row.lastElementChild.getBoundingClientRect(), first = row.firstElementChild.getBoundingClientRect();
          at.push(Math.round(down ? b.top : b.left));
          if (down ? first.top > belt.top + 1 || last.bottom < belt.bottom - 40 : first.left > belt.left + 1 || last.right < belt.right - 1) out.push(`a gap at ${when}`);
        }
        if (at[0] !== at[2] || at[1] !== at[3]) out.push(`the halves are apart at ${when}: ${at}`);
      }
      const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (over > 0) out.push(`page ${over}px too wide`);
      const lines = Math.round(document.querySelector('.access__price').getBoundingClientRect().height);
      const card = document.querySelector('.access__card');
      if (card.scrollWidth > card.clientWidth || card.scrollHeight > card.clientHeight) out.push(`the card overflows (${lines}px price)`);
      return out;
    });
    await close(h);
    expect(r.length === 0, r.join(' ; '));
  });
}

await check('mouse: the rows stop and the icon is named, then run on', async () => {
  const h = await open(browser, 'index');
  await show(h);
  const a = await h.page.evaluate(place); await h.page.waitForTimeout(400); const b = await h.page.evaluate(place);
  expect(b.left > a.left, 'the rows do not move');
  let icon = await h.page.evaluate(freeIcon);
  await h.page.mouse.move(icon.x, icon.y);
  await h.page.waitForTimeout(150);
  icon = await h.page.evaluate(({ x, y }) => { const t = document.elementFromPoint(x, y).closest('.access__tile'); return { name: t && t.dataset.name, top: t && t.getBoundingClientRect().top }; }, icon);
  const t = await h.page.evaluate(tip);
  const c = await h.page.evaluate(place); await h.page.waitForTimeout(300); const d = await h.page.evaluate(place);
  await h.page.mouse.move(5, 5); await h.page.waitForTimeout(300);
  const e = await h.page.evaluate(place), gone = await h.page.evaluate(tip);
  await close(h);
  expect(t.shown && t.text === icon.name, `named "${t.text}", expected "${icon.name}"`);
  expect(t.inside && t.bottom <= icon.top, 'the name covers its icon or leaves the section');
  expect(c.left === d.left, 'the rows keep moving under the pointer');
  expect(!gone.shown && e.left > d.left, 'the rows do not run on');
});

await check('touch: a tap names the icon and stops the rows, a tap elsewhere lets them go', async () => {
  const h = await open(browser, 'index', { width: 390 });
  await show(h);
  const icon = await h.page.evaluate(freeIcon);
  await h.page.touchscreen.tap(icon.x, icon.y);
  await h.page.waitForTimeout(150);
  const t = await h.page.evaluate(tip);
  const a = await h.page.evaluate(place); await h.page.waitForTimeout(300); const b = await h.page.evaluate(place);
  const text = await h.page.locator('.access__lede').boundingBox();
  await h.page.touchscreen.tap(text.x + 40, text.y + 8); await h.page.waitForTimeout(300);
  const c = await h.page.evaluate(place), gone = await h.page.evaluate(tip);
  await close(h);
  expect(t.shown && t.inside && t.text.startsWith('Yay'), `the name is "${t.text}"`);
  expect(a.top === b.top, 'the rows keep moving');
  expect(!gone.shown && c.top > b.top, 'the rows do not run on');
});

// Every icon that can be reached, with the rows at rest: its name keeps clear
// of the sentence above and of the card, stays in the section, and its arrow
// stays on the name.
for (const width of [1440, 768, 390, 320]) {
  await check(`${width}px: no name covers the card's words or the sentence, or loses its arrow`, async () => {
    const h = await open(browser, 'index', { width, reducedMotion: 'reduce' });
    await show(h);
    const r = await h.page.evaluate(() => {
      const out = [];
      const tip = document.querySelector('.access__tip'), box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const hit = (a, b) => a.left < b.right - .5 && a.right > b.left + .5 && a.top < b.bottom - .5 && a.bottom > b.top + .5;
      for (const tile of document.querySelectorAll('.access__tile')) {
        const r = tile.getBoundingClientRect();
        if (!document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).includes(tile) || hit(box('.access__card'), { left: r.left + r.width / 2, right: r.left + r.width / 2 + 1, top: r.top + r.height / 2, bottom: r.top + r.height / 2 + 1 })) continue;
        tile.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
        const t = tip.getBoundingClientRect(), s = box('.access');
        for (const sel of ['.access__lede', '.access__price', '.access__name', '.access__top img']) if (hit(t, box(sel))) out.push(`${tile.dataset.name} covers ${sel}`);
        if (t.left < s.left || t.right > s.right) out.push(`${tile.dataset.name} leaves the section`);
        if (Math.abs(parseFloat(tip.style.getPropertyValue('--arrow'))) > t.width / 2 - 13) out.push(`${tile.dataset.name}: the arrow is off the name`);
      }
      return [...new Set(out)];
    });
    await close(h);
    expect(r.length === 0, r.slice(0, 5).join(' ; '));
  });
}

await check('reduced motion: the rows stand still, on both layouts', async () => {
  for (const width of [1440, 390]) {
    const h = await open(browser, 'index', { width, reducedMotion: 'reduce' });
    await show(h);
    const n = await h.page.evaluate(() => document.getAnimations().filter((a) => a.animationName === 'access-run').length);
    await close(h);
    expect(n === 0, `${n} rows move at ${width}px`);
  }
});

await browser.close();
process.exit(report());
