#!/usr/bin/env node
// Runs every check for the built site: the shared suite (chrome, behaviour
// and Home), then each page's own file in tests/pages.
//
//   node tests/run.mjs               everything
//   node tests/run.mjs shop account  only the named pages' files
//
// Each file can also be run on its own, e.g. node tests/pages/shop.test.mjs.
// Exit code is the number of failed checks.

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const wanted = process.argv.slice(2);
const pageFiles = readdirSync(path.join(here, 'pages')).filter((f) => f.endsWith('.test.mjs')).sort();
const files = wanted.length
  ? wanted.map((name) => `pages/${name}.test.mjs`)
  : ['site.test.mjs', ...pageFiles.map((f) => `pages/${f}`)];

let passed = 0, total = 0, failedFiles = 0;
for (const file of files) {
  console.log(`\n=== tests/${file}`);
  const run = spawnSync(process.execPath, [path.join(here, file)], { encoding: 'utf8', env: process.env, maxBuffer: 64 * 1024 * 1024 });
  const output = (run.stdout || '') + (run.stderr || '');
  // A passing check is one line of noise; show the groups, the failures and the total.
  console.log(output.split('\n').filter((line) => !/^ {2}ok {3}/.test(line) && line.trim()).join('\n'));
  const tally = output.match(/(\d+)\/(\d+) checks passed/);
  if (tally) { passed += Number(tally[1]); total += Number(tally[2]); }
  if (!tally || run.status !== 0) failedFiles++;
}

console.log(`\n${passed}/${total} checks passed in ${files.length} files${failedFiles ? `; ${failedFiles} with failures` : ''}`);
process.exit(total - passed || failedFiles);
