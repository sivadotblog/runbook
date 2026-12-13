#!/usr/bin/env node
// Generate the API reference pages in docs/api/ from the OpenAPI 3.x documents in openapi/apis.json.
// Usage: npm run gen-api            (runs before `npm start` and `npm run build`)
// Input: openapi/apis.json = [{"id": "ops", "spec": "<file path or http(s) URL>"}, ...]
//        (the list order is the sidebar order).
// Exit: 0 = pages written, 1 = a document cannot be read or rendered.

import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readSpecText, renderApiDocs, validateManifest} from './lib/openapi-md.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestFile = path.join(root, 'openapi', 'apis.json');
const outDir = path.join(root, 'docs', 'api');

try {
  const list = validateManifest(JSON.parse(await fs.readFile(manifestFile, 'utf8')));
  const apis = [];
  for (const {id, spec} of list) {
    let text;
    try {
      text = await readSpecText(spec, root);
      apis.push({id, spec: JSON.parse(text), specText: text});
    } catch (error) {
      throw new Error(`API "${id}" (${spec}): ${error.message}`);
    }
  }
  const files = renderApiDocs(apis);
  await fs.rm(outDir, {recursive: true, force: true});
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(outDir, name);
    await fs.mkdir(path.dirname(file), {recursive: true});
    await fs.writeFile(file, content);
  }
  const pages = Object.keys(files).filter((f) => f.endsWith('.md')).length;
  console.log(`[gen-api] ${apis.length} APIs (${list.map((a) => a.id).join(', ')}): wrote ${pages} pages to docs/api/`);
} catch (error) {
  console.error(`[gen-api] ERROR ${error.message}`);
  process.exit(1);
}
