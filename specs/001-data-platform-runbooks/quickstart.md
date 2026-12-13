# Quickstart Validation: Data Platform Runbooks Site

## Prerequisites

Node 22 (`nvm use`), npm.

```bash
npm ci
```

## Scenario 1: Runbooks (US1)

```bash
npm run validate          # expect: "7 runbooks OK", exit 0
npm run build && npm run serve
```

Open `http://localhost:3000/runbook/`. Expect capability groups. Open Databases > PostgreSQL.
Expect sections Overview to Escalation and alert `PostgresReplicationLagHigh`. Search
"replication lag": PostgreSQL is in the results.

Negative check: delete `## Escalation` from a copy of a runbook; `npm run validate` exits 1
and names the file.

## Scenario 2: API reference (US2)

Open `/runbook/api`. Expect a row for each API in `openapi/apis.json`. Open
`/runbook/api/ops`: expect tag groups and an operation page for "Pause a pipeline". From the
Airflow runbook, follow the "Pause pipeline" link. From the dbt runbook, follow the
"Get downstream lineage" link to `/runbook/api/lineage/get-downstream`.

Remote spec: set the `spec` of an entry in `openapi/apis.json` to a URL, then `npm run build`.

## Scenario 3: LLM output (US3)

```bash
npm run check-build
curl -s localhost:3000/runbook/llms.txt | head
curl -s localhost:3000/runbook/databases/postgresql.md | head
```

Expect llmstxt.org index; raw Markdown with front matter.

## Scenario 4: Release notes feed (US4)

```bash
curl -s localhost:3000/runbook/release-notes/rss.xml | grep '<title>'
```

Expect the `v1.0.0` entry.

## Scenario 5: Vulnerability flow (US5)

```bash
npm run security:fix -- --dry-run
npm run release -- v9.9.9 --dry-run
```

Expect an audit summary, then a release note on stdout with a `## Security fixes` section.
