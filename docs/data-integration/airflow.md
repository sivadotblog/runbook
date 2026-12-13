---
title: Airflow
description: Pipeline orchestration for ingestion, dbt runs, and data exports on Apache Airflow.
service: airflow
capability: data-integration
tier: tier-1
owner: Data Integration Team
tags: [airflow, orchestration, pipelines, dags]
last_reviewed: 2026-12-01
---

## Overview

Apache Airflow schedules and runs the platform pipelines (DAGs): custom ingestion, dbt jobs,
reverse ETL exports, and data quality checks. The Operations API exposes DAGs as
**pipelines**, so you can pause, resume, and backfill them without the Airflow UI.

When the scheduler is down, no new task starts. When workers are down, tasks wait in the queue.

| | |
|---|---|
| **Environments** | prod, staging |
| **Hosting** | Airflow 2.x on Kubernetes (namespace `airflow`), CeleryExecutor, Redis broker |
| **Metadata DB** | [PostgreSQL](../databases/postgresql.md) cluster `pg-airflow-prod` |
| **On-call rotation** | `data-integration` |
| **SLO** | Scheduler heartbeat 99.9%; tier-1 DAGs finish before their SLA |

## Dependencies

| Depends on | Why | Impact when it fails |
|------------|-----|----------------------|
| [PostgreSQL](../databases/postgresql.md) `pg-airflow-prod` | Metadata database | Scheduler and webserver stop |
| Redis | Celery task queue | Tasks do not reach workers |
| [Snowflake](../warehouse/snowflake.md) | Most tasks run SQL there | Tasks fail |
| Git sync | DAG files | New DAG changes do not deploy |

| Used by | Impact when this service fails |
|---------|-------------------------------|
| [dbt](../warehouse/dbt.md) | Scheduled dbt runs do not start |
| Data consumers | Daily tables and exports are late |

## Dashboards & Logs

- **Airflow UI**: `https://airflow.example.com`
- **Dashboard**: Grafana "Airflow" (`https://grafana.example.com/d/airflow`)
- **Logs**: `kubectl -n airflow logs deploy/airflow-scheduler`; task logs in the UI or the log bucket
- **API**: [List pipelines](../api/list-pipelines.api.mdx), [Get a pipeline](../api/get-pipeline.api.mdx)

## Alerts

### AirflowSchedulerHeartbeatMissing

**Severity**: S1

**Meaning**: The scheduler has not sent a heartbeat for 5 minutes. No new task runs start.

**First actions**:

1. Check the pods: `kubectl -n airflow get pods -l component=scheduler`
2. Read the log of the scheduler pod. Look for metadata database errors.
3. If the database is the cause, follow [PostgreSQL](../databases/postgresql.md).
4. Restart the scheduler: `kubectl -n airflow rollout restart deploy/airflow-scheduler`
5. If it does not recover in 15 minutes, escalate to level 2.

### AirflowDagSlaMissed

**Severity**: S2 for tier-1 DAGs, S3 for others

**Meaning**: A DAG did not finish before its SLA. Data that users need is late.

**First actions**:

1. Get the state with [Get a pipeline](../api/get-pipeline.api.mdx).
2. In the UI, find the task that failed or runs long.
3. If a task failed from a temporary error, clear it in the UI to retry it.
4. If the DAG writes bad data, [pause the pipeline](../api/pause-pipeline.api.mdx) with `cancel_running: true`, and tell the owner.
5. Post the expected delay in the data consumers channel.

### AirflowTaskQueueBacklog

**Severity**: S3

**Meaning**: More than 200 tasks wait in the queue for 10 minutes. Workers do not keep up.

**First actions**:

1. Check worker pods: `kubectl -n airflow get pods -l component=worker`
2. Check that the autoscaler can add workers (cluster capacity, pending pods).
3. Look for one DAG that starts too many tasks. Reduce its `max_active_tasks` or pause it.

### AirflowZombieTasks

**Severity**: S3

**Meaning**: Tasks are marked running but their worker is gone. They do not finish and can
block other runs.

**First actions**:

1. Find them in the UI (Browse > Task Instances, state `running`, old start time).
2. Check for worker pods that were OOM-killed: `kubectl -n airflow get events --field-selector reason=OOMKilling`
3. Mark them failed or clear them so the scheduler retries them.

## Troubleshooting

### Pause and resume a pipeline during an incident

Use the API so that the change is audited with the incident ID:

1. [Pause a pipeline](../api/pause-pipeline.api.mdx): stops new runs. Set `cancel_running: true` to stop the current run too.
2. Fix the cause.
3. [Resume a pipeline](../api/resume-pipeline.api.mdx). Set `catchup: true` only if the missed runs must run.

### Backfill after a source outage

1. Do a dry run: [Start a backfill](../api/create-backfill.api.mdx) with `dry_run: true`, and read the list of runs.
2. Start it with `max_active_runs` set to 2 or less, so that sources and the warehouse are not overloaded.
3. Watch it with [Get a job](../api/get-job.api.mdx).

### DAG does not show in the UI

1. Check for import errors: Airflow UI banner or `airflow dags list-import-errors`.
2. Check that git sync pulled the latest commit: `kubectl -n airflow logs deploy/airflow-scheduler -c git-sync`.

## Escalation

| Level | Contact | When |
|-------|---------|------|
| 1 | `data-integration` on-call | First page for every alert |
| 2 | Data Integration Team lead, Kubernetes platform on-call | Scheduler down for more than 15 minutes, cluster capacity |
| 3 | DAG owner team (see the `owner` field of the DAG) | Task logic errors |
