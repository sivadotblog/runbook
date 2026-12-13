import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDependencyBumps,
  changeSubjects,
  alertToRecord,
  mergeRecords,
  renderReleaseNote,
  VERSION_PATTERN,
} from './release.mjs';

test('VERSION_PATTERN', () => {
  assert.ok(VERSION_PATTERN.test('v1.2.3'));
  assert.ok(!VERSION_PATTERN.test('1.2.3'));
  assert.ok(!VERSION_PATTERN.test('v1.2'));
});

test('parseDependencyBumps: single and grouped Dependabot messages', () => {
  const bumps = parseDependencyBumps([
    'chore(deps): bump sass from 1.109.0 to 1.110.0',
    'Bump the docusaurus group with 2 updates\n\nBumps [@docusaurus/core](https://github.com/facebook/docusaurus) from 3.10.2 to 3.10.3.\nBumps [@docusaurus/preset-classic](https://x) from 3.10.2 to 3.10.3.',
    'chore(deps): bump sass from 1.110.0 to 1.111.0',
  ]);
  assert.deepEqual(bumps, [
    {name: '@docusaurus/core', from: '3.10.2', to: '3.10.3'},
    {name: '@docusaurus/preset-classic', from: '3.10.2', to: '3.10.3'},
    {name: 'sass', from: '1.109.0', to: '1.111.0'},
  ]);
});

test('changeSubjects drops bots, merges, and release commits', () => {
  const subjects = changeSubjects([
    {author: 'Siva', subject: 'docs: add Kafka alert'},
    {author: 'dependabot[bot]', subject: 'chore(deps): bump x from 1 to 2'},
    {author: 'Siva', subject: 'Merge pull request #3 from a/b'},
    {author: 'github-actions[bot]', subject: 'chore(release): v1.0.0'},
  ]);
  assert.deepEqual(subjects, ['docs: add Kafka alert']);
});

test('alertToRecord maps the Dependabot alert API shape', () => {
  const record = alertToRecord({
    fixed_at: '2026-12-10T10:00:00Z',
    dependency: {package: {name: 'uuid'}},
    security_advisory: {ghsa_id: 'GHSA-w5hq-g745-h8pq', cve_id: 'CVE-2026-1', summary: 'Bounds check'},
    security_vulnerability: {severity: 'medium', vulnerable_version_range: '< 11.1.1', first_patched_version: {identifier: '11.1.1'}},
  });
  assert.equal(record.severity, 'moderate');
  assert.equal(record.method, 'dependabot');
  assert.deepEqual(record.to, ['11.1.1']);
  assert.equal(record.fixed_on, '2026-12-10');
});

test('mergeRecords: first record wins, sorted by severity', () => {
  const r = (id, pkg, severity, method) => ({id, package: pkg, severity, method});
  const merged = mergeRecords([r('G1', 'a', 'moderate', 'override')], [r('G1', 'a', 'moderate', 'dependabot'), r('G2', 'b', 'critical', 'dependabot')]);
  assert.deepEqual(merged.map((x) => `${x.id}:${x.method}`), ['G2:dependabot', 'G1:override']);
});

test('renderReleaseNote with and without security fixes', () => {
  const empty = renderReleaseNote({version: 'v1.0.1', date: '2026-12-12', changes: [], dependencyUpdates: [], securityFixes: []});
  assert.match(empty, /No security fixes in this release\./);
  assert.match(empty, /^---\ntitle: v1\.0\.1\nslug: v1\.0\.1\n/);
  assert.match(empty, /tags: \[release\]/);

  const note = renderReleaseNote({
    version: 'v1.1.0',
    date: '2026-12-12',
    changes: ['feat: x'],
    dependencyUpdates: [{name: 'sass', from: '1.0.0', to: '1.1.0'}],
    securityFixes: [
      {id: 'GHSA-1', url: 'https://github.com/advisories/GHSA-1', cve: 'CVE-1', severity: 'critical', package: 'p', from: ['0.7.5'], to: ['0.8.3'], title: 'a | b <script>{x}'},
    ],
  });
  assert.match(note, /1 security fix \(1 critical\)/);
  assert.match(note, /\| \[GHSA-1\]\(https:\/\/github.com\/advisories\/GHSA-1\) \| CVE-1 \| critical \| `p` \| `0\.8\.3` \| `0\.7\.5` \| a \\\| b &lt;script&gt;\\\{x\\\} \|/);
  assert.doesNotMatch(note, /<script>/);
  assert.match(note, /tags: \[release, security\]/);
});
