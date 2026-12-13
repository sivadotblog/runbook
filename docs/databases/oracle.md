---
title: Oracle
description: Oracle 19c databases for the ERP and finance systems, protected by Data Guard and replicated to the warehouse.
service: oracle
capability: databases
tier: tier-1
owner: Database Platform Team
tags: [database, oracle, data-guard, erp]
last_reviewed: 2026-12-01
---

## Overview

Oracle 19c hosts the ERP (`ERPPRD`) and finance (`FINPRD`) databases. Each primary has a
physical standby in the second data center through Data Guard (maximum performance mode).
Fivetran reads change data from these databases with LogMiner and loads it into the warehouse.

When a primary is down, ERP and finance users cannot work, and the warehouse finance models
stop updating.

| | |
|---|---|
| **Environments** | prod, test |
| **Hosting** | Oracle 19c on Linux, Data Guard broker, Oracle Enterprise Manager (OEM) |
| **Databases** | `ERPPRD`, `FINPRD` (standbys `ERPSBY`, `FINSBY`) |
| **On-call rotation** | `dbre-primary` |
| **SLO** | 99.9% availability in business hours; standby apply lag below 15 minutes |

## Dependencies

| Depends on | Why | Impact when it fails |
|------------|-----|----------------------|
| SAN storage (ASM disk groups `+DATA`, `+FRA`) | Data files, redo, archive logs | Database stops |
| Network between data centers | Redo transport to the standby | Standby falls behind; data loss risk on failover |
| Backup (RMAN to tape / object storage) | Archive log backup and deletion | `+FRA` fills; database stops |

| Used by | Impact when this service fails |
|---------|-------------------------------|
| ERP and finance applications | Users cannot work |
| [Fivetran](../data-integration/fivetran.md) (Oracle connector) | Finance data in the warehouse gets old |

## Dashboards & Logs

- **OEM**: "ERPPRD" and "FINPRD" home pages (`https://oem.example.com`)
- **Dashboard**: Grafana "Oracle Overview" (`https://grafana.example.com/d/oracle-overview`)
- **Alert log**: `$ORACLE_BASE/diag/rdbms/<db>/<sid>/trace/alert_<sid>.log`
- **Data Guard**: `dgmgrl / "show configuration"`
- **API**: [Get replication status](../api/get-replication-status.api.mdx) (cluster IDs `ora-erpprd`, `ora-finprd`)

## Alerts

### OracleTablespaceUsageHigh

**Severity**: S3 (above 90%), S2 (above 97%)

**Meaning**: A tablespace is almost full and cannot autoextend. Inserts fail with `ORA-01653`
or `ORA-01654` when it is full.

**First actions**:

1. Find the tablespace and its files:

   ```sql
   SELECT tablespace_name, round(used_percent, 1) AS pct
   FROM dba_tablespace_usage_metrics ORDER BY pct DESC;
   SELECT file_name, bytes/1024/1024 AS mb, autoextensible, maxbytes/1024/1024 AS max_mb
   FROM dba_data_files WHERE tablespace_name = '<TS>';
   ```

2. Check free space in the ASM disk group: `SELECT name, free_mb, total_mb FROM v$asm_diskgroup;`
3. Add a data file: `ALTER TABLESPACE <TS> ADD DATAFILE '+DATA' SIZE 10G AUTOEXTEND ON NEXT 1G MAXSIZE 32G;`
4. If the disk group is also full, escalate to level 2 for storage.

### OracleDataGuardApplyLag

**Severity**: S2

**Meaning**: The standby applies redo more than 15 minutes behind the primary. A failover now
would lose those changes.

**First actions**:

1. On the standby:

   ```sql
   SELECT name, value, time_computed FROM v$dataguard_stats
   WHERE name IN ('transport lag', 'apply lag');
   ```

2. If transport lag is high, the problem is the network or redo shipping. Check `v$archive_dest_status` on the primary for errors.
3. If only apply lag is high, check that managed recovery runs: `SELECT process, status, sequence# FROM v$managed_standby;`. If `MRP0` is absent, start it with `dgmgrl` (`edit database <standby> set state='APPLY-ON';`).
4. Look for an archive gap: `SELECT * FROM v$archive_gap;`. Fetch missing logs from the primary or RMAN backup.

### OracleBlockingSessions

**Severity**: S2

**Meaning**: A session has blocked other sessions for more than 5 minutes. Users see hangs.

**First actions**:

1. Find the blocker:

   ```sql
   SELECT s.sid, s.serial#, s.username, s.program, s.event, s.seconds_in_wait,
          s.blocking_session
   FROM v$session s WHERE s.blocking_session IS NOT NULL OR s.sid IN
     (SELECT blocking_session FROM v$session WHERE blocking_session IS NOT NULL);
   ```

2. Contact the owner of the blocking program. Ask them to commit or end the work.
3. If the owner does not answer and production is affected, get approval from the incident commander, then: `ALTER SYSTEM KILL SESSION '<sid>,<serial#>' IMMEDIATE;`

### OracleArchiveDestinationFull

**Severity**: S1

**Meaning**: The fast recovery area (`+FRA`) is almost full. When it is full, the database
cannot archive redo and stops all changes (`ORA-00257`).

**First actions**:

1. Check use: `SELECT * FROM v$recovery_area_usage;`
2. Run an archive log backup that deletes the backed-up logs: `rman target / <<< "BACKUP ARCHIVELOG ALL DELETE INPUT;"`
3. If backup fails, find out why (tape, object storage) before you delete anything. Never delete archive logs that the standby has not applied.
4. As a short-term fix, increase `db_recovery_file_dest_size` if the disk group has space.

### OracleListenerDown

**Severity**: S1

**Meaning**: The listener does not answer. Applications cannot open new connections.

**First actions**:

1. As the `grid` user: `lsnrctl status`. Read the error.
2. Start it: `srvctl start listener` (or `lsnrctl start`).
3. Check that services are registered: `lsnrctl services`. If not, on the database: `ALTER SYSTEM REGISTER;`

## Troubleshooting

### Data Guard switchover (planned)

1. Confirm the configuration is healthy: `dgmgrl / "show configuration"` must return `SUCCESS`.
2. Validate: `dgmgrl / "validate database <standby>"`.
3. Switch: `dgmgrl / "switchover to <standby>"`.
4. Update Fivetran if the connector uses a host name and not the service name.

Emergency failover needs incident commander approval. Use
[Start a failover](../api/start-failover.api.mdx) with `mode: failover`, or `dgmgrl` `failover to <standby>`.

### High CPU or slow database

1. Get an AWR or ASH report for the period: `@?/rdbms/admin/ashrpt.sql`.
2. Find the top SQL by elapsed time in `v$sql`. Check for plan changes in `dba_hist_sqlstat`.
3. If a plan regressed, ask level 2 to apply a SQL plan baseline.

## Escalation

| Level | Contact | When |
|-------|---------|------|
| 1 | `dbre-primary` on-call | First page for every alert |
| 2 | Oracle DBA lead, storage team | S1, any failover, storage full |
| 3 | Oracle Support (SR, severity 1) | Database crash, corruption (`ORA-00600`, `ORA-07445`) |
