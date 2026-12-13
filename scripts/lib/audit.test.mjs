import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  satisfies,
  compareVersions,
  parseAudit,
  lockVersions,
  dependentsOf,
  candidateVersions,
  fixRecords,
} from './audit.mjs';

test('satisfies: advisory range forms', () => {
  assert.equal(satisfies('0.7.5', '<0.8.3'), true);
  assert.equal(satisfies('0.8.3', '<0.8.3'), false);
  assert.equal(satisfies('4.3.0', '>=4.0.0 <4.3.1'), true);
  assert.equal(satisfies('5.6.0', '>=4.0.0 <4.3.1'), false);
  assert.equal(satisfies('1.0.0', '<0.5.0 || >=1.0.0 <1.0.1'), true);
  assert.equal(satisfies('14.0.5', '<=14.0.5'), true);
  assert.equal(satisfies('2.0.0', '*'), true);
});

test('compareVersions: prerelease is lower than release', () => {
  assert.ok(compareVersions('1.0.0-beta.1', '1.0.0') < 0);
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
});

test('parseAudit keeps only packages with their own advisories', () => {
  const report = {
    auditReportVersion: 2,
    vulnerabilities: {
      sockjs: {name: 'sockjs', severity: 'high', isDirect: false, via: ['websocket-driver'], nodes: ['node_modules/sockjs']},
      'websocket-driver': {
        name: 'websocket-driver',
        severity: 'critical',
        isDirect: false,
        nodes: ['node_modules/websocket-driver'],
        via: [
          {source: 1, name: 'websocket-driver', title: 'DoS', url: 'https://github.com/advisories/GHSA-c4gv-fww2-jp3r', severity: 'critical', range: '<0.8.0'},
        ],
      },
    },
  };
  const advisories = parseAudit(report);
  assert.equal(advisories.length, 1);
  assert.equal(advisories[0].id, 'GHSA-c4gv-fww2-jp3r');
  assert.equal(advisories[0].package, 'websocket-driver');
});

const lock = {
  packages: {
    '': {dependencies: {a: '^1.0.0'}},
    'node_modules/a': {version: '1.0.0', dependencies: {'js-yaml': '^4.0.0', b: '^1.0.0'}},
    'node_modules/b': {version: '1.0.0', dependencies: {'js-yaml': '^4.3.0'}},
    'node_modules/b/node_modules/js-yaml': {version: '4.3.0'},
    'node_modules/js-yaml': {version: '5.6.0'},
  },
};

test('lockVersions lists every installed version', () => {
  assert.deepEqual(lockVersions(lock).get('js-yaml'), ['4.3.0', '5.6.0']);
});

test('dependentsOf finds the parent that resolves to a nested node', () => {
  assert.deepEqual(dependentsOf(lock, 'node_modules/b/node_modules/js-yaml'), ['b']);
  assert.deepEqual(dependentsOf(lock, 'node_modules/js-yaml'), ['a']);
});

test('candidateVersions: same major first, then smallest major jump; skip unsafe and prereleases', () => {
  const published = ['0.7.5', '0.8.0', '0.8.3', '1.0.0', '1.2.0', '2.0.0-rc.1', '2.1.0', '3.0.0'];
  assert.deepEqual(candidateVersions(published, ['<0.8.3'], '0.7.5'), ['0.8.3', '1.2.0', '2.1.0', '3.0.0']);
  assert.deepEqual(candidateVersions(published, ['<=1.2.0'], '1.0.0'), ['2.1.0', '3.0.0']);
});

test('fixRecords: one record per advisory and package that is gone', () => {
  const adv = (id, pkg) => ({id, package: pkg, severity: 'high', title: 't', url: `u/${id}`, range: '<1.0.1'});
  const records = fixRecords({
    before: [adv('GHSA-1', 'x'), adv('GHSA-1', 'x'), adv('GHSA-2', 'y')],
    after: [adv('GHSA-2', 'y')],
    versionsBefore: new Map([['x', ['1.0.0', '2.0.0']]]),
    versionsAfter: new Map([['x', ['1.0.1']]]),
    methodFor: () => 'override',
    date: '2026-12-12',
    cves: {'GHSA-1': 'CVE-2026-0001'},
  });
  assert.equal(records.length, 1);
  assert.deepEqual(records[0], {
    id: 'GHSA-1',
    cve: 'CVE-2026-0001',
    severity: 'high',
    package: 'x',
    title: 't',
    url: 'u/GHSA-1',
    from: ['1.0.0'],
    to: ['1.0.1'],
    method: 'override',
    fixed_on: '2026-12-12',
    release: null,
  });
});
