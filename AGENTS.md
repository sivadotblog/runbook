# Instructions for coding agents

This repository is a Docusaurus site of operational runbooks. Read
`.specify/memory/constitution.md` first: it overrides other guidance.

## Rules

- Keep it simple: stock Docusaurus features first. Scripts use Node.js built-ins only.
  A new npm dependency needs a reason in `README.md` > Dependencies.
- Runbooks live in `docs/<capability>/<service>.md` and follow `templates/runbook.md`.
  Keep the six sections in order: Overview, Dependencies, Dashboards & Logs, Alerts,
  Troubleshooting, Escalation.
- Quote a front matter value that contains `: `.
- Link to other docs by relative file path (`../warehouse/snowflake.md`), and to API pages by
  their generated file (`../api/pause-pipeline.api.mdx`), so that broken links fail the build.
- Do not commit `docs/api/` or `build/`. They are generated.
- Do not edit `release-notes/` security sections by hand: `npm run release` generates them.
- Do not remove `browserslist` from `package.json` (see README).

## Before you finish

```bash
npm run validate
npm test
npm run audit:gate
npm run build && npm run check-build
```

## LLM-readable content

After a build, `build/llms.txt` is the index of all pages, `build/llms-full.txt` holds all
content, and every page has a `.md` copy. Use these to read the runbooks as text.
