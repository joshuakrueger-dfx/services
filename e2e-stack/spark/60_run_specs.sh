#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Step 6: run the Playwright specs of the Full-Stack test against the running reduced stack.
#   60_run_specs.sh [grep]
set -uo pipefail
E=/root/fs/app/e2e-stack
cp ${FS_DIR:-/workspace/fs}/stack/playwright.spark.config.ts "$E/playwright.spark.config.ts"
cp ${FS_DIR:-/workspace/fs}/stack/specs/*.ts "$E/specs/"
cd "$E"
export ALICE=${FS_DIR:-/workspace/fs}/stack/alice.sh
npx playwright test -c playwright.spark.config.ts ${1:+--grep "$1"} 2>&1 | tee /root/fs/run/specs.log | tail -${TAIL:-120}
