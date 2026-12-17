#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Full-Stack test for Lightning: the unit suites of the local wallet-api integration (integrate-wallet-api.sh), one
# after the other: the type check, `npm test`, `npm run test:spark`, `npm run test:sync`,
# `npm run check:architecture`, lint and the formatter's check of the sources. Every suite starts on a fresh
# throwaway Postgres: the database suites leave state behind (`test:sync` reverts and reapplies migrations), and on a
# database another suite used before, `check:architecture` failed to run its migrations ("function
# spark_send_request_renew already exists") although it passes on a fresh one. Prints one line per suite; the logs
# are in E2E_SPARK_WORK/wallet-api-suites/. Never run two of these at once: the container name and port are shared.
set -uo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/pins.sh"

W="$E2E_SPARK_WORK/wallet-api"
L="$E2E_SPARK_WORK/wallet-api-suites"
PORT="${E2E_SPARK_TEST_PG_PORT:-55432}"
PG=dfx-e2e-spark-test-pg
mkdir -p "$L"
trap 'docker rm -f "$PG" > /dev/null 2>&1 || true' EXIT

# A new, empty Postgres for the next suite.
fresh_database() {
  docker rm -f "$PG" > /dev/null 2>&1 || true
  docker run -d --name "$PG" -e POSTGRES_PASSWORD=pg -p "127.0.0.1:${PORT}:5432" postgres:16 > /dev/null
  until docker exec "$PG" pg_isready -h 127.0.0.1 -U postgres > /dev/null 2>&1; do sleep 1; done
  sleep 2
}
export SYNC_TEST_DATABASE_URL="postgres://postgres:pg@127.0.0.1:${PORT}/postgres"
export ARCHITECTURE_TEST_DATABASE_URL="$SYNC_TEST_DATABASE_URL"

cd "$W"
echo "wallet-api integration at $(git rev-parse --short=8 HEAD)"
failed=0
suite() { # name command...
  local name=$1 started code
  shift
  # E2E_SPARK_SUITES names the suites to run (space-separated); all of them without it.
  if [[ -n "${E2E_SPARK_SUITES:-}" && " $E2E_SPARK_SUITES " != *" $name "* ]]; then return; fi
  fresh_database
  started=$SECONDS
  "$@" > "$L/$name.log" 2>&1
  code=$?
  [[ "$code" -eq 0 ]] || failed=1
  echo "$name: exit $code, $((SECONDS - started))s; $(grep -E '^(Test Suites|Tests):' "$L/$name.log" | tr -s ' ' | tr '\n' ';')"
}
suite types npx tsc --noEmit -p tsconfig.json
suite test npm test
suite test-spark npm run test:spark
suite test-sync npm run test:sync
suite check-architecture npm run check:architecture
suite lint npm run lint
suite format npx prettier --check "src/**/*.ts" "test/**/*.ts"
exit "$failed"
