#!/usr/bin/env node
// Generate the API reference pages in docs/api/ from an OpenAPI 3.x document.
// Usage: npm run gen-api            (runs before `npm start` and `npm run build`)
// Input: OPENAPI_SPEC = file path or http(s) URL (default openapi/data-platform-ops.json).
// Exit: 0 = pages written, 1 = the document cannot be read or rendered.

import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readSpecText, renderApiDocs} from './lib/openapi-md.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const specPath = process.env.OPENAPI_SPEC || 'openapi/data-platform-ops.json';
const outDir = path.join(root, 'docs', 'api');

try {
  const spec = JSON.parse(await readSpecText(specPath, root));
  const files = renderApiDocs(spec);
  await fs.rm(outDir, {recursive: true, force: true});
  await fs.mkdir(outDir, {recursive: true});
  for (const [name, content] of Object.entries(files)) {
    await fs.writeFile(path.join(outDir, name), content);
  }
  const pages = Object.keys(files).filter((f) => f.endsWith('.md')).length;
  console.log(`[gen-api] ${specPath}: wrote ${pages} pages and sidebar.json to docs/api/`);
} catch (error) {
  console.error(`[gen-api] ERROR ${error.message}`);
  process.exit(1);
}
