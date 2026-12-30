#!/bin/bash
# fs.sh <run>...: the named test runs with scripts/test-runs/start.js; prints failures and the record lines. It ends
# itself (LIMIT seconds) before the time limit of the test VM, so the lines are never lost.
source "$(dirname "$0")/lib.sh"
timeout -s INT -k 60 "${LIMIT:-4600}" node scripts/test-runs/start.js "$@" >/tmp/fs.log 2>&1
echo "exit=$? (124: ended by my own limit)"
sed -i 's/\x1b\[[0-9;]*[A-Za-z]//g' /tmp/fs.log
echo "== failed"; python3 -I "$S/why.py" /tmp/fs.log 0 "${MAXF:-14}" | cut -c1-160 | head -c 5200; echo
grep -E "^\s+[0-9]+ (passed|failed|flaky|did not run|skipped)" /tmp/fs.log
grep -E "^test-run " /tmp/fs.log | sort -u
grep -qE "^test-run " /tmp/fs.log || tail -25 /tmp/fs.log | cut -c1-250
