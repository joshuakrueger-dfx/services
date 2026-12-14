#!/usr/bin/env python3
"""Resolves the conflicts of merging feat/payment-passkey-confirmation and later branches into the integration.

Documents take the integration's side. Lists (migrations, coverage lists, DTO fields, schema lists) keep both sides.
The migration PaymentConfirmation carried the same number as SparkSendRenew (1799140000000); it becomes 1799150000000
in file name, class name and every reference.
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

OLD, NEW = "1799140000000", "1799150000000"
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
