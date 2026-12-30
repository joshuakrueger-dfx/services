#!/bin/bash
# redapp.sh: the corrected full-stack checks against an app with the faults of redapp.py.
source "$(dirname "$0")/lib.sh"
python3 -I "$S/redapp.py" "$PWD" || exit 3
bash e2e-stack/scripts/up.sh >/tmp/up.log 2>&1; echo "up exit=$?"
one() {
  local n=$1; shift
  bash e2e-stack/scripts/reset.sh >/dev/null 2>&1; bash e2e-stack/scripts/tests.sh --project=chromium "$@" >/tmp/t.log 2>&1
  echo "== $n: exit=$?"; sed -i 's/\x1b\[[0-9;]*[A-Za-z]//g' /tmp/t.log
  grep -E "^\s+[0-9]+ (passed|failed|flaky|did not run|skipped)" /tmp/t.log || tail -8 /tmp/t.log | cut -c1-200
  grep -E "^\s*Locator:|Expected( string)?:|Received( string)?:|^\s*> *[0-9]+ \|" /tmp/t.log | cut -c1-190 | awk '!s[$0]++' | head -8
}
one amount specs/passkey-btc-amount.spec.ts --grep 'BTC switched to sats and back'
one title specs/passkey-load-reload-pages.spec.ts --grep 'PRF|prf'
one copy specs/passkey-wallet-buy-paused.spec.ts
one 'lost tap' specs/passkey-wallet.spec.ts --grep 'one click on Send and one on Receive'
bash e2e-stack/scripts/down.sh >/dev/null 2>&1
