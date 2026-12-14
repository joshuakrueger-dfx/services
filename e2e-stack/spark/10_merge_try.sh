#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Step 1: local integration branch of wallet-api (never pushed). Documents in conflict take the integration's side
# (DOC_OURS); code conflicts stop the script and are listed.
set -uo pipefail
cd /root/fs/wallet-api
git config user.email integ@example.invalid; git config user.name integ
git merge --abort 2>/dev/null; git checkout -q -f -B integ ${BASE:-952a764b}
for c in ${MERGES:-963788d9 517a521e 1bc03927 b04e23fd 5e1e738e}; do
  echo "== merge $c"
  if git merge -q --no-edit "$c" >/dev/null 2>&1; then echo clean; continue; fi
  for f in $(git diff --name-only --diff-filter=U); do
    case "$f" in docs/*|README.md|CONTRIBUTING.md) git checkout --ours -- "$f"; git add "$f"; echo "  doc ours: $f";; esac
  done
  left=$(git diff --name-only --diff-filter=U)
  if [ -n "$left" ]; then echo "$left" | sed 's/^/  CODE CONFLICT /'; echo "STOP at $c"; exit 0; fi
  git commit -q --no-edit; echo "  resolved (documents only)"
done
echo ALL MERGED; git log --oneline | head -3
