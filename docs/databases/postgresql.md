---
title: PostgreSQL
description: Primary OLTP clusters for platform metadata, pipeline state, and application data, with streaming replicas.
service: postgresql
capability: databases
tier: tier-1
owner: Database Platform Team
tags: [database, postgresql, oltp, replication]
last_reviewed: 2026-12-01
---

## Overview

PostgreSQL clusters store the Airflow metadata database, the Operations API state, and the
application databases that Fivetran and Kafka Connect replicate into the warehouse.
Each cluster has one primary and two streaming replicas, managed by Patroni.

When a primary is down, writes fail for every service on that cluster. When a replica lags,
read-only consumers (reporting, CDC connectors) read old data.

| | |
|---|---|
| **Environments** | prod, staging |
| **Hosting** | PostgreSQL 16 on VMs, Patroni + etcd, PgBouncer in front |
| **Clusters** | `pg-orders-prod`, `pg-airflow-prod`, `pg-platform-prod` |
| **On-call rotation** | `dbre-primary` |
| **SLO** | 99.95% write availability; replica lag below 30 seconds for 99% of the time |

## Dependencies

| Depends on | Why | Impact when it fails |
|------------|-----|----------------------|
| etcd | Patroni leader election | No automatic failover; cluster stays on current primary |
| PgBouncer | Connection pooling for applications | Applications cannot connect, even when PostgreSQL is healthy |
| Backup bucket (object storage) | WAL archive and base backups (pgBackRest) | WAL piles up on disk; point-in-time recovery at risk |

| Used by | Impact when this service fails |
|---------|-------------------------------|
| [Airflow](../data-integration/airflow.md) | Scheduler stops; no DAG runs start |
| [Fivetran](../data-integration/fivetran.md) | CDC connectors fail and fall behind |
| [Kafka](../data-integration/kafka.md) (Debezium) | CDC topics stop receiving changes |

## Dashboards & Logs

- **Dashboard**: Grafana "PostgreSQL Overview" (`https://grafana.example.com/d/postgres-overview`)
- **Replication**: Grafana "PostgreSQL Replication" (`https://grafana.example.com/d/postgres-replication`)
- **Logs**: `{service="postgresql", cluster="<cluster>"}` in Loki
- **Patroni state**: `patronictl -c /etc/patroni/patroni.yml list`
- **API**: [Get replication status](../api/get-replication-status.api.mdx)

## Alerts

### PostgresReplicationLagHigh

**Severity**: S2

**Meaning**: A replica is more than 60 seconds or 1 GB behind the primary for 5 minutes.
Reads from that replica return old data, and a failover to it would lose recent writes.

**First actions**:

1. Check the lag per replica with [Get replication status](../api/get-replication-status.api.mdx) or this query on the primary:

   ```sql
   SELECT application_name, state, write_lag, flush_lag, replay_lag,
          pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) AS lag_bytes
   FROM pg_stat_replication;
   ```

