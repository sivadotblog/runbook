// Helpers for npm audit results, package-lock versions, semver ranges, and fix records.
// No dependencies: the semver support covers the ranges that npm advisories use
// (comparators <, <=, >, >=, =, bare versions, "*", "||").

/** Parse "1.2.3" or "1.2.3-beta.1" into comparable parts. Returns null when not a version. */
export function parseVersion(version) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?(?:\+[\w.-]+)?$/.exec(String(version).trim());
  if (!m) return null;
  return {major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ?? null};
}

export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  for (const key of ['major', 'minor', 'patch']) {
    if (x[key] !== y[key]) return x[key] - y[key];
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1; // release > prerelease
  if (y.pre === null) return -1;
  return x.pre < y.pre ? -1 : 1;
}

/** True when `version` is inside an advisory range such as ">=2.0.0 <2.3.1 || <1.0.5". */
export function satisfies(version, range) {
  return String(range)
    .split('||')
    .some((part) => {
      const comparators = part.trim().split(/\s+/).filter(Boolean);
      if (comparators.length === 0) return true;
      return comparators.every((comparator) => {
        if (comparator === '*' || comparator === 'x') return true;
        const m = /^(<=|>=|<|>|=)?\s*(.+)$/.exec(comparator);
        const op = m[1] ?? '=';
        const target = m[2];
        if (!parseVersion(target)) return false;
        const c = compareVersions(version, target);
        return {'<': c < 0, '<=': c <= 0, '>': c > 0, '>=': c >= 0, '=': c === 0}[op];
      });
    });
}

/** GHSA id from an advisory URL, or the last URL segment. */
export function advisoryId(url, source) {
  const m = /(GHSA-[\w-]+)/i.exec(url ?? '');
  return m ? m[1] : String(source ?? url);
}

/**
 * Advisories from `npm audit --json` (report version 2). Only packages that have an
 * advisory of their own ("via" objects); packages that are only affected through a
 * dependency are skipped, because fixing the leaf fixes them.
 * @returns {Array<{id, severity, package, title, url, range, nodes: string[], isDirect: boolean}>}
 */
export function parseAudit(report) {
  const advisories = [];
  for (const [name, vuln] of Object.entries(report?.vulnerabilities ?? {})) {
    for (const via of vuln.via ?? []) {
      if (typeof via !== 'object') continue;
      advisories.push({
        id: advisoryId(via.url, via.source),
        severity: via.severity,
        package: via.name ?? name,
        title: via.title,
        url: via.url,
        range: via.range,
        nodes: vuln.nodes ?? [],
        isDirect: Boolean(vuln.isDirect),
      });
    }
  }
  return advisories;
}

/** Package name from a lockfile path: "node_modules/a/node_modules/@s/b" -> "@s/b". */
export function nameFromLockPath(lockPath) {
  return lockPath.split('node_modules/').pop();
}

/** Map package name -> sorted unique installed versions, from package-lock.json content. */
export function lockVersions(lock) {
  const versions = new Map();
  for (const [lockPath, info] of Object.entries(lock?.packages ?? {})) {
    if (!lockPath || !info.version || info.link) continue;
    const name = nameFromLockPath(lockPath);
    if (!versions.has(name)) versions.set(name, new Set());
    versions.get(name).add(info.version);
  }
  return new Map(
    [...versions].map(([name, set]) => [name, [...set].sort(compareVersions)]),
  );
}

/** All lockfile paths where a package is installed. */
export function lockNodes(lock, name) {
  return Object.keys(lock?.packages ?? {}).filter((p) => p && nameFromLockPath(p) === name);
}

/**
 * Packages (by name) whose dependency on `name` resolves to the lockfile node `nodePath`.
 * Node resolution: from a package at P, a dependency D resolves to the nearest
 * P/node_modules/D, then the parent folders, up to node_modules/D.
 */
export function dependentsOf(lock, nodePath) {
  const packages = lock?.packages ?? {};
  const name = nameFromLockPath(nodePath);
  const result = new Set();
  for (const [lockPath, info] of Object.entries(packages)) {
    const deps = {...info.dependencies, ...info.optionalDependencies, ...info.peerDependencies};
    if (!lockPath || !(name in deps)) continue;
    let dir = lockPath;
    let resolved = null;
    while (true) {
      const candidate = `${dir}/node_modules/${name}`;
      if (packages[candidate]) {
        resolved = candidate;
        break;
      }
      const cut = dir.lastIndexOf('/node_modules/');
      if (cut === -1) break;
      dir = dir.slice(0, cut);
    }
    resolved ??= packages[`node_modules/${name}`] ? `node_modules/${name}` : null;
    if (resolved === nodePath) result.add(nameFromLockPath(lockPath));
  }
  return [...result].sort();
}

/**
 * Candidate fix versions, best first: the newest safe version in the current major,
 * then the newest safe version of each higher major (smallest jump first).
 * Prereleases and versions older than the installed one are never candidates.
 */
export function candidateVersions(published, ranges, installed) {
  const current = parseVersion(installed);
  const safe = published
    .filter((v) => parseVersion(v) && parseVersion(v).pre === null)
    .filter((v) => compareVersions(v, installed) > 0)
    .filter((v) => !ranges.some((range) => satisfies(v, range)))
    .sort(compareVersions);
  const newestPerMajor = new Map();
  for (const v of safe) newestPerMajor.set(parseVersion(v).major, v);
  return [...newestPerMajor.entries()]
    .filter(([major]) => major >= current.major)
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => v);
}

/**
 * Fix records for advisories present before and gone after.
 * @param {ReturnType<typeof parseAudit>} before
 * @param {ReturnType<typeof parseAudit>} after
 */
export function fixRecords({before, after, versionsBefore, versionsAfter, methodFor, date, cves = {}}) {
  const key = (a) => `${a.id}|${a.package}`;
  const remaining = new Set(after.map(key));
  const seen = new Set();
  const records = [];
  for (const adv of before) {
    if (remaining.has(key(adv)) || seen.has(key(adv))) continue;
    seen.add(key(adv));
    records.push({
      id: adv.id,
      cve: cves[adv.id] ?? null,
      severity: adv.severity,
      package: adv.package,
      title: adv.title,
      url: adv.url,
      // Only the installed versions that the advisory affected.
      from: (versionsBefore.get(adv.package) ?? []).filter((v) => !adv.range || satisfies(v, adv.range)),
      to: versionsAfter.get(adv.package) ?? [],
      method: methodFor(adv.package),
      fixed_on: date,
      release: null,
    });
  }
  return records;
}

export const SEVERITY_ORDER = ['critical', 'high', 'moderate', 'low', 'info'];
export const bySeverity = (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
