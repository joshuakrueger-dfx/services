#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Step 4b: the production build of the app for the Full-Stack test (features of loc, API address localhost:3000).
set -euo pipefail
cd /root/fs/app
export REACT_APP_API_URL=http://localhost:3000 REACT_APP_PUBLIC_URL=http://localhost:3001 REACT_APP_BUILD_ID=fs
export REACT_APP_FEATURE_ENV=loc CI=false NODE_OPTIONS=--max-old-space-size=6144
node scripts/generate-version.js >/dev/null
npx react-app-rewired build >/root/fs/app-build.log 2>&1
echo "build ok: $(ls build/static/js | wc -l) js files"
