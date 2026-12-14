#!/usr/bin/env python3
"""Resolves the conflicts of merging fix/spark-sync-leaf-cap (a2ca2593, on fix/spark-sign-answer-size 4896d29b) into
the integration, which holds the claim signature (d520905d) and the leaf swap of a send (56ef3b50).

Rule: both sides' behaviour is kept, the leaf cap first.
- src/sync/spark/sign-bridge.ts: a signer call over more leaves than the cap is refused before anything else of the
  call runs (no sign request, no claim payload opened); the claim branch's bookkeeping of the claim signing payload
  stays around the bridge call, and a refusal of that call is reported to `onRefused` as the cap branch does.
- src/sync/spark/spark-wallets.ts: `sparkErrorCode` knows both errors; the wallet's one pair of proxy signers (the
  swap branch keeps it for the leaf swap) is built with the cap branch's refusal callback; a prepare builds its
  package through the swap branch's `transferPackage` and then applies the cap to the transfer package it returns.
- tests: both sides' blocks are kept (test/spark/spark-http.spec.ts, test/sync/spark/spark-wallets.spec.ts), and
  both import lists (test/spark/spark-service.spec.ts).
"""
import re
import subprocess
import sys

ROOT = sys.argv[1]
HUNK = re.compile(r"<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n", re.S)


def read(path):
    with open(f"{ROOT}/{path}", encoding="utf-8") as handle:
        return handle.read()


def write(path, text):
    assert "<<<<<<<" not in text and ">>>>>>>" not in text, path
    with open(f"{ROOT}/{path}", "w", encoding="utf-8") as handle:
        handle.write(text)
    subprocess.run(["git", "-C", ROOT, "add", path], check=True)


def resolve(path, choose, expected):
    index = [0]

    def repl(match):
        result = choose(index[0], match.group(1), match.group(2))
        index[0] += 1
        return result

    text, count = HUNK.subn(repl, read(path))
    assert count == expected, (path, count)
    write(path, text)
    print(f"both sides ({count}): {path}")


def swap(text, old, new):
    assert text.count(old) == 1, (old, text.count(old))
    return text.replace(old, new)


# --- src/sync/spark/sign-bridge.ts ----------------------------------------------------------------------------------
def bridge(index, ours, theirs):
    cap = theirs.split("      try {\n")[0]
    assert "LEAF_LIMIT_REFUSAL" in cap and "bridge.call" not in cap, cap
    ours = swap(
        ours,
        "      const answer = await bridge.call(accountId, current, 'spark', method, args);\n",
        "      let answer: unknown;\n"
        "      try {\n"
        "        answer = await bridge.call(accountId, current, 'spark', method, args);\n"
        "      } catch (error) {\n"
        "        if (error instanceof SignRefusedError) {\n"
        "          onRefused({ method, code: error.code });\n"
        "        }\n"
        "        throw error;\n"
        "      }\n",
    )
    return cap + ours


resolve("src/sync/spark/sign-bridge.ts", bridge, 1)


# --- src/sync/spark/spark-wallets.ts --------------------------------------------------------------------------------
def wallets(index, ours, theirs):
    if index == 0:
        # Two `if` blocks of sparkErrorCode; the closing brace after the hunk ends the second.
        return ours + "  }\n" + theirs
    if index == 1:
        assert ours == "        signers,\n", ours
        return ours
    lines = theirs.splitlines(keepends=True)
    assert "buildUnsignedTransferPackage" in lines[0] and "transferPackage(" in ours, (ours, lines[0])
    return ours + "".join(lines[1:])


resolve("src/sync/spark/spark-wallets.ts", wallets, 3)
text = read("src/sync/spark/spark-wallets.ts")
text = swap(
    text,
    "      const signers = proxySigners(this.deps.bridge, accountId, identityPublicKey, () => wallet.job);\n",
    "      const signers = proxySigners(\n"
    "        this.deps.bridge,\n"
    "        accountId,\n"
    "        identityPublicKey,\n"
    "        () => wallet.job,\n"
    "        ({ code }) => {\n"
    "          if (SIZE_REFUSALS.has(code)) {\n"
    "            wallet.refusal = code;\n"
    "          }\n"
    "        },\n"
    "      );\n",
)
write("src/sync/spark/spark-wallets.ts", text)

# --- tests ----------------------------------------------------------------------------------------------------------
resolve("test/spark/spark-http.spec.ts", lambda index, ours, theirs: ours + "});\n\n" + theirs, 1)
resolve("test/sync/spark/spark-wallets.spec.ts", lambda index, ours, theirs: ours + "    });\n  });\n\n" + theirs, 1)


def service(index, ours, theirs):
    assert "BOLT11_INVOICE," in ours, ours
    kept = [line for line in theirs.splitlines(keepends=True) if "from './bolt11.fixtures'" not in line]
    return ours + "".join(kept)


resolve("test/spark/spark-service.spec.ts", service, 1)
print("resolved")
