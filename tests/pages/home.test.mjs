#!/usr/bin/env node
// Checks for the All Access section of Home (docs/index.html): the license
// card. The rest of Home is covered by the shared suite.
//
//   node build.mjs && node tests/pages/home.test.mjs
//
// Exit code is the number of failed checks.

import { launch, open, group, check, expect, report } from '../lib.mjs';

const browser = await launch();
const close = (h) => h.context.close();
const show = (h) => h.page.locator('.access').scrollIntoViewIfNeeded();
const shown = () => [...document.querySelectorAll('.license__tip')].filter((t) => getComputedStyle(t).opacity === '1').map((t) => t.textContent);

group('Home: All Access');

await check('fourteen plugins, each named once', async () => {
  const h = await open(browser, 'index');
  const names = await h.page.locator('.license__tip').allTextContents();
  await close(h);
  expect(names.length === 14 && new Set(names).size === 14, names.join());
});

for (const width of [1920, 1440, 1328, 1327, 1181, 1180, 1101, 1100, 1024, 861, 860, 768, 621, 620, 390, 375, 320]) {
  await check(`${width}px: the card holds its words, the price stands on one line, nothing is wider than the page`, async () => {
    const h = await open(browser, 'index', { width });
    await show(h);
    const r = await h.page.evaluate(() => {
      const out = [];
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const card = box('.access .license'), name = box('.access .license__name'), top = box('.access .license__top'), icons = box('.access .license__icons');
      if (top.bottom > name.top + 1) out.push('the logo runs into the name');
      if (name.bottom > icons.top) out.push('the name runs into the icons');
      if (icons.bottom > card.bottom - 10 || icons.right > card.right - 10) out.push('the icons leave the card');
      const price = box('.access__price strong'), badge = box('.access__price em');
      if (innerWidth >= 375 && badge.top > price.bottom) out.push('the badge is under the price');
      const lines = Math.round(box('.access h2').height / parseFloat(getComputedStyle(document.querySelector('.access h2')).lineHeight));
      if (lines !== (innerWidth >= 1328 ? 1 : 2)) out.push(`${lines} heading lines`);
      const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (over > 0) out.push(`page ${over}px too wide`);
      return out;
    });
    await close(h);
    expect(r.length === 0, r.join(' ; '));
  });
}

await check('mouse: every icon shows its name under itself, inside the section', async () => {
  for (const width of [1440, 1040]) {
    const h = await open(browser, 'index', { width });
    await show(h);
    const icons = h.page.locator('.access .license__icons li');
    for (let i = 0; i < 14; i++) {
      await icons.nth(i).hover();
      await h.page.waitForTimeout(200);
      const names = await h.page.evaluate(shown), own = (await icons.nth(i).textContent()).trim();
      const tip = await icons.nth(i).locator('.license__tip').boundingBox(), icon = await icons.nth(i).boundingBox(), section = await h.page.locator('.access').boundingBox();
      expect(names.join() === own, `${width}px: "${names}" over ${own}`);
      expect(tip.y >= icon.y + icon.height && tip.x >= section.x && tip.x + tip.width <= section.x + section.width, `${width}px: ${own} covers its icon or leaves the section`);
    }
    await close(h);
  }
});

await check('touch: a tap names the icon, a tap elsewhere puts the name away', async () => {
  for (const width of [390, 320]) {
    const h = await open(browser, 'index', { width });
    await show(h);
    const icons = h.page.locator('.access .license__icons li');
    for (const i of [0, 6, 13]) {
      await icons.nth(i).tap();
      await h.page.waitForTimeout(200);
      const names = await h.page.evaluate(shown), tip = await icons.nth(i).locator('.license__tip').boundingBox();
      expect(names.length === 1 && names[0] === (await icons.nth(i).textContent()).trim(), `"${names}" after icon ${i + 1}`);
      expect(tip.x >= 0 && tip.x + tip.width <= width, `${names[0]} leaves the page at ${width}px`);
    }
    await h.page.locator('.access h2').tap();
    await h.page.waitForTimeout(200);
    const left = await h.page.evaluate(shown);
    await close(h);
    expect(left.length === 0, `"${left}" stays`);
  }
});

await check('reduced motion: no band of light', async () => {
  const h = await open(browser, 'index', { width: 1440, reducedMotion: 'reduce' });
  const n = await h.page.evaluate(() => document.getAnimations().filter((a) => a.animationName === 'license-shine').length);
  await close(h);
  expect(n === 0, `${n} still move`);
});

group('Home: the three picture cards');

await check('under the pointer the heading turns blue and the shadow deepens, while the card stays where it is', async () => {
  const h = await open(browser, 'index', { width: 1440 });
  const card = h.page.locator('.home-work .tile-card').first();
  await card.scrollIntoViewIfNeeded();
  await h.page.mouse.move(1, 1); await h.page.waitForTimeout(700);
  const look = () => card.evaluate((c) => ({ shadow: getComputedStyle(c).boxShadow, colour: getComputedStyle(c.querySelector('h3')).color, box: JSON.stringify(c.getBoundingClientRect()), media: JSON.stringify(c.querySelector('.tile-card__media').getBoundingClientRect()) }));
  const before = await look();
  await card.hover(); await h.page.waitForTimeout(700);
  const after = await look();
  await close(h);
  expect(before.shadow !== after.shadow && before.colour !== after.colour, 'the card does not react');
  expect(before.box === after.box && before.media === after.media, 'the card or its picture frame moved');
});

await browser.close();
process.exit(report());
