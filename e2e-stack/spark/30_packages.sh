#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Step 3: tarballs of @dfx.swiss/core, react and wallet from the packages chain head (52d1c180,
# feat/wallet-spark-local-network), for the app build of the Full-Stack test only. Nothing is published.
set -euo pipefail
P=/root/fs/packages
cd "$P"
git checkout -q -f 52d1c180
[ -d node_modules ] || npm ci >/root/fs/pk-ci.log 2>&1
npx lerna run build --scope @dfx.swiss/core --scope @dfx.swiss/react --scope @dfx.swiss/wallet >/root/fs/pk-build.log 2>&1
rm -rf /root/fs/tgz && mkdir -p /root/fs/tgz
for p in core react wallet; do (cd packages/$p && npm pack --pack-destination /root/fs/tgz >/dev/null 2>&1); done
ls -la /root/fs/tgz
