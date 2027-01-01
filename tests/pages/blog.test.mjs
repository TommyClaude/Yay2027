#!/usr/bin/env node
// Checks for the Blog: the list (docs/blog.html) and the articles (docs/post-*.html).
//
//   node build.mjs && node tests/pages/blog.test.mjs

import { readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { launch, open, overflowOffenders, SITE, group, check, expect, report } from '../lib.mjs';

const browser = await launch();
const close = (h) => h.context.close();
const shown = (page) => page.evaluate(() => [...document.querySelectorAll('[data-post]')].filter((c) => !c.hidden).length);
const POSTS = readdirSync(SITE).filter((f) => f.startsWith('post-')).map((f) => f.slice(0, -5));

group('Blog list');
await check('shows a page of articles, then more', async () => {
  const h = await open(browser, 'blog');
  expect((await shown(h.page)) === 12, 'not 12 at first');
  await h.page.click('[data-blog-more]');
  expect((await shown(h.page)) === 24, 'not 24 after Show more');
  await close(h);
});
await check('every topic has articles, and the address keeps the choice', async () => {
  const h = await open(browser, 'blog');
  for (const tab of await h.page.$$('[data-topic]')) {
    await tab.click();
    expect((await shown(h.page)) > 0, `${await tab.textContent()} is empty`);
  }
  expect(h.page.url().includes('topic='), 'no topic in the address');
  await close(h);
});
await check('search finds, and says so when it does not', async () => {
  const h = await open(browser, 'blog');
  await h.page.fill('[data-blog-search]', 'backlinks');
  expect((await shown(h.page)) >= 1, 'found nothing');
  await h.page.fill('[data-blog-search]', 'zzzz');
  expect(await h.page.isVisible('[data-blog-empty]'), 'no empty message');
  await h.page.click('[data-blog-clear]');
  expect((await shown(h.page)) === 12, 'not back to 12');
  await close(h);
});
await check('no gap at the end of the front page, two across', async () => {
  const h = await open(browser, 'blog', { width: 820 });
  expect((await shown(h.page)) === 13, 'not 13');
  await close(h);
});

group('Articles');
await check('nothing runs past the edge, from 320 to 1440', async () => {
  await Promise.all(['blog', ...POSTS].map(async (name) => {
    const h = await open(browser, name, { width: 320 });
    for (const width of [320, 375, 390, 620, 768, 1024, 1240, 1440]) {
      await h.page.setViewportSize({ width, height: 900 });
      const over = await overflowOffenders(h.page);
      expect(!over.length, `${name} at ${width}: ${over}`);
    }
    await close(h);
  }));
});
await check('links to pages here, and to parts of the page, lead somewhere', async () => {
  for (const name of ['blog', ...POSTS]) {
    const h = await open(browser, name);
    const links = await h.page.$$eval('main a[href]', (all) => all.map((a) => a.getAttribute('href')));
    for (const href of links.filter((l) => !/^(https?:|mailto:)/.test(l))) {
      const [file, part] = href.split('#');
      expect(!file || existsSync(path.join(SITE, file.split('?')[0])), `${name}: ${href}`);
      if (!file) expect(await h.page.evaluate((id) => !!document.getElementById(id), part), `${name}: #${part}`);
    }
    await close(h);
  }
});

await browser.close();
report();
