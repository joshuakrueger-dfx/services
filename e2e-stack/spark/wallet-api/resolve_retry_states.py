#!/usr/bin/env python3
"""Resolves the conflict of merging test/spark-send-retry-states (f51b5504) after feat/spark-send-cleanup (90b31acf).

One hunk in test/sync/spark.db-spec.ts: both branches add a `describe` at the end of the same outer block, the cleanup
branch "the purge of final sends", this branch "a send of every state, asked for again with its request id". Both are
kept: the first one is closed, the second one follows and takes the closing line after the hunk.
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
    assert ours.lstrip().startswith("describe('the purge of final sends'"), ours[:80]
    assert theirs.lstrip().startswith("describe('a send of every state"), theirs[:80]
    return ours + "  });\n\n" + theirs


text, count = HUNK.subn(both, text)
assert count == 1, count
assert "<<<<<<<" not in text and ">>>>>>>" not in text
with open(f"{ROOT}/{PATH}", "w", encoding="utf-8") as handle:
    handle.write(text)
subprocess.run(["git", "-C", ROOT, "add", PATH], check=True)
print(f"both describes: {PATH}")
