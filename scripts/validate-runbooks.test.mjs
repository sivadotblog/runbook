import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateRunbook, findRunbooks} from './validate-runbooks.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const today = new Date('2026-12-12T00:00:00Z');

const good = `---
title: Kafka
description: Streaming.
service: kafka
capability: data-integration
tier: tier-1
owner: Streaming Team
tags: [kafka]
last_reviewed: 2026-12-01
---

## Overview
Text.

## Dependencies
## Dashboards & Logs
## Alerts

### KafkaLag

**Severity**: S2

**Meaning**: Lag.

**First actions**:

1. Check.

\`\`\`bash
## not a heading
\`\`\`

## Troubleshooting
## Escalation
`;

const rel = 'docs/data-integration/kafka.md';

test('a valid runbook has no errors', () => {
  assert.deepEqual(validateRunbook(rel, good, {today}), {errors: [], warnings: []});
});

test('a missing section is an error that names the section', () => {
  const {errors} = validateRunbook(rel, good.replace('## Escalation\n', ''), {today});
  assert.deepEqual(errors, ['missing section "## Escalation"']);
});

test('sections out of order are an error', () => {
  const text = good.replace('## Dependencies\n', '').replace('## Troubleshooting\n', '## Troubleshooting\n## Dependencies\n');
  const {errors} = validateRunbook(rel, text, {today});
  assert.equal(errors.length, 1);
  assert.match(errors[0], /out of order/);
});

test('front matter rules: service, capability folder, tier, date', () => {
  const text = good
    .replace('service: kafka', 'service: kafka-prod')
    .replace('capability: data-integration', 'capability: warehouse')
    .replace('tier: tier-1', 'tier: gold')
    .replace('last_reviewed: 2026-12-01', 'last_reviewed: 2026-13-01');
  const {errors} = validateRunbook(rel, text, {today});
  assert.equal(errors.length, 4, errors.join('\n'));
});

test('missing fields are reported one by one', () => {
  const {errors} = validateRunbook(rel, good.replace('owner: Streaming Team\n', ''), {today});
  assert.deepEqual(errors, ['missing front matter field "owner"']);
});

test('an alert without severity, meaning, or a numbered first-actions list is an error', () => {
  const text = good.replace('**Severity**: S2', '').replace('**Meaning**: Lag.', '').replace('1. Check.', 'Check.');
  const {errors} = validateRunbook(rel, text, {today});
  assert.equal(errors.length, 3, errors.join('\n'));
});

test('"No alerts defined." is allowed', () => {
  const text = good.replace(/### KafkaLag[\s\S]*?1\. Check\.\n/, 'No alerts defined.\n');
  assert.deepEqual(validateRunbook(rel, text, {today}).errors, []);
});

test('an old last_reviewed date is a warning, not an error', () => {
  const {errors, warnings} = validateRunbook(rel, good.replace('2026-12-01', '2025-01-01'), {today});
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 1);
});

test('every runbook in the repository is valid', async () => {
  const files = await findRunbooks(root);
  assert.ok(files.length >= 7, `expected at least 7 runbooks, found ${files.length}`);
  for (const file of files) {
    const text = await fs.readFile(path.join(root, file), 'utf8');
    assert.deepEqual(validateRunbook(file, text, {today}).errors, [], file);
  }
});
