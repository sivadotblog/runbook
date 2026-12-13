---
slug: /
title: Data Platform Runbooks
description: Start here during an incident. Find the service, find the alert, follow the first actions.
sidebar_label: Home
sidebar_position: 1
---

# Data Platform Runbooks

Runbooks for every service that the data platform team runs. Each runbook tells the on-call
engineer what the service does, what it depends on, where to look, what each alert means,
and whom to call.

## Service catalog

| Capability | Service | Tier | Runbook |
|------------|---------|------|---------|
| Databases | PostgreSQL | tier-1 | [PostgreSQL](./databases/postgresql.md) |
| Databases | Oracle | tier-1 | [Oracle](./databases/oracle.md) |
| Data Integration | Kafka | tier-1 | [Kafka](./data-integration/kafka.md) |
| Data Integration | Fivetran | tier-2 | [Fivetran](./data-integration/fivetran.md) |
| Data Integration | Airflow | tier-1 | [Airflow](./data-integration/airflow.md) |
| Warehouse | Snowflake | tier-1 | [Snowflake](./warehouse/snowflake.md) |
| Warehouse | dbt | tier-2 | [dbt](./warehouse/dbt.md) |

## During an incident

1. Find the alert name in the page that paged you.
2. Search for the alert name (press <kbd>Ctrl</kbd> + <kbd>K</kbd>), or open the service runbook above.
3. Read **Severity** and **Meaning** to confirm the impact.
4. Do the **First actions** in order. Write what you did in the incident channel.
5. If the first actions do not fix the problem in the stated time, follow **Escalation**.

Every runbook has the same sections in the same order: Overview, Dependencies,
Dashboards & Logs, Alerts, Troubleshooting, Escalation.

## Severity levels

| Severity | Meaning | Response |
|----------|---------|----------|
| S1 | Platform down or data loss in progress. | Page on-call now. Incident commander required. |
| S2 | Major degradation. SLAs at risk within 1 hour. | Page on-call. Start within 15 minutes. |
| S3 | Partial degradation. No SLA risk yet. | Fix in business hours, same day. |
| S4 | Warning or capacity trend. | Ticket for the owning team. |

## API reference

Runbook steps call two APIs. The [Data Platform Operations API](./api/ops/index.md) takes
actions: pause a pipeline, start a backfill, resize a warehouse. The
[Data Lineage API](./api/lineage/index.md) finds what an incident affects. The
[API Reference](./api/index.md) lists every API.

## Access for LLMs and scripts

This site publishes plain-text copies of all content:

- [`llms.txt`](pathname:///llms.txt): an index of every page, in the [llms.txt](https://llmstxt.org) format.
- [`llms-full.txt`](pathname:///llms-full.txt): all runbooks, API pages, and OpenAPI documents in one file.
- Any page as Markdown: add `.md` to the page URL, for example
  [`databases/postgresql.md`](pathname:///databases/postgresql.md).
- `openapi/<api>.json`: the OpenAPI document of each API, for example
  [`openapi/ops.json`](pathname:///openapi/ops.json).

## Release notes

Changes to the runbooks and the site, including security fixes, are in the
[Release Notes](/release-notes). Subscribe with the [RSS feed](pathname:///release-notes/rss.xml).
