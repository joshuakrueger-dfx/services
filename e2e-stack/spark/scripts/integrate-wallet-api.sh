#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Full-Stack test for Lightning: the local integration branch `integ` of wallet-api, in the work directory
# (E2E_SPARK_WORK/wallet-api). It exists only until the branches below are merged into wallet-api's develop; it is
# never pushed. Base (DFXswiss develop f1fe45e9) and heads are in pins.sh, in merge order:
#   7b5c6cf6 feat/spark-sync-fiat-rates
#   9e79a82f fix/spark-scan-to-pay-host-refusal, on 6b66091d feat/spark-scan-to-pay-send (on
#            feat/spark-scan-to-pay-lookup-table c3dd2abe, on
#            feat/spark-scan-to-pay-lnurl 85694776, on the stack's docs eb18ed05), on
#            fix/spark-sync-package-refunds-no-renewal 12395dd2, on feat/spark-sync-sign-context c511d0d2 (on
#            fix/spark-send-leaf-swap-2 56ef3b50; it brings in the proxy signer rules of
#            fix/spark-sync-claim-message-rule 0ce6a245, with the commit of fix/spark-sync-no-lnurl-server, and the
#            leaf cap of fix/spark-sync-leaf-cap fe3566b3)
#   90b31acf feat/spark-send-cleanup
#   f51b5504 test/spark-send-retry-states
#   2c3cc4ba feat/spark-local-network-2 (on feat/spark-network-per-environment-2 46678a78)
#   57b96881 feat/spark-local-operators (on 2c3cc4ba): the operators of the local network in GET /v1/wallet/config
#   91d45045 feat/payment-passkey-confirmation-2
#   0502198a feat/spark-receive-paid-balance-fiat
#   c455b8cb feat/spark-payments-contract
# Conflicts are resolved by rule (../README.md, "Merge conflicts resolved"): documents keep the integration's side,
# the resolvers of ../wallet-api/ resolve code and tests, and wallet-api/adapt_tests.py adapts the test files to the
# resolved code. A conflict no rule covers stops the script. The result is what E2E_WALLET_API_REPO points at for the
# Spark run (scripts/up.sh with E2E_SPARK=1).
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

# The resolvers written for the merge style (two sides) read hunks without the common ancestor; resolve_blocks.py
# needs the ancestor to tell an addition from a change (diff3).
style_of() { # commit
  case "$1" in
    2c3cc4ba* | 91d45045* | 0502198a*) echo merge ;;
    *) echo diff3 ;;
  esac
}

for commit in $WALLET_API_MERGES; do
  echo "== merge $commit"
  if git -c merge.conflictstyle="$(style_of "$commit")" merge -q --no-edit -m "Merge $commit" "$commit" > /dev/null 2>&1; then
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
      2c3cc4ba*)
        python3 "$R/resolve_network_tests.py" "$W"
        python3 "$R/resolve_network.py" "$W"
        python3 "$R/resolve_scan_to_pay.py" "$W" network
        ;;
      91d45045*) python3 "$R/resolve_union.py" "$W" ;;
      # G1 after D2 (owner decisions of 2026-12-17, both on 36bab14f).
      abe0dfc2*) python3 "$R/resolve_decisions.py" "$W" ;;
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
      *)
        # Both sides only add (imports, blocks of tests, declarations at the same place).
        # shellcheck disable=SC2046
        python3 "$R/resolve_blocks.py" "$W" $(unresolved)
        ;;
    esac
  fi
  # The scan-to-pay stack and a later head both add at the same place (resolve_scan_to_pay.py names each rule).
  python3 "$R/resolve_scan_to_pay.py" "$W"
  if grep -rlE '^(<<<<<<<|>>>>>>>) ' src test > /dev/null 2>&1; then
    echo "STOP at $commit: conflict markers left in" >&2
    grep -rlE '^(<<<<<<<|>>>>>>>) ' src test >&2
    exit 1
  fi
  git add -A
  if [[ -n "$(unresolved)" ]]; then
    echo "STOP at $commit: no rule for" >&2
    unresolved >&2
    exit 1
  fi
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
git --no-pager log --oneline -12
