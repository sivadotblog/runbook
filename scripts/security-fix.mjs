#!/usr/bin/env node
// Fix known npm vulnerabilities with as much effort as is safe, and record each fix.
//
//   npm run security:fix                       fix, then append records to security/fixes.json
//   npm run security:fix -- --dry-run          show advisories and candidate versions only
//   npm run security:fix -- --max-attempts=8   candidate versions per package (default 5)
//   npm run security:fix -- --verify="npm run build"   undo fixes that break the command
//   npm run security:fix -- --summary=out.md   also write a Markdown summary (PR body)
//
// Step 1 runs `npm audit fix` (no --force). Step 2 takes each package that is still vulnerable,
// most severe first, and tries its candidate versions in order (at most --max-attempts):
// the newest safe version in the same major, then the newest safe version of each higher
// major. A candidate is kept only when npm install works, the advisory is gone, and the
// --verify command passes; otherwise it is undone and the next candidate is tried.
// Pins go into package.json "overrides": a global pin when every installed copy is
// vulnerable, otherwise a nested pin under each parent that uses a vulnerable copy.
// Exit: 0 = no high/critical left, 2 = high/critical left, 1 = error.

import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {
  parseAudit,
  lockVersions,
  lockNodes,
  dependentsOf,
  candidateVersions,
  compareVersions,
  fixRecords,
  bySeverity,
} from './lib/audit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const flagValue = (name, fallback) => flag(name)?.split('=').slice(1).join('=') || fallback;
const dryRun = Boolean(flag('dry-run'));
const maxAttempts = Number(flagValue('max-attempts', 5));
const verifyCommand = flagValue('verify', '');
const summaryPath = flagValue('summary', '');

const pkgFile = path.join(root, 'package.json');
const lockFile = path.join(root, 'package-lock.json');
const fixesFile = path.join(root, 'security', 'fixes.json');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, data) => fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
const log = (...m) => console.log('[security-fix]', ...m);

function run(command, commandArgs, {quiet = false} = {}) {
  const result = spawnSync(command, commandArgs, {cwd: root, encoding: 'utf8', shell: false});
  if (!quiet && result.status !== 0) {
    log(`"${command} ${commandArgs.join(' ')}" exited ${result.status}`);
    log((result.stderr || result.stdout || '').split('\n').slice(-15).join('\n'));
  }
  return result;
}

function audit() {
  const result = run('npm', ['audit', '--json'], {quiet: true});
  try {
    return parseAudit(JSON.parse(result.stdout));
  } catch {
    throw new Error(`npm audit did not return JSON: ${result.stderr || result.stdout}`);
  }
}

const versionCache = new Map();
function publishedVersions(name) {
  if (!versionCache.has(name)) {
    const result = run('npm', ['view', name, 'versions', '--json'], {quiet: true});
    const parsed = result.status === 0 ? JSON.parse(result.stdout) : [];
    versionCache.set(name, Array.isArray(parsed) ? parsed : [parsed]);
  }
  return versionCache.get(name);
}

function groupByPackage(advisories) {
  const groups = new Map();
  for (const adv of advisories) {
    if (!groups.has(adv.package)) groups.set(adv.package, []);
    groups.get(adv.package).push(adv);
  }
  return groups;
}

/** Plan for one vulnerable package: where to pin and which versions to try. */
function planFor(name, advisories, lock, pkg) {
  const vulnerableNodes = [...new Set(advisories.flatMap((a) => a.nodes))];
  const installed = vulnerableNodes
    .map((node) => lock.packages[node]?.version)
    .filter(Boolean)
    .sort(compareVersions);
  const ranges = [...new Set(advisories.map((a) => a.range))];
  const candidates = installed.length
    ? candidateVersions(publishedVersions(name), ranges, installed[0])
    : [];
  const isDirect = Boolean(pkg.dependencies?.[name] || pkg.devDependencies?.[name]);
  const allNodes = lockNodes(lock, name);
  const everyCopyVulnerable = allNodes.every((n) => vulnerableNodes.includes(n));
  const parents = everyCopyVulnerable
    ? []
    : [...new Set(vulnerableNodes.flatMap((node) => dependentsOf(lock, node)))];
  return {name, ranges, installed, candidates, isDirect, everyCopyVulnerable, parents};
}

