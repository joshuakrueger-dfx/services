#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Step 2b: the images of the local Spark stack, all from public sources at pinned commits.
#   breez/spark-sdk 7b612422 (last commit before the public-operator dockerfiles were dropped)
#   + sspd-silent-payment-proof.patch       (Breez's own commit ce29ca045: SDK 0.28.3 queries that field)
#   + spark-so-query-nodes-unknown-status.patch on breez/spark b54845c6 (SDK 0.28.3 names a node status it lacks)
#   + the Lightning node of ldk-server.Dockerfile
set -euo pipefail
S=/root/fs/spark-sdk
K=${FS_DIR:-/workspace/fs}/stack
command -v docker-buildx >/dev/null 2>&1 || docker buildx version >/dev/null 2>&1 || { apt-get update -qq && apt-get install -y -qq docker-buildx >/dev/null; }
docker buildx version | head -1

cd "$S"
git checkout -q -f 7b61242274e068861d66dc6de7527671e2926cf0 && git clean -qfd -e regtest/local/data
git apply --3way "$K/patches/sspd-silent-payment-proof.patch" || git apply "$K/patches/sspd-silent-payment-proof.patch"
cp "$K/patches/spark-so-query-nodes-unknown-status.patch" crates/spark-itest/docker/
python3 - <<'EOF'
p = 'crates/spark-itest/docker/spark-so.dockerfile'
s = open(p).read()
old = '    git checkout FETCH_HEAD\n\n\nFROM golang'
assert old in s
s = s.replace(old, '    git checkout FETCH_HEAD\n\nCOPY spark-so-query-nodes-unknown-status.patch /tmp/\nRUN git apply /tmp/spark-so-query-nodes-unknown-status.patch\n\n\nFROM golang')
open(p, 'w').write(s)
EOF

mkdir -p /root/fs/ldk-img && cp "$K/ldk-server.Dockerfile" /root/fs/ldk-img/Dockerfile
cp /root/fs/ldk-server/target/release/ldk-server /root/fs/ldk-server/target/release/ldk-server-cli /root/fs/ldk-img/
docker build -q -t spark-local-ldk-server:latest /root/fs/ldk-img

cd "$S/regtest/local"
python3 "$K/make_compose.py" .
C="docker compose -f docker-compose.dfx.yml"
for svc in sspd spark-so-0 migrations-0 init ${EXTRA_BUILD:-lnurl data-sync}; do
  echo "== build $svc"; $C build -q "$svc"
done
docker images --format '{{.Repository}}:{{.Tag}} {{.Size}}' | grep spark-local
