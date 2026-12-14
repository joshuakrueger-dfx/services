#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Optional: tarballs of @dfx.swiss/core, react and wallet from the pinned commit of the packages chain (pins.sh),
# built on this machine into e2e-stack/package-overrides/. No run needs it: scripts/up.sh builds the tarballs itself
# in an image (e2e-stack/package-overrides/README.md). A run with E2E_PACKAGE_TARBALLS=keep uses what this script
# left there instead. Nothing is published, and the app's package.json and lockfile are not touched.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/pins.sh"

P="$E2E_SPARK_WORK/packages"
OUT="$SPARK_DIR/../package-overrides"
cd "$P"
git checkout -q -f "$PACKAGES_COMMIT"
[[ -d node_modules ]] || npm ci > "$E2E_SPARK_WORK/packages-ci.log" 2>&1
npx lerna run build --scope @dfx.swiss/core --scope @dfx.swiss/react --scope @dfx.swiss/wallet \
  > "$E2E_SPARK_WORK/packages-build.log" 2>&1
rm -f "$OUT"/*.tgz
for package in core react wallet; do
  (cd "packages/$package" && npm pack --pack-destination "$OUT" > /dev/null 2>&1)
done
ls -l "$OUT"
