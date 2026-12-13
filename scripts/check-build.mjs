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

/** pausePipeline -> pause-pipeline (the file name the OpenAPI plugin uses). */
export const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[\s_]+/g, '-').toLowerCase();

if (!fs.existsSync(build)) {
  console.error('ERROR build/ does not exist. Run `npm run build` first.');
  process.exit(1);
}

// LLM files, feeds, OpenAPI document.
for (const rel of ['llms.txt', 'llms-full.txt', 'openapi.json', 'index.md', 'release-notes/rss.xml', 'release-notes/atom.xml']) {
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

// Every API operation: HTML page + .md export (SC-003). Only for a local spec file.
const specPath = process.env.OPENAPI_SPEC || 'openapi/data-platform-ops.json';
let operations = 0;
if (!/^https?:\/\//.test(specPath)) {
  const spec = JSON.parse(fs.readFileSync(path.resolve(root, specPath), 'utf8'));
  for (const item of Object.values(spec.paths ?? {})) {
    for (const [method, op] of Object.entries(item)) {
      if (!['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace'].includes(method)) continue;
      operations += 1;
      const id = op.operationId ? kebab(op.operationId) : null;
      if (!id) {
        problems.push(`operation ${method.toUpperCase()} has no operationId`);
        continue;
      }
      need(page(`api/${id}`), `missing API page api/${id}`);
      need(exists(`api/${id}.md`), `missing build/api/${id}.md`);
      need(llms.includes(`/api/${id}.md)`), `llms.txt does not link api/${id}.md`);
    }
  }
}

if (problems.length) {
  for (const p of problems) console.error(`ERROR ${p}`);
  process.exit(1);
}
console.log(`build OK: ${runbooks.length} runbooks, ${operations} API operations, llms.txt, llms-full.txt, feeds`);
