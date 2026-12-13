#!/usr/bin/env node
// Check that the build output has everything the spec promises.
// Usage: npm run build && npm run check-build      Exit: 0 = OK, 1 = something is missing.

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {findRunbooks} from './validate-runbooks.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const build = path.join(root, 'build');
const problems = [];

const exists = (rel) => fs.existsSync(path.join(build, rel));
const page = (rel) => exists(`${rel}.html`) || exists(path.join(rel, 'index.html'));
const need = (ok, message) => ok || problems.push(message);

if (!fs.existsSync(build)) {
  console.error('ERROR build/ does not exist. Run `npm run build` first.');
  process.exit(1);
}

// LLM files, feeds, OpenAPI document.
for (const rel of ['llms.txt', 'llms-full.txt', 'index.md', 'api.md', 'release-notes/rss.xml', 'release-notes/atom.xml']) {
  need(exists(rel), `missing build/${rel}`);
}
const llms = exists('llms.txt') ? fs.readFileSync(path.join(build, 'llms.txt'), 'utf8') : '';
const feed = exists('release-notes/rss.xml') ? fs.readFileSync(path.join(build, 'release-notes/rss.xml'), 'utf8') : '';
need(/<item>/.test(feed), 'release-notes/rss.xml has no <item> (no release notes?)');

// Every runbook: HTML page, .md export, listed in llms.txt.
const runbooks = await findRunbooks(root);
for (const file of runbooks) {
  const rel = file.replace(/^docs\//, '').replace(/\.md$/, '');
  need(page(rel), `missing page for ${file}`);
  need(exists(`${rel}.md`), `missing build/${rel}.md`);
  need(llms.includes(`/${rel}.md)`), `llms.txt does not link ${rel}.md`);
}

// API catalog; for every API in docs/api/apis.json (written by gen-api): its OpenAPI document,
// overview page, and one page per operation, each with its .md export (SC-003).
need(page('api'), 'missing API catalog page api');
const apis = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'api', 'apis.json'), 'utf8'));
let operations = 0;
for (const api of apis) {
  need(exists(`openapi/${api.id}.json`), `missing build/openapi/${api.id}.json`);
  need(llms.includes(`/openapi/${api.id}.json)`), `llms.txt does not link openapi/${api.id}.json`);
  for (const rel of [`api/${api.id}`, ...api.operations.map((slug) => `api/${api.id}/${slug}`)]) {
    need(page(rel), `missing API page ${rel}`);
    need(exists(`${rel}.md`), `missing build/${rel}.md`);
    need(llms.includes(`/${rel}.md)`), `llms.txt does not link ${rel}.md`);
  }
  operations += api.operations.length;
}

if (problems.length) {
  for (const p of problems) console.error(`ERROR ${p}`);
  process.exit(1);
}
console.log(`build OK: ${runbooks.length} runbooks, ${apis.length} APIs, ${operations} API operations, llms.txt, llms-full.txt, feeds`);
