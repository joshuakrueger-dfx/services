#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Full-Stack test for Lightning: tarballs of @dfx.swiss/core, react and wallet from the pinned commit of the
# packages chain (pins.sh), into e2e-stack/package-overrides/ for the app images of the Spark run. Nothing is
# published, and the app's package.json and lockfile are not touched. The source patches of ../patches whose name
# starts with `app-` go to the same directory (app changes that are not on this branch yet).
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/pins.sh"

P="$E2E_SPARK_WORK/packages"
OUT="$SPARK_DIR/../package-overrides"
cd "$P"
git checkout -q -f "$PACKAGES_COMMIT"
[[ -d node_modules ]] || npm ci > "$E2E_SPARK_WORK/packages-ci.log" 2>&1
npx lerna run build --scope @dfx.swiss/core --scope @dfx.swiss/react --scope @dfx.swiss/wallet \
  > "$E2E_SPARK_WORK/packages-build.log" 2>&1
rm -f "$OUT"/*.tgz "$OUT"/*.patch
for package in core react wallet; do
  (cd "packages/$package" && npm pack --pack-destination "$OUT" > /dev/null 2>&1)
done
for patch in "$SPARK_DIR"/patches/app-*.patch; do
  [[ -f "$patch" ]] && cp "$patch" "$OUT/"
done
ls -l "$OUT"
