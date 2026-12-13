#!/usr/bin/env node
// Create the release note for a version. The Security fixes section is generated, not written.
//
//   npm run release -- v1.1.0              write release-notes/<date>-v1.1.0.md, mark fixes released
//   npm run release -- v1.1.0 --dry-run    print the note, change nothing
//   npm run release -- v1.1.0 --date=2026-12-12
//
// Sources since the last v* tag:
//   - commit subjects (changes), Dependabot "Bump x from a to b" commits (dependency updates)
//   - security/fixes.json records with "release": null (written by `npm run security:fix`)
//   - Dependabot alerts fixed since the last tag (GitHub API through `gh`; skipped with a
//     warning when not available). Set DEPENDABOT_ALERTS_TOKEN to a token that can read alerts.

import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {
  VERSION_PATTERN,
  parseDependencyBumps,
  changeSubjects,
  alertToRecord,
  mergeRecords,
  renderReleaseNote,
} from './lib/release.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const version = args.find((a) => !a.startsWith('--'));
const dryRun = args.includes('--dry-run');
const date = args.find((a) => a.startsWith('--date='))?.slice(7) ?? new Date().toISOString().slice(0, 10);
const notesDir = path.join(root, 'release-notes');
const fixesFile = path.join(root, 'security', 'fixes.json');

function sh(command, commandArgs, env = {}) {
  const r = spawnSync(command, commandArgs, {cwd: root, encoding: 'utf8', env: {...process.env, ...env}});
  return {ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim()};
}

function fail(message) {
  console.error(`ERROR ${message}`);
  process.exit(1);
}

if (!version || !VERSION_PATTERN.test(version)) fail('usage: npm run release -- vX.Y.Z [--dry-run] [--date=YYYY-MM-DD]');
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(`--date must be YYYY-MM-DD: ${date}`);
const existing = fs.readdirSync(notesDir).find((f) => f.endsWith(`-${version}.md`));
if (existing) fail(`release note for ${version} already exists: release-notes/${existing}`);

// Commits since the last release tag.
const lastTag = sh('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*']);
const since = lastTag.ok ? lastTag.out : null;
const sinceDate = since ? sh('git', ['log', '-1', '--format=%cI', since]).out : null;
const log = sh('git', ['log', '--format=%an%x1f%s%x1f%b%x1e', ...(since ? [`${since}..HEAD`] : [])]);
const commits = log.out
  .split('\x1e')
  .map((entry) => entry.trim())
  .filter(Boolean)
  .map((entry) => {
    const [author, subject, body = ''] = entry.split('\x1f');
    return {author, subject, body};
  });
const changes = changeSubjects(commits);
const dependencyUpdates = parseDependencyBumps(
  commits.filter((c) => /dependabot/i.test(c.author)).map((c) => `${c.subject}\n${c.body}`),
);

// Security fixes: local records first, then Dependabot alerts fixed since the last release.
const records = fs.existsSync(fixesFile) ? JSON.parse(fs.readFileSync(fixesFile, 'utf8')) : [];
const unreleased = records.filter((r) => r.release === null);
let fromAlerts = [];
const token = process.env.DEPENDABOT_ALERTS_TOKEN;
const repo = process.env.GITHUB_REPOSITORY || sh('gh', ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).out;
if (repo) {
  const alerts = sh(
    'gh',
    ['api', '--paginate', '--slurp', `repos/${repo}/dependabot/alerts?state=fixed&per_page=100`],
    token ? {GH_TOKEN: token} : {},
  );
  if (alerts.ok) {
    const list = JSON.parse(alerts.out || '[]').flat(); // --slurp: one array per page
    const since = sinceDate ? new Date(sinceDate) : null;
    fromAlerts = list
      .filter((a) => a.fixed_at && (!since || new Date(a.fixed_at) > since))
      .map(alertToRecord)
      .filter((r) => r.id && r.package);
  } else {
    console.warn(`WARN could not read Dependabot alerts for ${repo} (${alerts.err.split('\n')[0]}); using security/fixes.json only`);
  }
} else {
  console.warn('WARN no GitHub repository found; using security/fixes.json only');
}
const securityFixes = mergeRecords(unreleased, fromAlerts);

const note = renderReleaseNote({version, date, changes, dependencyUpdates, securityFixes});
if (dryRun) {
  console.log(note);
  process.exit(0);
}

const file = path.join(notesDir, `${date}-${version}.md`);
fs.writeFileSync(file, note);

// Mark local records released; keep Dependabot-only fixes in the history too.
const known = new Set(records.map((r) => `${r.id}|${r.package}`));
for (const r of records) if (r.release === null) r.release = version;
for (const r of fromAlerts) {
  if (!known.has(`${r.id}|${r.package}`)) records.push({...r, release: version});
}
fs.writeFileSync(fixesFile, `${JSON.stringify(records, null, 2)}\n`);

console.log(`wrote ${path.relative(root, file)} (${securityFixes.length} security fixes since ${since ?? 'the first commit'})`);
