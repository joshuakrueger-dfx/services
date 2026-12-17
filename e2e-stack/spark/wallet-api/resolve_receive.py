#!/usr/bin/env python3
"""Resolves the conflict of merging feat/spark-receive-paid-balance-fiat (0502198a) in test/sync/spark.db-spec.ts.

One hunk in the imports: the cleanup branch imports SPARK_SEND_RETENTION_MS next to SparkSyncStore, the receive branch
adds the import of toStoredPayment. Both are kept: the integration's import of the store, then the branch's new line.
"""
import re
import subprocess
import sys

ROOT = sys.argv[1]
PATH = "test/sync/spark.db-spec.ts"
HUNK = re.compile(r"<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n", re.S)

with open(f"{ROOT}/{PATH}", encoding="utf-8") as handle:
    text = handle.read()


def both(match):
    ours, theirs = match.group(1), match.group(2)
    assert "SparkSyncStore" in ours and "SPARK_SEND_RETENTION_MS" in ours, ours
    kept = [line for line in theirs.splitlines(keepends=True) if "/spark-store'" not in line]
    assert len(kept) == 1 and "toStoredPayment" in kept[0], theirs
    return ours + "".join(kept)


text, count = HUNK.subn(both, text)
assert count == 1, count
with open(f"{ROOT}/{PATH}", "w", encoding="utf-8") as handle:
    handle.write(text)
subprocess.run(["git", "-C", ROOT, "add", PATH], check=True)
print(f"both import lists: {PATH}")
