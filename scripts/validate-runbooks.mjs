#!/usr/bin/env node
// Check every runbook against the runbook format.
// Rules: specs/001-data-platform-runbooks/contracts/runbook-format.md and data-model.md.
// Usage: npm run validate        Exit: 0 = valid (warnings allowed), 1 = errors.

import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseFrontMatter} from './lib/frontmatter.mjs';

export const CAPABILITIES = ['databases', 'data-integration', 'warehouse'];
export const TIERS = ['tier-1', 'tier-2', 'tier-3'];
export const REQUIRED_FIELDS = [
  'title',
  'description',
  'service',
  'capability',
  'tier',
  'owner',
  'tags',
  'last_reviewed',
];
export const REQUIRED_SECTIONS = [
  'Overview',
  'Dependencies',
  'Dashboards & Logs',
  'Alerts',
  'Troubleshooting',
  'Escalation',
];
export const REVIEW_WARNING_DAYS = 180;

/** Remove fenced code blocks so that `#` lines inside them are not read as headings. */
function stripCode(markdown) {
  return markdown.replace(/^(```|~~~)[\s\S]*?^\1[^\n]*$/gm, '');
}

/** Split Markdown into H2 sections: [{title, content}]. */
function h2Sections(markdown) {
  const sections = [];
  let current = null;
  for (const line of markdown.split('\n')) {
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    if (h2 && !line.startsWith('###')) {
      current = {title: h2[1], content: ''};
      sections.push(current);
    } else if (current) {
      current.content += `${line}\n`;
    }
  }
  return sections;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/**
 * Validate one runbook.
 * @param {string} relPath path relative to the repo root, e.g. docs/databases/postgresql.md
 * @param {string} text file content
 * @param {{today?: Date}} [options]
 * @returns {{errors: string[], warnings: string[]}}
 */
export function validateRunbook(relPath, text, {today = new Date()} = {}) {
  const errors = [];
  const warnings = [];
  const parts = relPath.split(/[\\/]/);
  const folder = parts.at(-2);
  const fileService = path.basename(relPath, '.md');

  const {data, body, errors: fmErrors, hasFrontMatter} = parseFrontMatter(text);
  if (!hasFrontMatter) errors.push('missing front matter (--- block at the top)');
  errors.push(...fmErrors);

  for (const field of REQUIRED_FIELDS) {
    const value = data[field];
    if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) {
      errors.push(`missing front matter field "${field}"`);
    }
  }
  if (data.service && data.service !== fileService) {
    errors.push(`"service" is "${data.service}" but must equal the file name "${fileService}"`);
  }
  if (data.service && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(data.service)) {
    errors.push(`"service" must be kebab-case: "${data.service}"`);
  }
  if (data.capability && !CAPABILITIES.includes(data.capability)) {
    errors.push(`"capability" must be one of ${CAPABILITIES.join(', ')}: "${data.capability}"`);
  } else if (data.capability && data.capability !== folder) {
    errors.push(`"capability" is "${data.capability}" but the file is in "${folder}"`);
  }
  if (data.tier && !TIERS.includes(data.tier)) {
    errors.push(`"tier" must be one of ${TIERS.join(', ')}: "${data.tier}"`);
  }
  if (data.tags !== undefined && !Array.isArray(data.tags)) {
    errors.push('"tags" must be an inline list, for example [kafka, streaming]');
  }
  if (data.last_reviewed) {
    if (!isValidDate(data.last_reviewed)) {
      errors.push(`"last_reviewed" must be a date YYYY-MM-DD: "${data.last_reviewed}"`);
    } else {
      const ageDays = (today - new Date(`${data.last_reviewed}T00:00:00Z`)) / 86_400_000;
      if (ageDays > REVIEW_WARNING_DAYS) {
        warnings.push(`last reviewed ${Math.floor(ageDays)} days ago (limit ${REVIEW_WARNING_DAYS})`);
      }
    }
  }

  // Sections: required H2s present and in order.
  const sections = h2Sections(stripCode(body));
  const titles = sections.map((s) => s.title);
  for (const required of REQUIRED_SECTIONS) {
    if (!titles.includes(required)) errors.push(`missing section "## ${required}"`);
  }
  const actualOrder = titles.filter((title) => REQUIRED_SECTIONS.includes(title));
  const expectedOrder = REQUIRED_SECTIONS.filter((title) => titles.includes(title));
  if (actualOrder.join('|') !== expectedOrder.join('|')) {
    errors.push(
      `sections are out of order: found ${actualOrder.join(', ')}; expected ${expectedOrder.join(', ')}`,
    );
  }

  // Alerts: each H3 has Severity, Meaning, First actions; or "No alerts defined."
  const alerts = sections.find((s) => s.title === 'Alerts');
  if (alerts) {
    const blocks = alerts.content.split(/^###\s+/m).slice(1);
    if (blocks.length === 0 && !/No alerts defined\./.test(alerts.content)) {
      errors.push('section "## Alerts" has no "### <AlertName>" entries and does not say "No alerts defined."');
    }
    for (const block of blocks) {
      const name = block.split('\n')[0].trim();
      if (!/\*\*Severity\*\*:\s*S[1-4]\b/.test(block)) {
        errors.push(`alert "${name}": missing "**Severity**: S1..S4"`);
      }
      if (!/\*\*Meaning\*\*:\s*\S/.test(block)) errors.push(`alert "${name}": missing "**Meaning**:"`);
      if (!/\*\*First actions\*\*:/.test(block)) {
        errors.push(`alert "${name}": missing "**First actions**:"`);
      } else if (!/\*\*First actions\*\*:[\s\S]*?^\s*\d+\.\s+\S/m.test(block)) {
        errors.push(`alert "${name}": "**First actions**:" needs a numbered list`);
      }
    }
  }

  return {errors, warnings};
}

/** List runbook files: docs/<capability>/*.md except index.md. */
export async function findRunbooks(rootDir) {
  const files = [];
  for (const capability of CAPABILITIES) {
    const dir = path.join(rootDir, 'docs', capability);
    let entries = [];
    try {
      entries = await fs.readdir(dir);
    } catch {
      continue;
    }
    for (const entry of entries.sort()) {
      if (entry.endsWith('.md') && entry !== 'index.md') {
        files.push(path.join('docs', capability, entry));
      }
    }
  }
  return files;
}

async function main() {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const files = await findRunbooks(rootDir);
  let errorCount = 0;
  for (const rel of files) {
    const text = await fs.readFile(path.join(rootDir, rel), 'utf8');
    const {errors, warnings} = validateRunbook(rel, text);
    for (const message of errors) console.error(`ERROR ${rel}: ${message}`);
    for (const message of warnings) console.warn(`WARN  ${rel}: ${message}`);
    errorCount += errors.length;
  }
  if (files.length === 0) {
    console.error('ERROR no runbooks found in docs/<capability>/');
    process.exit(1);
  }
  if (errorCount > 0) {
    console.error(`${errorCount} error(s) in ${files.length} runbook(s).`);
    process.exit(1);
  }
  console.log(`${files.length} runbooks OK`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await main();
}
