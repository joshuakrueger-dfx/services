#!/usr/bin/env python3
"""Resolves the conflicts the scan-to-pay stack (feat/spark-scan-to-pay-send 6b66091d) has with the later heads.

Runs after the resolvers of a merge (integrate-wallet-api.sh), on every file that is still in conflict and that a rule
below names; it leaves every other file as it is, so a conflict no rule covers still stops the script.

Rules, each because both sides only add:
- src/config/config.module.ts: the host list of scan to pay (`createLnurlHostList`, `LnurlHostList`) and the network
  setting of the local network (`createSparkNetworkSetting`, `SparkNetworkSetting`) are both kept and both exported.
- src/spark/spark.dto.ts: the destination's comment of the network branch (the deployment's network), with the
  sentence of scan to pay that `destination` is required unless `lookupId` is given.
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


def resolve(path, choose):
    index = [0]

    def repl(match):
        # The diff3 style puts the common ancestor after `|||||||` in the first part; the rules read the two sides.
        ours = re.sub(r"\|\|\|\|\|\|\| [^\n]*\n.*", "", match.group(1), flags=re.S)
        text = choose(index[0], ours, match.group(2))
        index[0] += 1
        return text

    write(path, HUNK.sub(repl, read(path)))


def config_module(i, ours, theirs):
    if i == 0:
        assert "createLnurlHostList" in ours and "createSparkNetworkSetting" in theirs, (ours, theirs)
        return ours + "  );\n}\n\n" + theirs
    assert "LnurlHostList" in ours and "SparkNetworkSetting" in theirs, (ours, theirs)
    return ours.replace("LnurlHostList]", "LnurlHostList, SparkNetworkSetting]")


def spark_dto(i, ours, theirs):
    assert "lookupId" in ours and "SPARK_NETWORK" in theirs, (ours, theirs)
    return theirs + "   * Required unless `lookupId` is given.\n"


def additions(i, ours, theirs):
    """Both sides added lines here: the integration's lines, and those of the incoming side it does not hold yet."""
    have = set(ours.splitlines())
    return ours + "".join(line + "\n" for line in theirs.splitlines() if line not in have)


RULES = {
    "src/config/config.module.ts": config_module,
    "src/spark/spark.dto.ts": spark_dto,
    # feat/spark-receive-paid-balance-fiat (0502198a): its imports next to those of scan to pay; the decoder's tests of
    # the payment and description hash (scan to pay) stay, the receive branch adds none there.
    "src/spark/spark.store.ts": additions,
    "src/spark/spark.service.ts": additions,
    "test/spark/bolt11.spec.ts": additions,
}


def replace(path, old, new):
    text = read(path)
    assert text.count(old) == 1, (path, old)
    write(path, text.replace(old, new))


def network():
    """After the network branch (2c3cc4ba): the scan-to-pay code read the network as the constant `sparkNetwork()`,
    which the network branch removes; like every other reader (resolve_network.py) it takes the configured network."""
    # The destination check: DestinationService gets the network setting (scan to pay added the host list to its
    # constructor, so resolve_network.py's own edit of the constructor did not apply).
    replace(
        "src/destination/destination.service.ts",
        "    private readonly lnurlHosts: LnurlHostList,\n  ) {}",
        "    private readonly lnurlHosts: LnurlHostList,\n    private readonly spark: SparkNetworkSetting,\n  ) {}",
    )
    # The send of a lookup reads its destination on the deployment's network.
    replace(
        "src/spark/spark.service.ts",
        "readSparkDestination(request.destination ?? '')",
        "readSparkDestination(request.destination ?? '', this.network)",
    )
    replace(
        "src/spark/spark.service.ts",
        "readSparkDestination(offer.invoice.bolt11)",
        "readSparkDestination(offer.invoice.bolt11, this.network)",
    )
    # The resolver of the sync service: the invoice of a callback must be of the configured network (SPARK_NETWORK of
    # the sync service), read once by the module.
    path = "src/sync/lnurl/lnurl-resolver.ts"
    replace(
        path,
        "import { sparkNetwork } from '../../spark/spark-network';",
        "import type { SparkNetwork } from '../../spark/spark-network';",
    )
    replace(
        path,
        "  /** The time expiries are compared with, Unix milliseconds. */\n  now: number;\n};",
        "  /** The time expiries are compared with, Unix milliseconds. */\n  now: number;\n"
        "  /** The Spark network of the deployment (`SPARK_NETWORK`, mainnet without it): the invoice must be of it. */\n"
        "  network?: SparkNetwork;\n};",
    )
    replace(
        path,
        "function readInvoice(offer: ScanToPayOffer, answer: unknown, amountMsat: number, now: number) {",
        "function readInvoice(\n  offer: ScanToPayOffer,\n  answer: unknown,\n  amountMsat: number,\n  now: number,\n"
        "  network: SparkNetwork,\n) {",
    )
    replace(
        path,
        "input.network !== sparkNetwork()",
        "!isOfSparkNetwork(input, network)",
    )
    replace(
        path,
        "readInvoice(offer, answer, amountMsat, request.now)",
        "readInvoice(offer, answer, amountMsat, request.now, request.network ?? 'mainnet')",
    )
    text = read(path)
    imports = re.search(r"import \{([^}]*)\} from '../../spark/spark-destination';", text)
    assert imports, path
    names = sorted({name.strip() for name in imports.group(1).split(",") if name.strip()} | {"isOfSparkNetwork"})
    write(path, text.replace(imports.group(0), "import { " + ", ".join(names) + " } from '../../spark/spark-destination';"))
    path = "src/sync/lnurl/lnurl-module.ts"
    replace(
        path,
        "import { readWalletLookups } from '../../config/wallet-lookups';\n",
        "import { readWalletLookups } from '../../config/wallet-lookups';\n"
        "import { SparkNetwork, readSparkNetwork } from '../../spark/spark-network';\n",
    )
    replace(
        path,
        "export function resolveLookup(getJson: LnurlGetJson, row: LnurlLookupRow, now: number) {",
        "export function resolveLookup(\n  getJson: LnurlGetJson,\n  row: LnurlLookupRow,\n  now: number,\n"
        "  network: SparkNetwork = 'mainnet',\n) {",
    )
    replace(path, "    now,\n  });\n}", "    now,\n    network,\n  });\n}")
    replace(
        path,
        "    const now = deps.now ?? Date.now;\n",
        "    const now = deps.now ?? Date.now;\n    const network = readSparkNetwork(env, config.environment);\n",
    )
    replace(path, "resolveLookup(getJson, row, now())", "resolveLookup(getJson, row, now(), network)")
    subprocess.run(["git", "-C", ROOT, "add", "-A"], check=True)
    print("   scan to pay, the configured network: destination, send of a lookup, LNURL resolver")


if sys.argv[2:] == ["network"]:
    network()
    sys.exit(0)

for path in RULES:
    if "<<<<<<< HEAD" not in read(path):
        continue
    resolve(path, RULES[path])
    subprocess.run(["git", "-C", ROOT, "add", path], check=True)
    print("   scan to pay, both sides:", path)
