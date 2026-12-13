---
title: Snowflake
description: "The analytics data warehouse: raw, staging, and mart databases, virtual warehouses, and cost controls."
service: snowflake
capability: warehouse
tier: tier-1
owner: Warehouse Platform Team
tags: [snowflake, warehouse, analytics, cost]
last_reviewed: 2026-12-01
---

## Overview

Snowflake is the analytics warehouse. Fivetran and Kafka load into the `RAW` database, dbt
builds `STAGING` and `MARTS`, and BI tools and data scientists query the marts.

Workloads use separate virtual warehouses, so that one workload cannot slow another:

| Warehouse | Workload | Size | Multi-cluster |
|-----------|----------|------|---------------|
| `LOADING_WH` | Fivetran, Kafka connector | SMALL | 1-2 |
| `TRANSFORM_WH` | dbt, Airflow SQL tasks | LARGE | 1-3 |
| `BI_WH` | Dashboards | MEDIUM | 1-4 |
| `ADHOC_WH` | Analysts, notebooks | MEDIUM | 1 |

| | |
|---|---|
| **Environments** | Account `PROD` and account `DEV` |
| **On-call rotation** | `warehouse-platform` |
| **SLO** | Dashboard queries below 10 seconds (p95); marts fresh by 07:00 UTC |

## Dependencies

| Depends on | Why | Impact when it fails |
|------------|-----|----------------------|
| SSO (Okta) | User login | Users cannot log in; service users with key pairs still work |
| Snowflake service (cloud region) | Everything | Platform down; check `https://status.snowflake.com` |
| Resource monitors | Credit limits | A monitor can suspend warehouses when the quota is used |

| Used by | Impact when this service fails |
|---------|-------------------------------|
| [dbt](../warehouse/dbt.md), [Airflow](../data-integration/airflow.md) | Transformations fail |
| [Fivetran](../data-integration/fivetran.md), [Kafka](../data-integration/kafka.md) | Loads fail and fall behind |
| BI dashboards | Users see errors or old data |

## Dashboards & Logs

- **Snowsight**: `https://app.snowflake.com` (account `PROD`)
- **Dashboard**: Grafana "Snowflake Usage" (`https://grafana.example.com/d/snowflake-usage`)
- **Query history**: `SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY` (up to 45 minutes delay) or `INFORMATION_SCHEMA.QUERY_HISTORY()` (real time)
- **Login history**: `SNOWFLAKE.ACCOUNT_USAGE.LOGIN_HISTORY`

## Alerts

### SnowflakeWarehouseQueueing

**Severity**: S2 for `BI_WH` and `TRANSFORM_WH`, S3 for others

**Meaning**: Queries wait in the queue for more than 2 minutes. The warehouse does not have
enough compute for the load.

**First actions**:

1. Find the queued and running queries:

   ```sql
   SELECT query_id, user_name, execution_status, queued_overload_time / 1000 AS queued_s,
          total_elapsed_time / 1000 AS elapsed_s, left(query_text, 100)
   FROM TABLE(information_schema.query_history_by_warehouse(
     warehouse_name => '<WAREHOUSE>', result_limit => 200))
   WHERE execution_status IN ('RUNNING', 'QUEUED') ORDER BY start_time;
   ```

2. If one query takes all the compute, contact its owner or cancel it: `SELECT SYSTEM$CANCEL_QUERY('<query_id>');`
3. If the load is real, scale out for a limited time with [Resize or scale a warehouse](../api/update-warehouse.api.mdx), for example `max_cluster_count: 4`, `revert_after_minutes: 120`.
4. Write the change in the incident channel. The API reverts it after the set time.

### SnowflakeCreditUsageSpike

**Severity**: S3 (daily credits above 150% of the 30-day average), S2 (resource monitor above 90%)

**Meaning**: Credit use is much higher than usual. At 100% of a resource monitor quota,
Snowflake suspends the warehouses it controls.

**First actions**:

1. Find the warehouse and the users:

   ```sql
   SELECT warehouse_name, sum(credits_used) AS credits
   FROM snowflake.account_usage.warehouse_metering_history
   WHERE start_time > dateadd(day, -1, current_timestamp()) GROUP BY 1 ORDER BY 2 DESC;
   ```

2. Look for a warehouse that does not auto-suspend, a runaway loop, or a backfill.
3. If the cause is a runaway job, [suspend the warehouse](../api/suspend-warehouse.api.mdx) or [pause the pipeline](../api/pause-pipeline.api.mdx).
4. Before you increase a resource monitor quota, get approval from the Warehouse Platform Team lead.

### SnowflakeTaskFailed

**Severity**: S3

**Meaning**: A Snowflake task (scheduled SQL) failed.

**First actions**:

1. Get the error:

   ```sql
   SELECT name, state, error_message, scheduled_time
   FROM TABLE(information_schema.task_history(
     scheduled_time_range_start => dateadd(hour, -6, current_timestamp())))
   WHERE state = 'FAILED' ORDER BY scheduled_time DESC;
   ```

2. Fix the cause (permissions, object dropped, warehouse suspended), then run it: `EXECUTE TASK <name>;`

### SnowflakeLoginFailuresHigh

**Severity**: S2

**Meaning**: Many failed logins in 15 minutes. Either a service credential is wrong (rotation,
expired key) or someone tries to guess passwords.

**First actions**:

1. Find the users and the source IPs:

   ```sql
   SELECT user_name, client_ip, error_message, count(*)
   FROM snowflake.account_usage.login_history
   WHERE is_success = 'NO' AND event_timestamp > dateadd(hour, -1, current_timestamp())
   GROUP BY 1, 2, 3 ORDER BY 4 DESC;
   ```

2. If it is a service user with a known IP, check its credential rotation.
3. If the IPs are unknown, tell the security team at once and follow their instructions. Do not disable users without them.

## Troubleshooting

### A query is slow

1. Open the query profile in Snowsight. Look for "Bytes spilled to remote storage" (warehouse too small) and poor partition pruning (missing filters on the clustering key).
2. For a dbt model, ask the owner to add incremental logic or a clustering key.

### Restore data that was dropped or changed

1. Time Travel (up to the retention period, 1 day by default and 30 days for marts):

   ```sql
   CREATE TABLE <db>.<schema>.<table>_restore CLONE <db>.<schema>.<table>
     AT (TIMESTAMP => '<time before the change>'::timestamp_ltz);
   ```

2. For a dropped table: `UNDROP TABLE <db>.<schema>.<table>;`
3. Compare row counts before you swap: `ALTER TABLE <table> SWAP WITH <table>_restore;`

## Escalation

| Level | Contact | When |
|-------|---------|------|
| 1 | `warehouse-platform` on-call | First page for every alert |
| 2 | Warehouse Platform Team lead | Quota increase, S2 not fixed in 30 minutes |
| 3 | Snowflake support (severity 1 case) | Service outage, account-level problems |
| Security | Security on-call | Login failure spikes from unknown IPs |
