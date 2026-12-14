#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# (Re)starts the stand-in for front-api and the DFX API and the static server of the app build.
set -uo pipefail
mkdir -p /root/fs/run
if [ -f /root/fs/run/standin.pid ]; then kill "$(cat /root/fs/run/standin.pid)" 2>/dev/null || true; sleep 1; fi
cp ${FS_DIR:-/workspace/fs}/stack/front-standin.mjs /root/fs/run/standin-server.mjs
cd /root/fs/run
nohup node standin-server.mjs >standin.out 2>&1 &
echo $! >standin.pid
sleep 1
curl -s -o /dev/null -w "app %{http_code}, " http://127.0.0.1:3001/wallet
curl -s -o /dev/null -w "language %{http_code}\n" http://127.0.0.1:3000/v1/language