/** Write a pin into package.json: a direct dependency spec, a global override, or nested overrides. */
function applyPin(pkg, plan, spec) {
  if (plan.isDirect) {
    const field = pkg.dependencies?.[plan.name] ? 'dependencies' : 'devDependencies';
    pkg[field][plan.name] = spec;
    return;
  }
  pkg.overrides ??= {};
  if (plan.everyCopyVulnerable || plan.parents.length === 0) {
    pkg.overrides[plan.name] = spec;
    return;
  }
  for (const parent of plan.parents) {
    if (typeof pkg.overrides[parent] === 'string') pkg.overrides[parent] = {'.': pkg.overrides[parent]};
    pkg.overrides[parent] ??= {};
    pkg.overrides[parent][plan.name] = spec;
  }
}

/** Remove every pin of `name`: overrides (global and nested) and a changed direct dependency. */
function removePin(pkg, name, originalPkg) {
  for (const field of ['dependencies', 'devDependencies']) {
    if (originalPkg[field]?.[name]) pkg[field][name] = originalPkg[field][name];
  }
  const overrides = (pkg.overrides ??= {});
  delete overrides[name];
  for (const [parent, entry] of Object.entries(overrides)) {
    if (entry && typeof entry === 'object') {
      delete entry[name];
      if (Object.keys(entry).length === 0) delete overrides[parent];
    }
  }
  if (originalPkg.overrides?.[name] !== undefined) overrides[name] = originalPkg.overrides[name];
  if (Object.keys(overrides).length === 0) delete pkg.overrides;
}

function install() {
  return run('npm', ['install', '--no-audit', '--no-fund']).status === 0;
}

async function cveFor(id) {
  if (!id.startsWith('GHSA-')) return null;
  try {
    const headers = {Accept: 'application/vnd.github+json'};
    const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`https://api.github.com/advisories/${id}`, {headers});
    return res.ok ? ((await res.json()).cve_id ?? null) : null;
  } catch {
    return null;
  }
}

function table(rows, columns) {
  if (rows.length === 0) return '_None._\n';
  const header = `| ${columns.map((c) => c[0]).join(' | ')} |\n|${columns.map(() => '---').join('|')}|\n`;
  return header + rows.map((r) => `| ${columns.map((c) => c[1](r)).join(' | ')} |`).join('\n') + '\n';
}

