#!/usr/bin/env node
// Checks for the five policies (docs/refund, license, support-policy, terms, privacy .html).
//
//   node build.mjs && node tests/pages/policies.test.mjs
//
// Like the shared suite, these drive the built pages in headless Chromium and
// never reach the network. Exit code is the number of failed checks.

import { launch, open, overflowOffenders, group, check, expect, report } from '../lib.mjs';

const POLICIES = ['refund', 'license', 'support-policy', 'terms', 'privacy'];
const browser = await launch();
const close = (h) => h.context.close();

group('Policies');

await check('no sideways scroll at every 20px from 320px to 1300px', async () => {
  const bad = [];
  await Promise.all(POLICIES.map(async (name) => {
    for (const [from, to] of [[320, 1020], [1040, 1300]]) {
      const h = await open(browser, name, { width: from });
      for (let width = from; width <= to; width += 20) {
        await h.page.setViewportSize({ width, height: 900 });
        const who = await overflowOffenders(h.page);
        if (who.length) bad.push(`${name} ${width}px: ${who[0]}`);
      }
      await close(h);
    }
  }));
  expect(bad.length === 0, bad.slice(0, 6).join(' ; '));
});

await check('the same five tabs on each, its own one marked, each on one line', async () => {
  for (const name of POLICIES) for (const width of [1440, 768, 390, 320]) {
    const h = await open(browser, name, { width });
    const tabs = await h.page.$$eval('.policy__tabs a', (all) => all.map((a) => ({ href: a.getAttribute('href'), on: a.getAttribute('aria-current'), top: Math.round(a.getBoundingClientRect().top), h: a.offsetHeight })));
    expect(tabs.map((t) => t.href).join() === POLICIES.map((p) => `${p}.html`).join(), `${name}: ${tabs.map((t) => t.href)}`);
    expect(tabs.filter((t) => t.on).map((t) => t.href).join() === `${name}.html`, `${name}: wrong tab marked`);
    expect(tabs.every((t) => t.top === tabs[0].top && t.h < 52), `${name} ${width}px: tabs wrap`);
    await close(h);
  }
});

await check('the list of parts names every part, in order and in the same words', async () => {
  for (const name of POLICIES) {
    const h = await open(browser, name);
    const [list, parts] = await h.page.evaluate(() => [
      [...document.querySelectorAll('.policy__toc a')].map((a) => `${a.hash} ${a.textContent}`),
      [...document.querySelectorAll('.policy section')].map((s) => `#${s.id} ${s.querySelector('h2').textContent}`)]);
    expect(list.join('|') === parts.join('|'), `${name}: ${list.filter((l, i) => l !== parts[i])[0]}`);
    await close(h);
  }
});

await check('on a desktop the list marks the part being read; on a phone it folds, and lands on the part', async () => {
  let h = await open(browser, 'terms');
  await h.page.click('.policy__toc a[href="#liability"]');
  await h.page.waitForTimeout(700);
  expect(await h.page.$eval('.policy__toc [aria-current]', (a) => a.hash) === '#liability', 'the part is not marked');
  expect(h.errors.length === 0, h.errors[0]);
  await close(h);

  h = await open(browser, 'terms', { width: 390 });
  expect(!(await h.page.$eval('.policy__toc', (d) => d.open)), 'it is open at first');
  await h.page.tap('.policy__toc summary');
  await h.page.tap('.policy__toc a[href="#refunds"]');
  await h.page.waitForTimeout(700);
  const at = await h.page.evaluate(() => [document.querySelector('.policy__toc').open, document.getElementById('refunds').getBoundingClientRect().top]);
  expect(!at[0], 'it stays open');
  expect(at[1] > 50 && at[1] < 200, `the part stands at ${Math.round(at[1])}px`);
  await close(h);
});

await check('every link between the policies, the footer and checkout leads to a part that is there', async () => {
  const ids = {};
  const links = [];
  for (const name of [...POLICIES, 'checkout', 'account']) {
    const h = await open(browser, name);
    ids[name] = await h.page.$$eval('[id]', (all) => all.map((el) => el.id));
    for (const href of await h.page.$$eval('a[href]', (all) => all.map((a) => a.getAttribute('href')))) links.push([name, href]);
    await close(h);
  }
  const bad = links.filter(([, href]) => {
    const [, page, id] = href.match(/^(refund|license|support-policy|terms|privacy)\.html(?:#(.+))?$/) || [];
    return page && id && !ids[page].includes(id);
  });
  expect(bad.length === 0, bad.join(' ; '));
  expect(!links.some(([, href]) => /yaycommerce\.com\/(terms|refund|privacy|support-scope)/.test(href)), 'a policy link leaves the site');
});

await browser.close();
process.exit(report());
