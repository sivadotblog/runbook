#!/usr/bin/env node
// CI gate: fail on high or critical advisories in production dependencies.
// An advisory with no usable fix can be accepted for a limited time in
// security/audit-allowlist.json: [{ "id": "GHSA-...", "package": "x", "reason": "...", "expires": "YYYY-MM-DD" }].
// Expired entries fail the gate, so that every exception is reviewed again.
// Usage: npm run audit:gate      Exit: 0 = pass, 1 = fail.

import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseAudit, bySeverity} from './lib/audit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const allowFile = path.join(root, 'security', 'audit-allowlist.json');
const today = new Date().toISOString().slice(0, 10);
const BLOCKING = ['high', 'critical'];

const result = spawnSync('npm', ['audit', '--omit=dev', '--json'], {cwd: root, encoding: 'utf8'});
let advisories;
try {
  advisories = parseAudit(JSON.parse(result.stdout));
} catch {
  console.error(`ERROR npm audit did not return JSON:\n${result.stderr || result.stdout}`);
  process.exit(1);
}

const allowlist = fs.existsSync(allowFile) ? JSON.parse(fs.readFileSync(allowFile, 'utf8')) : [];
const allowed = new Map(allowlist.map((e) => [`${e.id}|${e.package}`, e]));
let failed = false;

for (const entry of allowlist) {
  if (!entry.reason || !/^\d{4}-\d{2}-\d{2}$/.test(entry.expires ?? '')) {
    console.error(`ERROR allowlist entry ${entry.id} needs "reason" and "expires" (YYYY-MM-DD)`);
    failed = true;
  } else if (entry.expires < today) {
    console.error(`ERROR allowlist entry ${entry.id} (${entry.package}) expired on ${entry.expires}: review it`);
    failed = true;
  }
}

const blocking = advisories.filter((a) => BLOCKING.includes(a.severity)).sort(bySeverity);
for (const adv of blocking) {
  const entry = allowed.get(`${adv.id}|${adv.package}`);
  if (entry && entry.expires >= today) {
    console.warn(`ALLOW ${adv.severity} ${adv.id} ${adv.package} until ${entry.expires}: ${entry.reason}`);
  } else {
    console.error(`ERROR ${adv.severity} ${adv.id} ${adv.package} ${adv.range}: ${adv.title} (${adv.url})`);
    failed = true;
  }
}

const used = new Set(blocking.map((a) => `${a.id}|${a.package}`));
for (const key of allowed.keys()) {
  if (!used.has(key)) console.warn(`WARN allowlist entry ${key} is no longer needed: remove it`);
}

const other = advisories.length - blocking.length;
console.log(`${blocking.length} high/critical and ${other} lower advisories in production dependencies`);
process.exit(failed ? 1 : 0);
