#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Step 2a: the Lightning node of the local Spark stack from public sources.
# breez/spark-sdk pins the fork breez/ldk-server, which is not public. This builds upstream lightningdevkit/ldk-server
# at 8163f4fe with the public breez/ldk-node (branch ssp, 17f01bb5) and the protocol files the SSP (sspd) vendors.
set -euo pipefail
L=/root/fs/ldk-server
P=/root/fs/spark-sdk/crates/spark-service-provider/sspd/proto/ldk_server
cd "$L"
git checkout -q -f 8163f4fe139368613959bf4f10b19ee6a5b9b4ab && git clean -qfd
for f in api events types; do cp "$P/$f.proto" "ldk-server-grpc/src/proto/$f.proto"; done
sed -i 's#ldk-node = { git = "https://github.com/lightningdevkit/ldk-node", rev = "00dba456a10cb60172eaa74e0a8b11c5e0473dcc" }#ldk-node = { git = "https://github.com/breez/ldk-node", rev = "17f01bb5d244ec330e8b2c947ec8339a99e027a3" }#' ldk-server/Cargo.toml
grep -n "ldk-node" ldk-server/Cargo.toml
command -v cargo >/dev/null || { curl -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain 1.89.0 >/dev/null 2>&1; }
. "$HOME/.cargo/env"
command -v protoc >/dev/null || { apt-get update -qq && apt-get install -y -qq protobuf-compiler libprotobuf-dev pkg-config libssl-dev build-essential clang >/dev/null; }
cargo --version; protoc --version
