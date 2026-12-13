# Contract: Runbook Format

A file is a runbook when it is a `.md` file directly inside `docs/databases/`,
`docs/data-integration/`, or `docs/warehouse/`, and its name is not `index.md`.

```markdown
---
title: PostgreSQL
description: Primary OLTP database clusters for platform metadata and application data.
service: postgresql
capability: databases
tier: tier-1
owner: Database Platform Team
tags: [database, postgresql, oltp]
last_reviewed: 2026-12-01
---

## Overview
## Dependencies
## Dashboards & Logs
## Alerts

### PostgresReplicationLagHigh

**Severity**: S2
**Meaning**: ...
**First actions**:

1. ...

## Troubleshooting
## Escalation
```

`npm run validate` exit codes: `0` all runbooks valid (warnings allowed), `1` one or more
errors. Each error line: `ERROR <relative path>: <message>`.
