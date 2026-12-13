---
title: Fivetran
description: Managed ELT connectors that load SaaS and database sources (Salesforce, Oracle, PostgreSQL) into Snowflake.
service: fivetran
capability: data-integration
tier: tier-2
owner: Data Integration Team
tags: [fivetran, elt, connectors, saas]
last_reviewed: 2026-12-01
---

## Overview

Fivetran runs managed connectors that copy data from SaaS applications (Salesforce, NetSuite,
Zendesk) and databases ([Oracle](../databases/oracle.md), [PostgreSQL](../databases/postgresql.md))
into raw schemas in [Snowflake](../warehouse/snowflake.md). dbt models build on these raw
schemas.

When a connector fails, its raw tables stop updating, and the dbt source freshness checks
fail later.

| | |
|---|---|
| **Environments** | prod (one Fivetran account, destination `SNOWFLAKE_PROD`) |
| **Hosting** | Fivetran SaaS; database connectors through an SSH tunnel host |
| **Destination** | Snowflake database `RAW`, warehouse `LOADING_WH`, role `FIVETRAN_ROLE` |
| **On-call rotation** | `data-integration` |
| **SLO** | Tier-1 connectors fresh within 2 hours; others within 24 hours |

## Dependencies

| Depends on | Why | Impact when it fails |
|------------|-----|----------------------|
| Source system credentials | Connector authentication | Sync fails with auth errors |
| SSH tunnel host | Access to on-premises databases | Database connectors fail |
| [Snowflake](../warehouse/snowflake.md) `LOADING_WH` | Load into the destination | Syncs fail at the write step |

| Used by | Impact when this service fails |
|---------|-------------------------------|
| [dbt](../warehouse/dbt.md) | Source freshness fails; models use old data |
| BI dashboards | Reports show old numbers |

## Dashboards & Logs

- **Fivetran dashboard**: `https://fivetran.com/dashboard/connectors`
- **Sync logs**: Snowflake `FIVETRAN_LOG.LOG` table (Fivetran Platform connector)
- **Freshness**: Grafana "Ingestion Freshness" (`https://grafana.example.com/d/ingestion-freshness`)
- **API**: [Get a connector](../api/get-connector.api.mdx)

## Alerts

### FivetranConnectorSyncFailed

**Severity**: S2 for tier-1 connectors, S3 for others

**Meaning**: The last sync of a connector failed. Its tables do not update until a sync succeeds.

**First actions**:

1. Get the error with [Get a connector](../api/get-connector.api.mdx) (`last_error`) or in the Fivetran dashboard.
2. If the error is an authentication error, ask the source owner for new credentials and update the connector.
3. If the error is a timeout or a network error, start a sync with [Start a connector sync](../api/sync-connector.api.mdx) (`full_resync: false`).
4. If the error is on the Snowflake side (warehouse suspended, permission), see [Snowflake](../warehouse/snowflake.md).

### FivetranSchemaChangeBlocked

**Severity**: S3

**Meaning**: The source added or changed columns, and the connector schema change policy
blocks them. New columns do not load.

**First actions**:

1. In the dashboard, open the connector **Schema** tab and read the blocked change.
2. Ask the owner of the downstream dbt models if they need the column.
3. Allow the column, then start a sync. For type changes, a table resync can be needed.

### FivetranSyncDelayed

**Severity**: S3 (tier-1 connector above 2 hours behind)

**Meaning**: The connector is not failing but has not finished a sync in the expected time.

**First actions**:

1. Check if a sync is in progress and how long it runs. A historical resync can take hours.
2. Check the source for rate limits (Salesforce API limits are common).
3. Check `LOADING_WH` for queueing in [Snowflake](../warehouse/snowflake.md).

### FivetranMonthlyActiveRowsSpike

**Severity**: S4

**Meaning**: A connector loads far more rows than usual. This raises cost and often means a
source bug or a full table update.

**First actions**:

1. Find the table with the spike in `FIVETRAN_LOG.INCREMENTAL_MAR`.
2. Ask the source owner if a bulk update ran.
3. If the spike continues without a reason, pause the table sync in the dashboard and open a ticket.

## Troubleshooting

### Full or table resync

Use only when incremental state is corrupt or data is missing. A full resync re-reads the
whole source and can take hours.

1. Tell the owners of downstream models.
2. Call [Start a connector sync](../api/sync-connector.api.mdx) with `full_resync: true` and, if possible, a short `tables` list.
3. Watch the job with [Get a job](../api/get-job.api.mdx).

### Oracle connector (LogMiner) errors

- `ORA-01291: missing logfile`: the archive logs were deleted before the connector read them. A table resync is needed. Ask the Oracle DBAs to keep archive logs longer.
- Connector is slow: check redo volume on the source and the SSH tunnel host CPU.

## Escalation

| Level | Contact | When |
|-------|---------|------|
| 1 | `data-integration` on-call | First page for every alert |
| 2 | Data Integration Team lead | Tier-1 connector down for more than 4 hours, full resyncs |
| 3 | Fivetran support (`support@fivetran.com`, priority "urgent") | Platform issues, connector bugs |
