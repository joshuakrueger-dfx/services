#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Full-Stack test for Lightning: the local integration branch `integ` of wallet-api, in the work directory
# (E2E_SPARK_WORK/wallet-api). It exists only until the branches below are merged into wallet-api's develop; it is
# never pushed. Base (DFXswiss develop f1fe45e9) and heads are in pins.sh, in merge order:
#   72a0733a fix/spark-sync-no-lnurl-server
#   d520905d fix/spark-sync-claim-message-rule (on fix/spark-sync-claim-signature 535cae09)
#   7b5c6cf6 feat/spark-sync-fiat-rates
#   56ef3b50 fix/spark-send-leaf-swap-2 (on feat/spark-send-request-id-fiat-renew-2 c1f5043e, on
#            feat/wallet-destination-2 8ac546e3)
#   90b31acf feat/spark-send-cleanup (on c1f5043e)
#   f51b5504 test/spark-send-retry-states (on c1f5043e)
#   2c3cc4ba feat/spark-local-network-2 (on feat/spark-network-per-environment-2 46678a78)
#   5332deea feat/payment-passkey-confirmation-2
#   0502198a feat/spark-receive-paid-balance-fiat
#   a2ca2593 fix/spark-sync-leaf-cap (on fix/spark-sign-answer-size 4896d29b)
#   c455b8cb feat/spark-payments-contract
# A branch that starts with its own copy of a commit the integration already holds (same patch, another commit id:
# the claim and the leaf-cap branch both start with the commit of fix/spark-sync-no-lnurl-server) is first replayed
# without that copy, as a rebase onto the merged branch does. Conflicts are resolved by rule (../README.md, "Merge
# conflicts resolved"): documents keep the integration's side, the resolvers of ../wallet-api/ resolve code and
# tests, and wallet-api/adapt_tests.py adapts the test files to the resolved code. A conflict no rule covers stops
# the script. The result is what E2E_WALLET_API_REPO points at for the Spark run (scripts/up.sh with E2E_SPARK=1).
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/pins.sh"

W="$E2E_SPARK_WORK/wallet-api"
R="$SPARK_DIR/wallet-api"
cd "$W"
git config user.email integration@example.invalid
git config user.name integration
git merge --abort 2> /dev/null || true
git rebase --abort 2> /dev/null || true
git checkout -q -f -B integ "$WALLET_API_BASE"
git clean -qfd -e node_modules

unresolved() { git diff --name-only --diff-filter=U; }
patch_id() { git show "$1" | git patch-id | cut -d' ' -f1; }

# The head to merge for a branch: the branch itself, or, when its first commits are copies of commits the
# integration holds (same patch id), the branch replayed onto the integrated commit of the last such copy.
without_copies() { # head
  local head=$1 commit id match last_copy="" last_match=""
  for commit in $(git rev-list --reverse --first-parent "$WALLET_API_BASE..$head"); do
    if git merge-base --is-ancestor "$commit" HEAD; then continue; fi
    id="$(patch_id "$commit")"
    match=""
    for integrated in $(git rev-list --no-merges "$WALLET_API_BASE..HEAD"); do
      if [[ "$(patch_id "$integrated")" == "$id" ]]; then
        match=$integrated
        break
      fi
    done
    [[ -n "$match" ]] || break
    last_copy=$commit
    last_match=$match
  done
  if [[ -z "$last_copy" ]]; then
    git rev-parse "$head"
    return
  fi
  echo "   $(git rev-parse --short=8 "$last_copy") is a copy of the integrated $(git rev-parse --short=8 "$last_match"): replayed without it" >&2
  git checkout -q --detach "$head"
  git rebase -q --onto "$last_match" "$last_copy" > /dev/null
  git rev-parse HEAD
  git checkout -q integ
}

for commit in $WALLET_API_MERGES; do
  echo "== merge $commit"
  head="$(without_copies "$commit")"
  if git merge -q --no-edit -m "Merge $commit" "$head" > /dev/null 2>&1; then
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
      f51b5504*) python3 "$R/resolve_retry_states.py" "$W" ;;
      2c3cc4ba*)
        python3 "$R/resolve_network_tests.py" "$W"
        python3 "$R/resolve_network.py" "$W"
        ;;
      5332deea*) python3 "$R/resolve_union.py" "$W" ;;
      0502198a*)
        # Added on both sides. The integration's files hold everything the branch's hold, and the regtest invoice
        # of the fixtures besides.
        for file in src/spark/bolt11.ts src/spark/spark-network.ts test/spark/bolt11.fixtures.ts; do
          if unresolved | grep -qx "$file"; then
            git checkout --ours -- "$file"
            git add "$file"
            echo "   added on both sides, kept as integrated: $file"
          fi
        done
        if unresolved | grep -qx test/sync/spark.db-spec.ts; then python3 "$R/resolve_receive.py" "$W"; fi
        ;;
      a2ca2593*) python3 "$R/resolve_leaf_cap.py" "$W" ;;
      c455b8cb*) python3 "$R/resolve_payments.py" "$W" ;;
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
git --no-pager log --oneline -18
