#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Full-Stack test for Lightning: the unit suites of the local wallet-api integration (integrate-wallet-api.sh), one
# after the other, against a throwaway Postgres the database suites wipe: the type check, `npm test`,
# `npm run test:spark`, `npm run test:sync`, `npm run check:architecture`, lint and the formatter's check of the
# sources. Prints one line per suite; the logs are in E2E_SPARK_WORK/wallet-api-suites/.
# Never run two of these at once: the database suites share the one database.
set -uo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/pins.sh"

W="$E2E_SPARK_WORK/wallet-api"
L="$E2E_SPARK_WORK/wallet-api-suites"
PORT="${E2E_SPARK_TEST_PG_PORT:-55432}"
mkdir -p "$L"
docker rm -f dfx-e2e-spark-test-pg > /dev/null 2>&1 || true
docker run -d --name dfx-e2e-spark-test-pg -e POSTGRES_PASSWORD=pg -p "127.0.0.1:${PORT}:5432" postgres:16 > /dev/null
trap 'docker rm -f dfx-e2e-spark-test-pg > /dev/null 2>&1 || true' EXIT
until docker exec dfx-e2e-spark-test-pg pg_isready -h 127.0.0.1 -U postgres > /dev/null 2>&1; do sleep 1; done
sleep 2
export SYNC_TEST_DATABASE_URL="postgres://postgres:pg@127.0.0.1:${PORT}/postgres"
export ARCHITECTURE_TEST_DATABASE_URL="$SYNC_TEST_DATABASE_URL"

cd "$W"
echo "wallet-api integration at $(git rev-parse --short=8 HEAD)"
failed=0
suite() { # name command...
  local name=$1 started=$SECONDS code
  shift
  # E2E_SPARK_SUITES names the suites to run (space-separated); all of them without it.
  if [[ -n "${E2E_SPARK_SUITES:-}" && " $E2E_SPARK_SUITES " != *" $name "* ]]; then return; fi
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