async function main() {
  const before = audit();
  const lockBefore = readJson(lockFile);
  const versionsBefore = lockVersions(lockBefore);
  log(`${before.length} advisories in ${groupByPackage(before).size} packages before fixing`);

  if (dryRun) {
    const pkg = readJson(pkgFile);
    for (const [name, advs] of groupByPackage(before)) {
      const plan = planFor(name, advs, lockBefore, pkg);
      const where = plan.isDirect ? 'dependency' : plan.everyCopyVulnerable ? 'override' : `override under ${plan.parents.join(', ')}`;
      log(`${name} ${plan.installed.join(', ')} [${advs.map((a) => `${a.id} ${a.severity}`).join('; ')}] -> ${plan.candidates.join(' | ') || 'no fix available'} (${where})`);
    }
    process.exit(before.some((a) => ['high', 'critical'].includes(a.severity)) ? 2 : 0);
  }

  const methods = new Map();
  const noFix = new Set();
  const [verifyBin, ...verifyArgs] = verifyCommand ? verifyCommand.split(' ') : [];
  const verify = () => !verifyCommand || run(verifyBin, verifyArgs).status === 0;
  const snapshot = () => [fs.readFileSync(pkgFile, 'utf8'), fs.readFileSync(lockFile, 'utf8')];
  const restore = ([pkgText, lockText]) => {
    fs.writeFileSync(pkgFile, pkgText);
    fs.writeFileSync(lockFile, lockText);
    install();
  };

  // Step 1: `npm audit fix` (no --force): updates inside the ranges that packages allow.
  let saved = snapshot();
  log('step 1: npm audit fix');
  run('npm', ['audit', 'fix', '--no-fund']);
  if (!verify()) {
    log(`npm audit fix breaks "${verifyCommand}": undone`);
    restore(saved);
  }

  // Step 2: pin each package that is still vulnerable, most severe first, one package at a
  // time, so that a failure is always caused by the package under test. Try up to
  // --max-attempts candidate versions per package.
  const queue = [...groupByPackage([...audit()].sort(bySeverity)).keys()];
  for (const name of queue) {
    const advisories = audit().filter((a) => a.package === name);
    if (advisories.length === 0) continue; // fixed by an earlier pin
    const plan = planFor(name, advisories, readJson(lockFile), readJson(pkgFile));
    const where = plan.isDirect ? 'dependency' : plan.everyCopyVulnerable ? 'override' : `override under ${plan.parents.join(', ')}`;
    let fixed = false;
    for (const version of plan.candidates.slice(0, maxAttempts)) {
      saved = snapshot();
      const pkg = readJson(pkgFile);
      applyPin(pkg, plan, `^${version}`);
      writeJson(pkgFile, pkg);
      if (!install()) {
        log(`${name} ^${version}: npm install failed`);
        restore(saved);
      } else if (audit().some((a) => a.package === name)) {
        log(`${name} ^${version}: still vulnerable`);
        restore(saved);
      } else if (!verify()) {
        log(`${name} ^${version}: breaks "${verifyCommand}"`);
        restore(saved);
      } else {
        log(`${name} ${plan.installed.join(', ')} -> ^${version} (${where})`);
        methods.set(name, 'override');
        fixed = true;
        break;
      }
    }
    if (!fixed) {
      noFix.add(plan.candidates.length ? `${name} (no candidate passed: ${plan.candidates.join(', ')})` : `${name} (no fixed version published)`);
    }
  }

  const after = audit();
  const versionsAfter = lockVersions(readJson(lockFile));
  const date = new Date().toISOString().slice(0, 10);
  const records = fixRecords({
    before,
    after,
    versionsBefore,
    versionsAfter,
    methodFor: (name) => methods.get(name) ?? 'audit-fix',
    date,
  });
  for (const record of records) record.cve = await cveFor(record.id);

  const existing = fs.existsSync(fixesFile) ? readJson(fixesFile) : [];
  const known = new Set(existing.map((r) => `${r.id}|${r.package}`));
  const added = records.filter((r) => !known.has(`${r.id}|${r.package}`)).sort(bySeverity);
  writeJson(fixesFile, [...existing, ...added]);

  const remaining = [...after].sort(bySeverity);
  const summary = [
    '## Security fix run',
    '',
    `Advisories before: ${before.length}. Fixed: ${added.length}. Remaining: ${remaining.length}.`,
    '',
    '### Fixed',
    '',
    table(added, [
      ['Advisory', (r) => `[${r.id}](${r.url})`],
      ['CVE', (r) => r.cve ?? '-'],
      ['Severity', (r) => r.severity],
      ['Package', (r) => `\`${r.package}\``],
      ['From', (r) => r.from.join(', ')],
      ['To', (r) => r.to.join(', ')],
      ['Method', (r) => r.method],
    ]),
    '### Remaining',
    '',
    table(remaining, [
      ['Advisory', (r) => `[${r.id}](${r.url})`],
      ['Severity', (r) => r.severity],
      ['Package', (r) => `\`${r.package}\``],
      ['Vulnerable range', (r) => `\`${r.range}\``],
    ]),
    noFix.size ? `No safe fix found for: ${[...noFix].join(', ')}.\n` : '',
  ].join('\n');
  console.log(summary);
  if (summaryPath) fs.writeFileSync(summaryPath, summary);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);

  process.exit(remaining.some((a) => ['high', 'critical'].includes(a.severity)) ? 2 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
