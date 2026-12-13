# Data Platform Runbooks

Operational runbooks for the data platform (databases, data integration, warehouse), built
with [Docusaurus](https://docusaurus.io) in the style of
[runbooks.gitlab.com](https://runbooks.gitlab.com).

- **Runbooks**: one page per service, same six sections every time, checked in CI.
- **API reference**: one or more APIs, each listed in `openapi/apis.json` with its OpenAPI
  document (a file or a URL). `scripts/gen-api-docs.mjs` makes one Markdown page per operation.
- **LLM-readable**: `llms.txt`, `llms-full.txt`, and a raw `.md` copy of every page.
- **Release notes**: a blog with RSS and Atom feeds; security fixes are listed automatically.
- **Vulnerability management**: Dependabot plus a daily fix workflow that tries harder than
  `npm audit fix`, and records every fix.

## Quick start

```bash
nvm use            # Node 22
npm ci
npm start          # http://localhost:3000/runbook/
```

## Common tasks

| Task | Command |
|------|---------|
| Add a runbook | Copy `templates/runbook.md` to `docs/<capability>/<service>.md`, then `npm run validate` |
| Check runbooks | `npm run validate` |
| Run script tests | `npm test` |
| Build and check output | `npm run build && npm run check-build` |
| Add an API, or use a live OpenAPI document | Add `{"id": "<id>", "spec": "<file or URL>"}` to `openapi/apis.json`, then `npm run gen-api` |
| Fix vulnerabilities | `npm run security:fix -- --verify="npm run build"` (see `--dry-run`) |
| CI vulnerability gate | `npm run audit:gate` |
| Preview a release note | `npm run release -- v1.1.0 --dry-run` |

Full guides are in the site: **Contributing** > *Write a runbook*, *Vulnerability management*,
*Release process*.

## Layout

```text
docs/                 runbooks (databases/, data-integration/, warehouse/) and guides
docs/api/             generated API pages, sidebar, manifest (git-ignored; `npm run gen-api`)
openapi/apis.json     the APIs in the reference: id (URL path) + OpenAPI document (file or URL)
openapi/*.json        sample OpenAPI documents (ops, lineage)
release-notes/        release notes (blog) -> /release-notes, rss.xml, atom.xml
security/             fixes.json (fix history), audit-allowlist.json (time-limited exceptions)
templates/runbook.md  runbook template
plugins/llms-export.mjs   writes llms.txt, llms-full.txt, openapi/<id>.json, and .md copies
scripts/              validate, check-build, security-fix, audit-gate, release (+ tests)
specs/                Spec Kit: spec, plan, tasks, contracts for this site
.specify/             Spec Kit constitution and templates
```

## Dependencies

Stock Docusaurus 3 (classic preset) plus only what a requirement needs:

| Package | Why |
|---------|-----|
| `@docusaurus/core`, `@docusaurus/preset-classic`, `react`, `react-dom`, `@mdx-js/react`, `prism-react-renderer`, `clsx` | Docusaurus itself |
| `@easyops-cn/docusaurus-search-local` | Offline full-text search (no external service) |

The scripts, the API page generator, and the LLM export plugin use only Node.js built-ins.

The API reference does not use `docusaurus-plugin-openapi-docs`. That plugin depends on
`postman-collection`, which pins a vulnerable `@faker-js/faker` (GHSA-qxc2-j82w-r537) that cannot
be upgraded. Our generator is about 400 lines and makes plain Markdown pages, so the build
checks runbook links to API pages, and the `.md` copies need no extra step.

`package.json` sets `browserslist`. Do not remove it: without it, Babel targets ES5 and adds
ES-module helper imports to CommonJS dependencies. The client build can then fail with
`Cannot get final name for export '__esModule'` (this broke the build with the earlier OpenAPI
theme).

## GitHub setup

The workflows are in `.github/workflows/`:

| Workflow | When | What |
|----------|------|------|
| `ci.yml` | Pull requests, pushes to `main` | validate, test, audit gate, build, check output; deploy to Pages when enabled |
| `security-fix.yml` | Daily, or by hand | fix loop with build verification; opens the `security/auto-fix` pull request |
| `release.yml` | By hand (version input) | release note, tag, GitHub release, deploy |

Repository settings:

1. **Dependabot**: Settings > Code security: turn on *Dependabot alerts* and *Dependabot
   security updates*.
2. **Pull requests from Actions**: Settings > Actions > General: select *Allow GitHub Actions
   to create and approve pull requests* (needed by `security-fix.yml`).
3. **Pages** (optional): Settings > Pages > Source: *GitHub Actions*. Then set the repository
   variable `DEPLOY_PAGES` to `true`.
   **Warning:** on a private repository, GitHub Pages needs a paid plan, and the site is
   public on the internet unless the organization uses GitHub Enterprise Cloud with
   private Pages.
4. **Release notes from Dependabot alerts** (optional): add the secret
   `DEPENDABOT_ALERTS_TOKEN`, a fine-grained token with *Dependabot alerts: read*.

Pull requests that `GITHUB_TOKEN` opens do not start CI. The security workflow builds the
site before it opens the pull request. To run the CI checks on it too, close and reopen the
pull request, or push a commit to it.

## Spec Kit

This repository was built with [GitHub Spec Kit](https://github.com/github/spec-kit). The
constitution is `.specify/memory/constitution.md`. The feature artifacts are in
`specs/001-data-platform-runbooks/`. For a new feature, use `/speckit-specify`, then
`/speckit-plan`, `/speckit-tasks`, and `/speckit-implement`.
