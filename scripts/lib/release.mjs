// Pure helpers for release notes: parse git history, merge security records, render Markdown.

import {SEVERITY_ORDER} from './audit.mjs';

export const VERSION_PATTERN = /^v\d+\.\d+\.\d+$/;

/** Dependency bumps from Dependabot commit messages ("Bump x from 1.0.0 to 1.0.1"). */
export function parseDependencyBumps(messages) {
  const bumps = new Map();
  for (const message of messages) {
    for (const m of message.matchAll(/bumps? (?:\[)?([@\w./-]+?)(?:\]\([^)]*\))? from ([\w.+-]+) to ([\w.+-]+?)\.?(?=\s|$)/gim)) {
      const [, name, from, to] = m;
      const previous = bumps.get(name);
      bumps.set(name, {name, from: previous?.from ?? from, to});
    }
  }
  return [...bumps.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Commit subjects worth listing: no merges, no release commits, no Dependabot bumps. */
export function changeSubjects(commits) {
  return commits
    .filter((c) => !/\[bot\]$/.test(c.author))
    .map((c) => c.subject.trim())
    .filter((s) => s && !/^Merge (pull request|branch)/.test(s) && !/^chore\(release\)/.test(s));
}

/** Dependabot alert (REST API shape) to a fix record. */
export function alertToRecord(alert) {
  const advisory = alert.security_advisory ?? {};
  const vulnerability = alert.security_vulnerability ?? {};
  const severity = (vulnerability.severity ?? advisory.severity ?? 'moderate').replace('medium', 'moderate');
  return {
    id: advisory.ghsa_id,
    cve: advisory.cve_id ?? null,
    severity,
    package: alert.dependency?.package?.name ?? vulnerability.package?.name,
    title: advisory.summary,
    url: `https://github.com/advisories/${advisory.ghsa_id}`,
    from: vulnerability.vulnerable_version_range ? [vulnerability.vulnerable_version_range] : [],
    to: vulnerability.first_patched_version?.identifier ? [vulnerability.first_patched_version.identifier] : [],
    method: 'dependabot',
    fixed_on: (alert.fixed_at ?? '').slice(0, 10),
    release: null,
  };
}

/** Merge records, first wins per advisory + package; sort by severity, then package. */
export function mergeRecords(...lists) {
  const merged = new Map();
  for (const record of lists.flat()) {
    const key = `${record.id}|${record.package}`;
    if (!merged.has(key)) merged.set(key, record);
  }
  return [...merged.values()].sort(
    (a, b) =>
      SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) ||
      a.package.localeCompare(b.package) ||
      a.id.localeCompare(b.id),
  );
}

// Table cell text from external data (advisory titles): no table breaks, no raw HTML or JSX.
const escapeCell = (value) =>
  String(value)
    .replace(/\|/g, '\\|')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[{}]/g, (c) => `\\${c}`);
const versions = (list) => (list?.length ? list.map((v) => `\`${v}\``).join(', ') : '-');

/** Render a release note (Docusaurus blog post). */
export function renderReleaseNote({version, date, changes, dependencyUpdates, securityFixes}) {
  const counts = SEVERITY_ORDER.map((s) => [s, securityFixes.filter((f) => f.severity === s).length]).filter(
    ([, n]) => n > 0,
  );
  const securityText = securityFixes.length
    ? `${securityFixes.length} security fix${securityFixes.length === 1 ? '' : 'es'} (${counts.map(([s, n]) => `${n} ${s}`).join(', ')})`
    : 'no security fixes';
  const summary = `${changes.length} change${changes.length === 1 ? '' : 's'}, ${dependencyUpdates.length} dependency update${dependencyUpdates.length === 1 ? '' : 's'}, ${securityText}.`;
  const tags = securityFixes.length ? '[release, security]' : '[release]';

  const lines = [
    '---',
    `title: ${version}`,
    `slug: ${version}`,
    `date: ${date}`,
    `description: "Release ${version}: ${summary}"`,
    `tags: ${tags}`,
    'authors: [platform-team]',
    '---',
    '',
    `Release ${version}: ${summary}`,
    '',
    '<!-- truncate -->',
    '',
    '## Changes',
    '',
    ...(changes.length ? changes.map((c) => `- ${c}`) : ['No changes to content or features.']),
    '',
    '## Dependency updates',
    '',
    ...(dependencyUpdates.length
      ? dependencyUpdates.map((d) => `- \`${d.name}\` from \`${d.from}\` to \`${d.to}\``)
      : ['No dependency updates.']),
    '',
    '## Security fixes',
    '',
  ];
  if (securityFixes.length === 0) {
    lines.push('No security fixes in this release.');
  } else {
    lines.push(
      '| Advisory | CVE | Severity | Package | Fixed in | Was | Summary |',
      '|---|---|---|---|---|---|---|',
      ...securityFixes.map(
        (f) =>
          `| [${f.id}](${f.url}) | ${f.cve ?? '-'} | ${f.severity} | \`${f.package}\` | ${versions(f.to)} | ${versions(f.from)} | ${escapeCell(f.title ?? '')} |`,
      ),
    );
  }
  lines.push('');
  return lines.join('\n');
}
