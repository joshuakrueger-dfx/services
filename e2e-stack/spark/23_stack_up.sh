#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Step 2c: start the local Spark stack (only what the Full-Stack test needs: no LNURL server, no data-sync, no mempool
# explorer). Every published port is on loopback of the work VM.
set -euo pipefail
cd /root/fs/spark-sdk/regtest/local
mkdir -p data
C="docker compose -f docker-compose.dfx.yml"
$C up -d --no-build bitcoind postgres miner init migrations-0 migrations-1 migrations-2 \
  spark-so-0 spark-so-1 spark-so-2 operator-proxy ldk-server ldk-alice lightning sspd funder 2>&1 | tail -5
$C ps --format '{{.Service}} {{.Status}}' | sort
