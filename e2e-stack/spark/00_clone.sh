#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Full-Stack test for Lightning, step 0: fetch every public source at its pinned commit into /root/fs.
set -euo pipefail
R=/root/fs
mkdir -p "$R" && cd "$R"

clone() { # dir url
  if [ ! -d "$1/.git" ]; then git clone -q "$2" "$1"; fi
  git -C "$1" fetch -q --all --tags
}

clone wallet-api https://github.com/joshuakrueger-dfx/wallet-api.git
git -C wallet-api remote add up https://github.com/DFXswiss/wallet-api.git 2>/dev/null || true
git -C wallet-api fetch -q up develop
clone packages https://github.com/joshuakrueger-dfx/packages.git
clone app https://github.com/joshuakrueger-dfx/services.git
clone spark-sdk https://github.com/breez/spark-sdk.git
clone ldk-server https://github.com/lightningdevkit/ldk-server.git

for pair in \
  wallet-api:963788d9 wallet-api:517a521e wallet-api:1bc03927 wallet-api:b04e23fd wallet-api:5e1e738e \
  wallet-api:475f3cdf wallet-api:eca6505f packages:52d1c180 app:890063eb \
  spark-sdk:7b61242274e068861d66dc6de7527671e2926cf0 spark-sdk:ce29ca045 \
  ldk-server:8163f4fe139368613959bf4f10b19ee6a5b9b4ab; do
  d=${pair%%:*}; c=${pair#*:}
  printf '%s %s ' "$d" "$c"; git -C "$d" cat-file -t "$c" 2>&1 | head -1
done
docker --version 2>&1 | head -1 || true
docker compose version 2>&1 | head -1 || true
docker buildx version 2>&1 | head -1 || true
nproc; free -g | sed -n 2p; df -h /root | tail -1
