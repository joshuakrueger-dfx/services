#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# Step 1 complete: the local integration branch `integ` of wallet-api for the Full-Stack test. Never pushed.
# Base: DFXswiss develop 952a764b (the base every branch was built on). Order and heads:
#   963788d9 fix/spark-sync-claim-signature (on fix/spark-sync-no-lnurl-server 3e66b1a7)
#   517a521e feat/spark-sync-fiat-rates
#   1bc03927 feat/wallet-destination
#   b04e23fd fix/spark-send-leaf-swap (on feat/spark-send-request-id-fiat-renew d8887c3c)
#   5e1e738e feat/spark-local-network (on feat/spark-network-per-environment 8fb82aa3)
#   475f3cdf feat/payment-passkey-confirmation
#   eca6505f feat/spark-receive-paid-balance-fiat
set -euo pipefail
W=/root/fs/wallet-api
MERGES="963788d9 517a521e 1bc03927 b04e23fd 5e1e738e" bash ${FS_DIR:-/workspace/fs}/10_merge_try.sh
python3 ${FS_DIR:-/workspace/fs}/11_resolve_network.py "$W"
cd "$W"
git commit -q -m "integ: Spark network (11 files, see fs/11_resolve_network.py)"
git merge -q --no-edit 475f3cdf >/dev/null 2>&1 || true
python3 ${FS_DIR:-/workspace/fs}/12_resolve_union.py "$W"
git commit -q -m "integ: payment confirmation (union lists, migration 1799150000000)"
git merge -q --no-edit eca6505f >/dev/null 2>&1 || true
git checkout --ours -- src/spark/bolt11.ts src/spark/spark-network.ts
git add -A
git commit -q -m "integ: receive state (bolt11.ts and spark-network.ts as integrated)"

# Local-only configuration of the Full-Stack test; no pushed branch carries it. Switching Spark on in loc.ts of
# wallet-api is the owner's separate configuration pull request.
sed -i -E 's/^(    spark: )false,/\1true,/; s/^(    destinationCheck: )false,/\1true,/; s/^(    paymentConfirmation: )false,/\1true,/' src/config/environments/loc.ts
# Product fix found by the Full-Stack test (lost with its session before it was pushed, rebuilt here; belongs on a
# branch fix/spark-sign-answer-size): the answer of a sign request for a swap of many leaves exceeds 64 KiB.
sed -i 's|maxAnswerBytes: 64 \* 1024,|maxAnswerBytes: 512 * 1024,|' src/spark/spark.service.ts
git commit -q -am "integ (local only): Spark, destinationCheck, paymentConfirmation on in loc; sign answers up to 512 KiB"
[ -d node_modules ] || npm ci >/dev/null 2>&1
npm run build 2>&1 | tail -2
git log --oneline | head -8
