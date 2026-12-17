#!/usr/bin/env python3
"""Resolves the conflicts of merging feat/payment-passkey-confirmation and later branches into the integration.

Documents take the integration's side. Lists (migrations, coverage lists, DTO fields, schema lists) keep both sides.
The migration PaymentConfirmation carries the same number as SparkSendSignContext (1799180000000); it takes the next
free number after the integration's last migration, in file name, class name and every reference.
"""
import os
import re
import subprocess
import sys

ROOT = sys.argv[1]
HUNK = re.compile(r"<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n", re.S)


def git(*args):
    return subprocess.run(["git", "-C", ROOT, *args], capture_output=True, text=True, check=True).stdout


for path in git("diff", "--name-only", "--diff-filter=U").split():
    full = f"{ROOT}/{path}"
    if path.startswith("docs/") or path in ("README.md", "CONTRIBUTING.md"):
        git("checkout", "--ours", "--", path)
        print("doc ours:", path)
        continue
    with open(full, encoding="utf-8") as handle:
        text = handle.read()
    text, count = HUNK.subn(lambda m: m.group(1) + m.group(2), text)
    with open(full, "w", encoding="utf-8") as handle:
        handle.write(text)
    print(f"union ({count}):", path)

# src/spark/spark.module.ts: each side adds one module to `imports`; the union above left two `imports` lines.
MODULE = f"{ROOT}/src/spark/spark.module.ts"
with open(MODULE, encoding="utf-8") as handle:
    text = handle.read()
ONE = "  imports: [AuthModule, WalletConfigModule, DestinationModule],\n"
TWO = "  imports: [AuthModule, WalletConfigModule, PaymentConfirmationModule],\n"
if ONE in text and TWO in text:
    text = text.replace(ONE, "").replace(
        TWO, "  imports: [AuthModule, WalletConfigModule, DestinationModule, PaymentConfirmationModule],\n"
    )
    with open(MODULE, "w", encoding="utf-8") as handle:
        handle.write(text)
    print("one imports list:", "src/spark/spark.module.ts")

# feat/payment-passkey-confirmation-2 at 91d45045 numbers its migration 1799180000000, the number
# SparkSendSignContext has on feat/spark-sync-sign-context (c511d0d2): it takes the next free number after the last
# migration of the integration and runs after it (1799190000000 without scan to pay; with the scan-to-pay stack, whose
# LnurlLookup is 1799190000000 and SparkSendLookup 1799200000000, it is 1799210000000).
OLD = "1799180000000"
NEW = str(
    max(
        int(name.split("-")[0])
        for name in os.listdir(f"{ROOT}/src/migrations")
        if name[:1].isdigit() and not name.endswith("-PaymentConfirmation.ts")
    )
    + 10000000
)
if os.path.exists(f"{ROOT}/src/migrations/{OLD}-PaymentConfirmation.ts"):
    git("mv", "-f", f"src/migrations/{OLD}-PaymentConfirmation.ts", f"src/migrations/{NEW}-PaymentConfirmation.ts")
    for path in git("grep", "-l", f"PaymentConfirmation{OLD}\\|{OLD}-PaymentConfirmation", "--", "src", "test", "*.js", "*.md").split():
        with open(f"{ROOT}/{path}", encoding="utf-8") as handle:
            text = handle.read()
        text = text.replace(f"PaymentConfirmation{OLD}", f"PaymentConfirmation{NEW}").replace(
            f"{OLD}-PaymentConfirmation", f"{NEW}-PaymentConfirmation"
        )
        with open(f"{ROOT}/{path}", "w", encoding="utf-8") as handle:
            handle.write(text)
        print("renumbered in:", path)
git("add", "-A")
print("resolved")
