#!/usr/bin/env node
// Checks for the live build (node build.mjs --live), on a copy of the source
// whose src/site.json is filled in with made-up store addresses.
//
//   node tests/pages/live.test.mjs
//
// No browser: these read the files the build writes, so this file keeps its own
// small runner instead of tests/lib.mjs, which asks for Playwright.

import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectAddons } from '../../src/addons.mjs';

let passed = 0, total = 0;
const expect = (cond, message) => { if (!cond) throw new Error(message); };
async function check(name, fn) {
  total += 1;
  try { await fn(); passed += 1; console.log(`  ok   ${name}`); }
  catch (error) { console.log(`  FAIL ${name}\n       ${error.message}`); }
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const work = await mkdtemp(path.join(os.tmpdir(), 'yay-live-'));
for (const part of ['build.mjs', 'src']) await cp(path.join(root, part), path.join(work, part), { recursive: true });

const file = path.join(work, 'src/site.json');
const site = JSON.parse(await readFile(file, 'utf8'));
const build = () => spawnSync(process.execPath, ['build.mjs', '--live'], { cwd: work, encoding: 'utf8' });
const page = (name) => readFile(path.join(work, 'live', site.paths[name], 'index.html'), 'utf8');

console.log('Live build');

await check('it fails, and names what is empty, while src/site.json is not filled in', async () => {
  const hollow = structuredClone(site);
  hollow.forms.contact = '';
  hollow.store.buy.yayboost.annual[1] = '';
  await writeFile(file, JSON.stringify(hollow));
  const run = build();
  expect(run.status === 1, `exit code ${run.status}`);
  for (const what of ['forms.contact', 'store.buy.yayboost.annual[1]']) expect(run.stderr.includes(what), `${what} is not named`);
});

const buy = (id, price) => `https://store.test/checkout/?edd_action=add_to_cart&download_id=${id}&edd_options[price_id]=${price}`;
let id = 0;
for (const plans of Object.values(site.store.buy)) {
  id += 1;
  let price = 0;
  for (const period of Object.keys(plans)) plans[period] = plans[period].map(() => buy(id, (price += 1)));
}
Object.assign(site.store, { supportEmail: 'help@store.test', liveChat: 'https://chat.test/' });
Object.assign(site.forms, { contact: 'https://forms.test/contact', newsletter: 'https://forms.test/news' });
site.tagManager = 'GTM-TEST';
await writeFile(file, JSON.stringify(site));

// The addons keep their store links beside their prices, in src/addons.json; the build adds them to the site's own.
const addons = JSON.parse(await readFile(path.join(work, 'src/addons.json'), 'utf8'));
for (const addon of addons) { id += 1; addon.buy = { annual: [1, 2, 3].map((n) => buy(id, n)), lifetime: [4, 5, 6].map((n) => buy(id, n)) }; }
await writeFile(path.join(work, 'src/addons.json'), JSON.stringify(addons));
const addonPages = readdirSync(path.join(root, 'src/pages')).filter((f) => f.startsWith('yaymail-addon-')).map((f) => f.slice(0, -5));
connectAddons(site, addons, addonPages);

await check('filled in, it builds every page but the sample checkout, thank-you page and account', async () => {
  const run = build();
  expect(run.status === 0, run.stderr);
  for (const name of Object.keys(site.paths)) expect(existsSync(path.join(work, 'live', site.paths[name], 'index.html')), `${name} is missing`);
  for (const name of ['checkout', 'thank-you', 'account']) expect(!existsSync(path.join(work, 'live', name)) && !existsSync(path.join(work, 'live', `${name}.html`)), `${name} is there`);
});

await check('every link to the site itself leads to a page or a file that is there, and no link leads nowhere', async () => {
  const bad = [];
  for (const name of Object.keys(site.paths)) {
    const html = await page(name);
    for (const [, value] of html.matchAll(/\s(?:href|src|srcset|action)="([^"]*)"/g)) {
      if (/^(https?:|mailto:|#[\w-])/.test(value)) continue;
      const target = path.join(work, 'live', value.split(/[?#]/)[0]);
      if (!value.startsWith('/') || !existsSync(target)) bad.push(`${name}: "${value}"`);
    }
  }
  // The contact address is written in by contact.js.
  expect(bad.filter((line) => line !== 'contact: "#"').length === 0, bad.slice(0, 8).join(' ; '));
});

await check('buy buttons lead to the store, each with its own product and plan', async () => {
  const esc = (url) => url.replace(/&/g, '&amp;');
  for (const name of ['yaypricing', 'yayboost', 'yaymail', 'yaycheckout', 'yaymatik', 'yayswatches', 'yaymagic', 'yayextra', 'yaycurrency', 'yayreviews', 'yay-bulk-order', 'yaywholesale', 'yaysmtp', ...addonPages]) {
    const links = [...(await page(name)).matchAll(/<a href="([^"]*)" data-store-link/g)].map((m) => m[1]);
    expect(links.length === 3 && links.every((link) => link === esc(site.store.buy[name].annual[0])), `${name}: ${links.join(' ')}`);
  }
  const bundle = await page('all-access');
  for (const period of ['annual', 'lifetime']) expect(bundle.includes(`href="${esc(site.store.buy['all-access'][period][0])}"`), `All Access ${period} is missing`);
});

await check('each page has its own address, the tag manager and forms that go somewhere', async () => {
  for (const name of Object.keys(site.paths)) {
    const html = await page(name);
    expect(html.includes(`<link rel="canonical" href="${site.url}${site.paths[name]}">`), `${name}: canonical`);
    expect(html.includes('GTM-TEST') && !html.includes('noindex'), `${name}: head`);
    expect(html.includes(`action="${site.forms.newsletter}"`), `${name}: newsletter`);
  }
  expect((await page('contact')).includes(`action="${site.forms.contact}"`), 'contact form');
});

await rm(work, { recursive: true, force: true });
console.log(`\n${passed}/${total} checks passed`);
process.exit(total - passed);
