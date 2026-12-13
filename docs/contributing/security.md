---
title: Vulnerability management
description: How the site finds, fixes, records, and reports vulnerable dependencies.
sidebar_position: 2
---

# Vulnerability management

The site depends on npm packages and GitHub Actions. Known vulnerabilities (CVEs and GitHub
advisories) are found and fixed automatically. Each fix is recorded and appears in the next
release note with no manual writing.

## How it works

| Step | What | Where |
|------|------|-------|
| Find | Dependabot alerts scan npm and GitHub Actions dependencies. | Repository settings |
| Fix (simple) | Dependabot security updates open a pull request when a direct upgrade fixes an advisory. | `.github/dependabot.yml` |
| Fix (maximum effort) | A daily workflow fixes what Dependabot cannot, such as transitive packages whose parent package has not released a fix yet. | `.github/workflows/security-fix.yml` |
| Gate | CI fails on high or critical advisories in production dependencies. | `npm run audit:gate` |
| Record | Each fix is written to `security/fixes.json`. | `npm run security:fix` |
| Report | The release note lists every fix: advisory, CVE, severity, package, versions. | `npm run release` |

## The fix loop

`npm run security:fix -- --verify="npm run build"` does this:

1. Runs `npm audit fix` (no `--force`). This takes updates inside the version ranges that
   packages allow. If the build fails after it, the change is undone.
2. For each package that is still vulnerable, most severe first, it tries candidate versions in
   this order:
   1. the newest safe version in the same major version,
   2. the newest safe version of each higher major version, smallest jump first.
3. Each candidate goes into `package.json` `overrides`:
   - a global pin when every installed copy is vulnerable,
   - otherwise a nested pin only under the parent packages that use a vulnerable copy, so that
     safe copies are not changed.
4. A candidate is kept only if `npm install` works, the advisory is gone, and the build
   passes. Otherwise it is undone and the next candidate is tried (up to `--max-attempts`,
   default 5).
5. Fixes are appended to `security/fixes.json`. Packages with no working fix are listed in the
   summary.

Use `--dry-run` to see the advisories and the candidate versions without changes.

## When no fix works

If a high or critical advisory has no fixed version, or every fixed version breaks the site:

1. Read the advisory. Decide if the vulnerable code runs in this site. Most build-time packages
   never run in the browser and never get untrusted input.
2. If the risk is acceptable for a short time, add an entry to
   `security/audit-allowlist.json` with a `reason` and an `expires` date no more than 30 days
   ahead.
3. Open an issue upstream, or upgrade the parent package when it releases a fix.

Expired allowlist entries fail CI, so each exception is reviewed again.

## Remove old overrides

Overrides stay until someone removes them. When a parent package releases a version that
fixes the advisory, remove the override, run `npm install`, and check that
`npm run audit:gate` still passes.
