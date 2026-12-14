#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Step 5: wallet-api and its sync service from the local integration branch, against the local Spark stack.
# Everything listens on loopback of the work VM; nothing leaves the VM.
#   wallet-db   postgres:16 on 127.0.0.1:55432 (roles as in e2e-stack/images/wallet-db)
#   wallet-api  127.0.0.1:3100, ENVIRONMENT=loc (Spark, destinationCheck, paymentConfirmation on by the local-only commit)
#   wallet-sync health on 127.0.0.1:3101, SPARK_NETWORK=regtest, SPARK_CONFIG_FILE of the stack
set -euo pipefail
W=/root/fs/wallet-api
STACK=/root/fs/spark-sdk/regtest/local
RUN=/root/fs/run
mkdir -p "$RUN"

if ! docker ps --format '{{.Names}}' | grep -qx fs-wallet-db; then
  docker rm -f fs-wallet-db >/dev/null 2>&1 || true
  docker run -d --name fs-wallet-db -p 127.0.0.1:55432:5432 \
    -e POSTGRES_USER=wallet -e POSTGRES_PASSWORD=wallet -e POSTGRES_DB=wallet \
    -v /root/fs/app/e2e-stack/images/wallet-db/10-roles.sql:/docker-entrypoint-initdb.d/10-roles.sql:ro \
    postgres:16 >/dev/null
  for i in $(seq 1 60); do docker exec fs-wallet-db pg_isready -h 127.0.0.1 -U wallet -d wallet >/dev/null 2>&1 && break; sleep 1; done
  sleep 2
  docker exec fs-wallet-db psql -U wallet -d wallet -c "CREATE DATABASE sparksdk OWNER wallet" >/dev/null
fi

SSP_KEY=$(grep '^SSP_IDENTITY_PUBLIC_KEY=' "$STACK/.env" | cut -d= -f2)
export ENVIRONMENT=loc
export WALLET_SESSION_SECRET=fs-wallet-session-secret-not-for-production-use
export PASSKEY_RP_ID=localhost PASSKEY_ORIGIN=http://localhost:3001
export SPARK_NETWORK=regtest

pkill -f "node dist/main.js" 2>/dev/null || true
pkill -f "node dist/sync/main.js" 2>/dev/null || true
sleep 1
cd "$W"
(
  export PORT=3100
  export DATABASE_URL=postgres://wallet_api_e2e:wallet_api_e2e@127.0.0.1:55432/wallet
  export SPARK_LOCAL_SSP_IDENTITY_PUBLIC_KEY="$SSP_KEY"
  node -e "require('./dist/config/environment').readWalletRuntimeConfig()"
  DATABASE_URL=postgres://wallet:wallet@127.0.0.1:55432/wallet node ./node_modules/typeorm/cli.js migration:run -d dist/data-source.js >"$RUN/migrations.log" 2>&1
  nohup node dist/main.js >"$RUN/wallet-api.log" 2>&1 &
)
(
  export SYNC_DATABASE_URL=postgres://wallet_sync_e2e:wallet_sync_e2e@127.0.0.1:55432/wallet
  export SYNC_HEALTH_PORT=3101
  export SPARK_CONFIG_FILE="$STACK/data/spark-config.json"
  export SPARK_STORAGE=postgres://wallet:wallet@127.0.0.1:55432/sparksdk
  export SPARK_SYNC_INTERVAL_SECONDS=5 SPARK_REQUEST_INTERVAL_SECONDS=1 SPARK_SESSION_INTERVAL_SECONDS=2
  ${SYNC_EXTRA_ENV:-true}
  nohup node dist/sync/main.js >"$RUN/wallet-sync.log" 2>&1 &
)
for i in $(seq 1 30); do curl -fsS http://127.0.0.1:3100/v1/wallet/config >"$RUN/config.json" 2>/dev/null && break; sleep 1; done
cat "$RUN/config.json"; echo
sleep 3; tail -5 "$RUN/wallet-sync.log"
