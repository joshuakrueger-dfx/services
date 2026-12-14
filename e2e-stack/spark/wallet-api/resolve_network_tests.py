#!/usr/bin/env python3
"""Resolves the five test files in conflict when the Spark-network branches (5e1e738e) meet the destination and send
state. Runs before resolve_network.py, which resolves the code.

Rule: both sides' tests are kept. Where one side renamed what the other side's test calls, the test is moved to the
integrated code: the configured network is an argument (adapt_tests.py adds it to every call that lacks it), the table
of input networks is SPARK_INPUT_NETWORKS, and `hasUnsettledSendTo` is `unsettledSendTo`.
"""
import re
import subprocess
import sys

ROOT = sys.argv[1]
HUNK = re.compile(r"<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n", re.S)


def resolve(path, choose, expected):
    with open(f"{ROOT}/{path}", encoding="utf-8") as handle:
        text = handle.read()
    index = [0]

    def repl(match):
        result = choose(index[0], match.group(1), match.group(2))
        index[0] += 1
        return result

    text, count = HUNK.subn(repl, text)
    assert count == expected, (path, count)
    assert "<<<<<<<" not in text and ">>>>>>>" not in text, path
    with open(f"{ROOT}/{path}", "w", encoding="utf-8") as handle:
        handle.write(text)
    subprocess.run(["git", "-C", ROOT, "add", path], check=True)
    print(f"both sides ({count}): {path}")


def swap(text, old, new, count=1):
    assert text.count(old) == count, (old, text.count(old))
    return text.replace(old, new)


both = lambda index, ours, theirs: ours + theirs

resolve("test/spark-address.spec.ts", both, 1)
resolve("test/spark/bolt11.fixtures.ts", both, 1)


def destination(index, ours, theirs):
    if index == 0:
        return (
            "import { classifySparkDestination, readSparkInput } from '../../src/spark/spark-destination';\n"
            "import { SPARK_INPUT_NETWORKS } from '../../src/spark/spark-network';\n"
            "import { KEY_G, VALID_SPARK_ADDRESS, encodeSpark, sparkPayload } from '../spark-address.fixtures';\n"
            "import {\n  BOLT11_INVOICE,\n  BOLT11_REGTEST_INVOICE,\n  BOLT11_SPEC,\n  BOLT11_SPEC_INVALID,\n"
            "  bech32String,\n  bolt11Invoice,\n  expiryField,\n} from './bolt11.fixtures';\n"
            "\nconst REGTEST_SPARK_ADDRESS = encodeSpark(sparkPayload(KEY_G), 'sparkrt');\n"
        )
    if index == 1:
        return ours
    return ours.splitlines(keepends=True)[0] + theirs


resolve("test/spark/spark-destination.spec.ts", destination, 3)


def service(index, ours, theirs):
    if index == 0:
        ours = swap(
            ours,
            "import { KEY_2G, VALID_SPARK_ADDRESS, sparkAddress } from '../spark-address.fixtures';",
            "import {\n  KEY_2G,\n  KEY_G,\n  VALID_SPARK_ADDRESS,\n  encodeSpark,\n  sparkAddress,\n  sparkPayload,\n"
            "} from '../spark-address.fixtures';",
        )
        return swap(ours, "  BOLT11_INVOICE,\n", "  BOLT11_INVOICE,\n  BOLT11_REGTEST_INVOICE,\n")
    # The network branch's new test, then the title of the test both sides changed, as the send branch names it.
    lines = theirs.splitlines(keepends=True)
    assert lines[-1].lstrip().startswith("it('refuses a second unsettled send to the same invoice'"), lines[-1]
    return "".join(lines[:-1]) + ours


resolve("test/spark/spark-service.spec.ts", service, 2)


def database(index, ours, theirs):
    # The send branch's block is a `describe` whose end is the line after the hunk; the network branch's is a test
    # with the same end. The describe is closed here and the test follows it.
    theirs = re.sub(
        r"store\.createSend\((\w+), \{ destination: ('[^']+'), amountSats: (\w+) \}, 10\)",
        r"createSend(store, \1, \2, \3, 10)",
        theirs,
    )
    theirs = swap(
        theirs,
        "expect(await store.hasUnsettledSendTo(OTHER, 'lnbcrt1regtest')).toBe(true);",
        "expect(await store.unsettledSendTo(OTHER, 'lnbcrt1regtest')).toBe(first.id);",
    )
    theirs, count = re.subn(
        r"expect\(await store\.hasUnsettledSendTo\(([^)]*)\)\)\.toBe\(false\);",
        r"expect(await store.unsettledSendTo(\1)).toBeUndefined();",
        theirs,
    )
    assert count == 3 and "hasUnsettledSendTo" not in theirs, count
    return ours + "    });\n\n" + theirs


resolve("test/spark/spark.db-spec.ts", database, 1)
