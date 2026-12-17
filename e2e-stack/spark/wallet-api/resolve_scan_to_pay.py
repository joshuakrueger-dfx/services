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
    stage3_network()
    subprocess.run(["git", "-C", ROOT, "add", "-A"], check=True)
    print("   scan to pay, the configured network: destination, send of a lookup, LNURL resolver")


def exists(path):
    try:
        read(path)
        return True
    except FileNotFoundError:
        return False


def stage3_network():
    """The stage-3 stack (ca221be5) read the network the same way; like every other reader it takes the configured one."""
    # The Lightning address decodes the account's stored Spark address on the deployment's network.
    path = "src/lightning-address/lightning-address.service.ts"
    if exists(path):
        replace(
            path,
            "import { SPARK_SESSION_LIVE_SECONDS } from '../spark/spark-session';\n",
            "import { SparkNetworkSetting } from '../spark/spark-network';\n"
            "import { SPARK_SESSION_LIVE_SECONDS } from '../spark/spark-session';\n",
        )
        replace(
            path,
            "    private readonly config: ConfigService,\n  ) {}",
            "    private readonly config: ConfigService,\n    private readonly spark: SparkNetworkSetting,\n  ) {}",
        )
        replace(
            path,
            "decodeSparkAddress(await this.store.storedSparkAddress(accountId))",
            "decodeSparkAddress(await this.store.storedSparkAddress(accountId), this.spark.network)",
        )
    # SparkService names the network type the network branch brought; the stack's imports took its place.
    path = "src/spark/spark.service.ts"
    if "SparkNetwork" in read(path) and "from './spark-network'" not in read(path):
        replace(
            path,
            "import { SPARK_SESSION_LIVE_SECONDS } from './spark-session';\n",
            "import type { SparkNetwork } from './spark-network';\nimport { SPARK_SESSION_LIVE_SECONDS } from './spark-session';\n",
        )
    # The portfolio's Spark holding is a test value on every network but mainnet: the configured one (SPARK_NETWORK
    # of the sync service), read once with the job's configuration.
    path = "src/sync/spark/spark-portfolio-source.ts"
    if exists(path):
        replace(
            path,
            "import { sparkNetwork } from '../../spark/spark-network';",
            "import type { SparkNetwork } from '../../spark/spark-network';",
        )
        replace(
            path,
            "export async function sparkHoldings(db: Queryable, walletAccountId: string): Promise<HoldingInput[]> {",
            "export async function sparkHoldings(\n  db: Queryable,\n  walletAccountId: string,\n"
            "  network: SparkNetwork = 'mainnet',\n): Promise<HoldingInput[]> {",
        )
        replace(path, "testValue: sparkNetwork().name !== 'mainnet',", "testValue: network !== 'mainnet',")
        path = "src/sync/portfolio/portfolio.module.ts"
        replace(
            path,
            "import { readWalletFeatures } from '../../config/wallet-features';\n",
            "import { readWalletFeatures } from '../../config/wallet-features';\n"
            "import { SparkNetwork, readSparkNetwork } from '../../spark/spark-network';\n",
        )
        replace(path, "  spark?: boolean;\n", "  spark?: boolean;\n  /** The Spark network of the deployment (`SPARK_NETWORK`). */\n  sparkNetwork?: SparkNetwork;\n")
        replace(
            path,
            "    spark: spark(environment),\n  };",
            "    spark: spark(environment),\n"
            "    ...(spark(environment) ? { sparkNetwork: readSparkNetwork(env, environment) } : {}),\n  };",
        )
        replace(
            path,
            "sparkHoldings(tx, account)",
            "sparkHoldings(tx, account, config.sparkNetwork)",
        )


WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
         "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"]


def feature_count_title():
    """test/wallet-features.spec.ts after feat/payment-passkey-confirmation-2 (91d45045): both sides add one feature
    (lightningAddress on the stage-3 stack, paymentConfirmation there), and resolve_union.py keeps both titles of the
    test that counts them; one title stays, with the count of the merged list."""
    path = "test/wallet-features.spec.ts"
    try:
        text = read(path)
    except FileNotFoundError:
        return
    titles = re.findall(r"  it\('knows exactly the (\w+) wallet features, in alphabetical order', \(\) => \{\n", text)
    if len(titles) < 2:
        return
    listed = re.search(r"expect\(\[\.\.\.WALLET_FEATURES\]\)\.toEqual\(\[(.*?)\]\);", text, re.S)
    count = len(re.findall(r"'[A-Za-z]+'", listed.group(1)))
    first = True

    def one(match):
        nonlocal first
        keep = first
        first = False
        return f"  it('knows exactly the {WORDS[count]} wallet features, in alphabetical order', () => {{\n" if keep else ""

    write(path, re.sub(r"  it\('knows exactly the \w+ wallet features, in alphabetical order', \(\) => \{\n", one, text))
    subprocess.run(["git", "-C", ROOT, "add", path], check=True)
    print(f"   one title of the feature count ({WORDS[count]}): {path}")


feature_count_title()

if sys.argv[2:] == ["network"]:
    network()
    sys.exit(0)

for path in RULES:
    if "<<<<<<< HEAD" not in read(path):
        continue
    resolve(path, RULES[path])
    subprocess.run(["git", "-C", ROOT, "add", path], check=True)
    print("   scan to pay, both sides:", path)
