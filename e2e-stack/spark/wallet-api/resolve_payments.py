#!/usr/bin/env python3
"""Resolves the conflict of merging feat/spark-payments-contract (c455b8cb) into the integration.

One hunk in the imports of test/spark/spark-service.spec.ts: the integration's import list stays, with the two names
the branch adds to it (`paymentView` of the service, the type `PaymentRow` of the store).
"""
import re
import subprocess
import sys

ROOT = sys.argv[1]
PATH = "test/spark/spark-service.spec.ts"
HUNK = re.compile(r"<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n", re.S)

with open(f"{ROOT}/{PATH}", encoding="utf-8") as handle:
    text = handle.read()


def swap(text, old, new):
    assert text.count(old) == 1, (old, text.count(old))
    return text.replace(old, new)


def both(match):
    ours, theirs = match.group(1), match.group(2)
    assert "paymentView" in theirs and "PaymentRow" in theirs, theirs
    ours = swap(ours, "import { SPARK_LIMITS, SparkService } from", "import { SPARK_LIMITS, SparkService, paymentView } from")
    return swap(ours, "import type { SparkStore } from", "import type { PaymentRow, SparkStore } from")


text, count = HUNK.subn(both, text)
assert count == 1, count
with open(f"{ROOT}/{PATH}", "w", encoding="utf-8") as handle:
    handle.write(text)
subprocess.run(["git", "-C", ROOT, "add", PATH], check=True)
print(f"both import lists: {PATH}")