2. If `state` is not `streaming`, go to [Replica is not streaming](#replica-is-not-streaming).
3. If the replica streams but replay is slow, look for long queries on the replica that block replay (`max_standby_streaming_delay`).
4. Check for a write spike on the primary (bulk load, backfill). If a pipeline causes it, ask the owner to slow it down, or [pause the pipeline](../api/pause-pipeline.api.mdx).
5. If lag grows for more than 30 minutes, escalate to level 2.

### PostgresConnectionsSaturated

**Severity**: S2

**Meaning**: Active connections are above 90% of `max_connections`. New connections fail soon.

**First actions**:

1. Find who holds the connections:

   ```sql
   SELECT usename, application_name, state, count(*)
   FROM pg_stat_activity GROUP BY 1, 2, 3 ORDER BY 4 DESC;
   ```

2. If many sessions are `idle in transaction`, find the application and ask the owner to restart it. As a last step, end those sessions with `pg_terminate_backend(pid)`.
3. Check that the application connects through PgBouncer, not directly to port 5432.
4. Do not increase `max_connections` during the incident. It needs a restart and more memory.

### PostgresDiskUsageHigh

**Severity**: S2 (above 85%), S1 (above 95%)

**Meaning**: The data or WAL volume is almost full. At 100%, PostgreSQL stops and refuses writes.

**First actions**:

1. Find what uses the space: `du -sh /var/lib/postgresql/16/main/{base,pg_wal}`.
2. If `pg_wal` is large, check WAL archiving: `SELECT * FROM pg_stat_archiver;`. A failing `archive_command` keeps WAL on disk.
3. Check for an inactive replication slot that holds WAL:

   ```sql
   SELECT slot_name, active,
          pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained
   FROM pg_replication_slots ORDER BY 3 DESC;
   ```

4. If a slot is inactive and its consumer is gone (for example a removed CDC connector), get approval from the consumer owner, then drop it with `pg_drop_replication_slot('<slot>')`.
5. If `base` is large, ask the cloud team to grow the volume. Do not delete files in the data directory.

### PostgresLongRunningTransaction

**Severity**: S3

**Meaning**: A transaction is open for more than 30 minutes. It blocks vacuum, causes table
bloat, and can hold locks that block other sessions.

**First actions**:

1. Find it:

   ```sql
   SELECT pid, usename, application_name, state, now() - xact_start AS age, left(query, 120)
   FROM pg_stat_activity WHERE xact_start < now() - interval '30 minutes' ORDER BY age DESC;
   ```

2. Find the sessions that it blocks: `SELECT pid, pg_blocking_pids(pid) FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0;`
3. Contact the owner of the application. If it blocks production writes, cancel it with `pg_cancel_backend(pid)`, then `pg_terminate_backend(pid)` if cancel fails.

### PostgresTransactionIdWraparound

**Severity**: S1 (above 1.5 billion), S3 (above 1 billion)

**Meaning**: The oldest transaction ID age is high. At about 2 billion, PostgreSQL stops
accepting writes to prevent data loss.

**First actions**:

1. Find the oldest databases and tables:

   ```sql
   SELECT datname, age(datfrozenxid) FROM pg_database ORDER BY 2 DESC;
   SELECT relname, age(relfrozenxid) FROM pg_class WHERE relkind = 'r' ORDER BY 2 DESC LIMIT 10;
   ```

2. Remove what blocks vacuum: long transactions, inactive replication slots, old prepared transactions (`pg_prepared_xacts`).
3. Run `VACUUM (FREEZE, VERBOSE) <table>;` on the oldest tables, one at a time.
4. Page level 2 at once for S1.

## Troubleshooting

### Replica is not streaming

1. On the replica, check the log for `could not receive data from WAL stream` or `requested WAL segment has already been removed`.
2. If the segment is gone, the replica cannot catch up from the primary. Rebuild it: `patronictl reinit <cluster> <member>`.
3. If the network is the cause, check connectivity from replica to primary on port 5432.

### Planned switchover or emergency failover

Use the [Start a failover](../api/start-failover.api.mdx) operation.

- **Planned** (`mode: switchover`): waits for the replica to catch up. No data loss.
- **Emergency** (`mode: failover`): does not wait. Needs incident commander approval. Writes that the replica did not receive are lost.

After a failover, confirm that PgBouncer points to the new primary and that the old primary
rejoined as a replica (`patronictl list`).

### Slow queries

1. Find the top queries: `SELECT query, calls, mean_exec_time FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;`
2. Get the plan: `EXPLAIN (ANALYZE, BUFFERS) <query>;` (on a replica if the query writes nothing).
3. Look for sequential scans on large tables and for missing indexes. Create indexes with `CREATE INDEX CONCURRENTLY`.

## Escalation

| Level | Contact | When |
|-------|---------|------|
| 1 | `dbre-primary` on-call | First page for every alert |
| 2 | `dbre-secondary` on-call and the Database Platform Team lead | S1, or S2 not fixed in 30 minutes, or any failover |
| 3 | Cloud provider support (priority case) | Storage or network failure outside the VM |
