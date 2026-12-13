---
title: dbt
description: The transformation layer that builds staging and mart models in Snowflake, with tests and source freshness checks.
service: dbt
capability: warehouse
tier: tier-2
owner: Analytics Engineering Team
tags: [dbt, transformation, data-quality, warehouse]
last_reviewed: 2026-12-01
---

## Overview

dbt builds the `STAGING` and `MARTS` databases in [Snowflake](./snowflake.md) from the raw
data that [Fivetran](../data-integration/fivetran.md) and [Kafka](../data-integration/kafka.md)
load. [Airflow](../data-integration/airflow.md) runs dbt on a schedule (pipelines
`dbt_hourly` and `dbt_daily`). Tests and source freshness checks run in the same jobs.

When a dbt job fails, marts are not updated and dashboards show old data. When a test fails,
the data can be wrong.

| | |
|---|---|
| **Environments** | prod (target `prod`), CI (target `ci`, one schema per pull request) |
| **Hosting** | dbt Core in a container, run by Airflow; project repo `analytics-dbt` |
| **Warehouse** | `TRANSFORM_WH` |
| **On-call rotation** | `analytics-engineering` |
| **SLO** | Daily marts finished by 07:00 UTC; tier-1 tests pass |

## Dependencies

| Depends on | Why | Impact when it fails |
|------------|-----|----------------------|
| [Snowflake](./snowflake.md) `TRANSFORM_WH` | Runs all models | Jobs fail or are slow |
| [Airflow](../data-integration/airflow.md) | Schedules jobs | Jobs do not start |
| [Fivetran](../data-integration/fivetran.md), [Kafka](../data-integration/kafka.md) | Raw sources | Freshness checks fail; models use old data |

| Used by | Impact when this service fails |
|---------|-------------------------------|
| BI dashboards, reverse ETL | Old or wrong numbers |

## Dashboards & Logs

- **Run results**: Airflow task logs for `dbt_daily` and `dbt_hourly`; `target/run_results.json` in the artifacts bucket
- **Dashboard**: Grafana "dbt Runs" (`https://grafana.example.com/d/dbt-runs`)
- **Docs site**: `https://dbt-docs.example.com` (lineage)
- **API**: [Get a pipeline](../api/ops/get-pipeline.md) for `dbt_daily`

## Alerts

### DbtJobFailed

**Severity**: S2 for `dbt_daily` before 07:00 UTC, S3 otherwise

**Meaning**: A dbt run ended with model errors. Those models and the models after them were
not built.

**First actions**:

1. Find the failed models in the Airflow task log (`ERROR` lines) or `run_results.json`.
2. Read the compiled SQL error. Common causes: a source column was renamed, a permission is missing, the warehouse is suspended.
3. If the cause is in the source, follow the source runbook ([Fivetran](../data-integration/fivetran.md)).
4. Find the dashboards and models that the failed models feed with [Get downstream lineage](../api/lineage/get-downstream.md), and tell their owners if the data is late.
5. After the fix, rerun only the failed part: `dbt build --select result:error+ --state <artifacts>`.

### DbtTestFailed

**Severity**: S2 for tests tagged `tier1`, S3 for others

**Meaning**: A data test failed: for example duplicate keys, nulls, or broken relationships.

**First actions**:

1. Find the test and the failing rows: `dbt test --select <test_name> --store-failures`, then query the failures table.
2. Decide if the data is wrong or the test is wrong. Ask the model owner.
3. If wrong data reaches a tier-1 mart, find its consumers with [Get downstream lineage](../api/lineage/get-downstream.md) and tell them in the data consumers channel.
4. Do not disable a tier-1 test without approval from the Analytics Engineering Team lead.

### DbtSourceFreshnessFailed

**Severity**: S3

**Meaning**: A source table was not loaded within its freshness limit.

**First actions**:

1. Run `dbt source freshness --select source:<source>` to get the last load time.
2. Find the loader for the source and follow its runbook ([Fivetran](../data-integration/fivetran.md) or [Kafka](../data-integration/kafka.md)).
3. When the source is fresh again, rerun the downstream models.

### DbtRunTimeRegression

**Severity**: S4

**Meaning**: A model takes more than twice its 14-day median time. It can push the daily run
past its SLA.

**First actions**:

1. Find the model in `run_results.json` (`execution_time`).
2. Open the Snowflake query profile for its query (see [Snowflake](./snowflake.md#a-query-is-slow)).
3. Open a ticket for the model owner with the profile.

## Troubleshooting

### Rerun the daily build from a point

1. If the daily DAG must not run while you fix it, [pause the pipeline](../api/ops/pause-pipeline.md) `dbt_daily`.
2. Run the selection by hand in the dbt container: `dbt build --select <model>+ --target prod`.
3. [Resume the pipeline](../api/ops/resume-pipeline.md).

### Rebuild a mart for past dates

For incremental models, use a [backfill](../api/ops/create-backfill.md) of `dbt_daily` for the
date range, or run `dbt build --select <model> --full-refresh` if the table is small.

## Escalation

| Level | Contact | When |
|-------|---------|------|
| 1 | `analytics-engineering` on-call | First page for every alert |
| 2 | Analytics Engineering Team lead | Tier-1 mart late after 07:00 UTC, tier-1 test disabled |
| 3 | Model owner team | Business logic questions |
