#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Full-Stack test for Lightning: fetches every public source at its pinned commit into the work directory
# (E2E_SPARK_WORK, default ~/.cache/dfx-e2e-spark). Build time only; nothing here runs at test time.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/pins.sh"

mkdir -p "$E2E_SPARK_WORK"
cd "$E2E_SPARK_WORK"

clone() { # dir url
  if [[ ! -d "$1/.git" ]]; then git clone -q "$2" "$1"; fi
  git -C "$1" fetch -q --all --tags
}

clone wallet-api "$WALLET_API_URL"
git -C wallet-api remote add up "$WALLET_API_UPSTREAM_URL" 2> /dev/null || true
git -C wallet-api fetch -q up develop
clone packages "$PACKAGES_URL"
clone front-api "$FRONT_API_URL"
clone spark-sdk "$SPARK_SDK_URL"

missing=0
check() { # dir commit
  if ! git -C "$1" cat-file -e "$2^{commit}" 2> /dev/null; then
    echo "missing: $1 $2" >&2
    missing=1
  fi
}
check wallet-api "$WALLET_API_BASE"
for commit in $WALLET_API_MERGES; do check wallet-api "$commit"; done
check packages "$PACKAGES_COMMIT"
# scripts/up.sh builds the package tarballs from this checkout (E2E_PACKAGES_REPO) at the commit it holds.
if [[ "$missing" -eq 0 ]]; then git -C packages checkout -q -f "$PACKAGES_COMMIT"; fi
check spark-sdk "$SPARK_SDK_COMMIT"
exit "$missing"
