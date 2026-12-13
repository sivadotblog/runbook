---
# Copy this file to docs/<capability>/<service>.md, then replace every <...> value.
# Rules: specs/001-data-platform-runbooks/contracts/runbook-format.md. Check with `npm run validate`.
title: <Service name>
description: <One sentence: what the service does for the platform.>
service: <service-file-name>            # kebab-case, equals the file name without .md
capability: <databases | data-integration | warehouse>   # equals the parent folder
tier: <tier-1 | tier-2 | tier-3>
owner: <Owning team>
tags: [<tag>, <tag>]
last_reviewed: <YYYY-MM-DD>
---

## Overview

<What the service does, who uses it, and what breaks for users when it is down.>

| | |
|---|---|
| **Environments** | <prod, staging> |
| **Hosting** | <where it runs> |
| **On-call rotation** | <rotation name> |
| **SLO** | <for example: 99.9% availability; data fresh within 60 minutes> |

## Dependencies

| Depends on | Why | Impact when it fails |
|------------|-----|----------------------|
| <service> | <reason> | <effect> |

| Used by | Impact when this service fails |
|---------|-------------------------------|
| <service> | <effect> |

## Dashboards & Logs

- **Dashboard**: <link>
- **Logs**: <query or link>
- **Metrics**: <link>

## Alerts

<!-- One H3 per alert, named exactly as in the alerting system. If none: "No alerts defined." -->

### <AlertName>

**Severity**: <S1 | S2 | S3 | S4>

**Meaning**: <What the alert detects and why it matters.>

**First actions**:

1. <Check ...>
2. <Do ...>
3. <If not fixed in N minutes, escalate.>

## Troubleshooting

### <Symptom or task>

<Steps, commands, and queries.>

## Escalation

| Level | Contact | When |
|-------|---------|------|
| 1 | <on-call rotation> | <first page> |
| 2 | <team lead / vendor support> | <condition> |
