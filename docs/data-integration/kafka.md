---
title: Kafka
description: Event streaming backbone for CDC (Debezium), application events, and streaming loads into the warehouse.
service: kafka
capability: data-integration
tier: tier-1
owner: Streaming Platform Team
tags: [kafka, streaming, cdc, debezium]
last_reviewed: 2026-12-01
---

## Overview

The Kafka cluster carries change data capture (CDC) events from PostgreSQL through Debezium,
product events from applications, and the streams that load into Snowflake with the Snowflake
Kafka connector (Snowpipe Streaming).

When Kafka is unhealthy, producers block or drop events, CDC stops, and near-real-time tables
in the warehouse get old.

| | |
|---|---|
| **Environments** | prod, staging |
| **Hosting** | Kafka 3.x in KRaft mode, 6 brokers over 3 zones; Kafka Connect cluster |
| **Clusters** | `kafka-prod` (brokers), `connect-prod` (Connect workers) |
| **On-call rotation** | `streaming-primary` |
| **SLO** | 99.9% produce availability; end-to-end lag to the warehouse below 5 minutes |

## Dependencies

| Depends on | Why | Impact when it fails |
|------------|-----|----------------------|
| Broker disks (EBS) | Log storage | Broker goes offline when the disk is full |
| Schema Registry | Avro schemas for CDC topics | Producers and consumers fail on serialize/deserialize |
| [PostgreSQL](../databases/postgresql.md) | Source of CDC (logical replication slots) | CDC topics stop; slot WAL grows on the source |

| Used by | Impact when this service fails |
|---------|-------------------------------|
| [Snowflake](../warehouse/snowflake.md) (Kafka connector) | Streaming tables get old |
| Application consumers | Event processing stops |

## Dashboards & Logs

- **Dashboard**: Grafana "Kafka Cluster" (`https://grafana.example.com/d/kafka-cluster`)
- **Consumer lag**: Grafana "Kafka Consumer Lag" (`https://grafana.example.com/d/kafka-lag`)
- **Connect**: `GET http://connect-prod:8083/connectors?expand=status`
- **Logs**: `{service="kafka", cluster="kafka-prod"}` in Loki

## Alerts

### KafkaConsumerLagHigh

**Severity**: S3 (above 10 minutes), S2 (above 30 minutes for a tier-1 consumer group)

**Meaning**: A consumer group is behind the end of its topics. Data downstream is old.

**First actions**:

1. Get the lag per partition:

   ```bash
   kafka-consumer-groups.sh --bootstrap-server kafka-prod:9092 --describe --group <group>
   ```

2. If lag is on all partitions, the consumer is slow or stopped. Check that the consumer runs and look at its error logs.
3. If lag is on one partition only, look for a poison message or a hot key. Check the consumer log for the offset where it fails.
4. For the Snowflake connector, check the connector status in Connect (see [Kafka Connect task failed](#kafkaconnecttaskfailed)).

### KafkaUnderReplicatedPartitions

**Severity**: S2

**Meaning**: Some partitions have fewer in-sync replicas than the replication factor. One more
broker failure can make them unavailable.

**First actions**:

1. List them: `kafka-topics.sh --bootstrap-server kafka-prod:9092 --describe --under-replicated-partitions`
2. If they share one broker, that broker is the problem. Check that it runs, its disk, and its network.
3. If a broker restarted, wait 10 minutes for it to catch up while you watch the count go down.
4. If the count does not go down, escalate to level 2.

### KafkaOfflinePartitions

**Severity**: S1

**Meaning**: Some partitions have no leader. Producers and consumers for them fail.

**First actions**:

1. Find them: `kafka-topics.sh --bootstrap-server kafka-prod:9092 --describe --unavailable-partitions`
2. Start the brokers that hold their replicas. Most cases are two or more brokers down at the same time.
3. Do not enable unclean leader election without approval from level 2. It loses data.
4. Page level 2 at once.

### KafkaBrokerDiskUsageHigh

**Severity**: S2 (above 80%), S1 (above 90%)

**Meaning**: A broker log disk is almost full. At 100%, the broker stops.

**First actions**:

1. Find the largest topics on that broker: `kafka-log-dirs.sh --bootstrap-server kafka-prod:9092 --describe --broker-list <id>`
2. Check for a topic with too long retention or a sudden produce spike.
3. Reduce retention for a non-critical topic, with owner approval: `kafka-configs.sh --alter --entity-type topics --entity-name <topic> --add-config retention.ms=<ms>`
4. Ask the cloud team to grow the volume.

### KafkaConnectTaskFailed

**Severity**: S2 for CDC and warehouse connectors, S3 for others

**Meaning**: A Kafka Connect task is in state `FAILED`. Its data stops flowing.

**First actions**:

1. Get the error: `curl -s http://connect-prod:8083/connectors/<name>/status | jq`
2. If the error is temporary (network, timeout), restart the failed tasks:
   `curl -X POST "http://connect-prod:8083/connectors/<name>/restart?includeTasks=true&onlyFailed=true"`
3. For Debezium, if the error says the replication slot or WAL is gone, the connector needs a new snapshot. Escalate to level 2.
4. For serialization errors, check Schema Registry and recent schema changes.

## Troubleshooting

### Reset a consumer group offset

Only when the owner of the consumer approves, and only when the consumer is stopped:

```bash
kafka-consumer-groups.sh --bootstrap-server kafka-prod:9092 --group <group> \
  --topic <topic> --reset-offsets --to-datetime 2026-12-01T00:00:00.000 --dry-run
# Remove --dry-run and add --execute after you check the output.
```

### Rolling restart of brokers

Restart one broker at a time. Wait until under-replicated partitions are 0 before the next one.

## Escalation

| Level | Contact | When |
|-------|---------|------|
| 1 | `streaming-primary` on-call | First page for every alert |
| 2 | `streaming-secondary` and the Streaming Platform Team lead | S1, offline partitions, Debezium re-snapshot |
| 3 | Vendor support (managed Kafka provider) | Broker failures that the team cannot fix |
