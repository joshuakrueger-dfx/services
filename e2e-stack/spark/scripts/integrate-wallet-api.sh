#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Full-Stack test for Lightning: the local integration branch `integ` of wallet-api, in the work directory
# (E2E_SPARK_WORK/wallet-api). It exists only until the branches below are merged into wallet-api's develop; it is
# never pushed. Base and heads are in pins.sh, in merge order:
#   963788d9 fix/spark-sync-claim-signature (on fix/spark-sync-no-lnurl-server 3e66b1a7)
#   517a521e feat/spark-sync-fiat-rates
#   1bc03927 feat/wallet-destination
#   b04e23fd fix/spark-send-leaf-swap (on feat/spark-send-request-id-fiat-renew d8887c3c)
#   5e1e738e feat/spark-local-network (on feat/spark-network-per-environment 8fb82aa3)
#   475f3cdf feat/payment-passkey-confirmation
#   eca6505f feat/spark-receive-paid-balance-fiat
#   5728f3ad fix/spark-sign-answer-size
# Conflicts are resolved by rule (../README.md, "Merge conflicts resolved"): documents keep the integration's side,
# wallet-api/resolve_network.py resolves the Spark network, wallet-api/resolve_union.py keeps both sides of lists, and
# wallet-api/adapt_tests.py adapts the test files to the resolved code. A conflict no rule covers stops the script.
# The result is what E2E_WALLET_API_REPO points at for the Spark run (scripts/up.sh with E2E_SPARK=1).
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/pins.sh"

W="$E2E_SPARK_WORK/wallet-api"
R="$SPARK_DIR/wallet-api"
cd "$W"
git config user.email integration@example.invalid
git config user.name integration
git merge --abort 2> /dev/null || true
git checkout -q -f -B integ "$WALLET_API_BASE"
git clean -qfd -e node_modules

unresolved() { git diff --name-only --diff-filter=U; }

for commit in $WALLET_API_MERGES; do
  echo "== merge $commit"
  if git merge -q --no-edit "$commit" > /dev/null 2>&1; then
    echo "   clean"
    continue
  fi
  echo "   in conflict: $(unresolved | tr '\n' ' ')"
  for file in $(unresolved); do
    case "$file" in
      docs/* | README.md | CONTRIBUTING.md)
        git checkout --ours -- "$file"
        git add "$file"
        echo "   document, integration's side: $file"
        ;;
    esac
  done
  if [[ -n "$(unresolved)" ]]; then
    case "$commit" in
      5e1e738e*)
        python3 "$R/resolve_network_tests.py" "$W"
        python3 "$R/resolve_network.py" "$W"
        ;;
      475f3cdf*) python3 "$R/resolve_union.py" "$W" ;;
      eca6505f*)
        # Added on both sides. The integration's files hold everything the branch's hold, and the regtest invoice
        # of the fixtures besides.
        for file in src/spark/bolt11.ts src/spark/spark-network.ts test/spark/bolt11.fixtures.ts; do
          if unresolved | grep -qx "$file"; then
            git checkout --ours -- "$file"
            git add "$file"
            echo "   added on both sides, kept as integrated: $file"
          fi
        done
        ;;
      5728f3ad*) python3 "$R/resolve_answer_size.py" "$W" ;;
    esac
  fi
  if [[ -n "$(unresolved)" ]]; then
    echo "STOP at $commit: no rule for" >&2
    unresolved >&2
    exit 1
  fi
  git add -A
  git commit -q --no-edit
done

if [[ -f "$R/adapt_tests.py" ]]; then
  python3 "$R/adapt_tests.py" "$W"
  git add -A
  git commit -q -m "Adapt the tests to the integrated Spark network" || true
fi

# The resolvers write code and tests by rule, not by the repository's formatter: format what they touched.
[[ -d node_modules ]] || npm ci > "$E2E_SPARK_WORK/wallet-api-ci.log" 2>&1
npx prettier --log-level warn --write "src/**/*.ts" "test/**/*.ts"
git add -A
git commit -q -m "Format the resolved files" || true
git log --oneline | head -12
