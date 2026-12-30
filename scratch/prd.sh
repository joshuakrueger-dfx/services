#!/bin/bash
# prd.sh <spec or flag>...: the full-stack tests against builds of the switch set prd (never entered as a row).
# OLD_FILL=1: with the former fillSats, to see the case of the fiat values red without the fix.
source "$(dirname "$0")/lib.sh"
export E2E_SWITCH_SET=prd
[ -n "$OLD_FILL" ] && python3 - <<'P'
f = 'e2e-stack/specs/fixtures/passkey-send-flow.ts'
s = open(f).read()
a = s.index("  const field = step.getByLabel('Amount (sats)', { exact: true });\n  // Once in sats")
b = s.index("  return `${sats} sats`;", a)
open(f, 'w').write(s[:a] + "  await (await amountInSats(step)).fill(String(sats));\n" + s[b:])
P
timeout -s INT -k 60 "${LIMIT:-4600}" bash e2e-stack/scripts/run.sh "$@" >/tmp/fs.log 2>&1
echo "exit=$?"; sed -i 's/\x1b\[[0-9;]*[A-Za-z]//g' /tmp/fs.log
python3 -I "$S/why.py" /tmp/fs.log 0 20 | cut -c1-220 | head -c 9000; echo
grep -E "^\s+[0-9]+ (passed|failed|flaky|did not run|skipped)" /tmp/fs.log || tail -30 /tmp/fs.log | cut -c1-250
