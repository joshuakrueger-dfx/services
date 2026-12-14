#!/usr/bin/env python3
"""Resolves the conflict of merging fix/spark-sign-answer-size (5728f3ad) into the integration.

One hunk in the imports of test/spark/spark-service.spec.ts: the integration imports a list from './bolt11.fixtures'
that already holds BOLT11_INVOICE, the fix imports BOLT11_INVOICE alone and its own fixtures. Both are kept, without
the second import of './bolt11.fixtures'.
"""
import re
import subprocess
import sys

ROOT = sys.argv[1]
PATH = "test/spark/spark-service.spec.ts"
HUNK = re.compile(r"<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n", re.S)

with open(f"{ROOT}/{PATH}", encoding="utf-8") as handle:
    text = handle.read()


def both(match):
    ours, theirs = match.group(1), match.group(2)
    assert "BOLT11_INVOICE," in ours, ours
    kept = [line for line in theirs.splitlines(keepends=True) if "from './bolt11.fixtures'" not in line]
    return ours + "".join(kept)


text, count = HUNK.subn(both, text)
assert count == 1, count
with open(f"{ROOT}/{PATH}", "w", encoding="utf-8") as handle:
    handle.write(text)
subprocess.run(["git", "-C", ROOT, "add", PATH], check=True)
print(f"both import lists: {PATH}")
