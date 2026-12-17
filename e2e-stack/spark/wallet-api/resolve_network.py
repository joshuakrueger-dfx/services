#!/usr/bin/env python3
"""Resolves the code conflicts of merging the Spark-network branches (5e1e738e) into the destination/send state.

Rule: the network branch's module `src/spark/spark-network.ts` is the one source of the deployment's network; the
destination branch's table of every network an input can belong to is kept next to it as SPARK_INPUT_NETWORKS, so the
destination check can still answer "other network". Readers and classifiers take the configured network as an argument.
The test files in conflict are resolved before this script runs (resolve_network_tests.py); a test file that is still
in conflict here takes the integration's side.
"""
import re
import subprocess
import sys

ROOT = sys.argv[1]


def read(path):
    with open(f"{ROOT}/{path}", encoding="utf-8") as handle:
        return handle.read()


def write(path, text):
    assert "<<<<<<<" not in text and ">>>>>>>" not in text, path
    with open(f"{ROOT}/{path}", "w", encoding="utf-8") as handle:
        handle.write(text)


HUNK = re.compile(r"<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> [0-9a-f]+\n", re.S)


def hunks(path):
    return HUNK.findall(read(path))


def resolve(path, choose):
    """choose(index, ours, theirs) -> replacement text"""
    index = [0]

    def repl(match):
        text = choose(index[0], match.group(1), match.group(2))
        index[0] += 1
        return text

    write(path, HUNK.sub(repl, read(path)))


# --- src/spark/spark-network.ts: theirs, plus the table of input networks -------------------------------------------
INPUT_NETWORKS = '''
/**
 * Every Spark network an input (an address, an invoice) can belong to, and what tells them apart. The deployment's own
 * network is `SparkNetwork` above; this table only lets a reader say "another network" instead of "not recognised".
 */
export type SparkInputNetwork = {
  name: 'mainnet' | 'testnet' | 'signet' | 'regtest' | 'local';
  /** The bech32m prefixes of its Spark addresses. */
  addressHrps: readonly string[];
  /** The prefix of its BOLT11 invoices: `ln` and the BIP-173 prefix of its Bitcoin network. */
  invoicePrefix: string;
};

export const SPARK_INPUT_NETWORKS: readonly SparkInputNetwork[] = Object.freeze([
  { name: 'mainnet', addressHrps: ['spark'], invoicePrefix: 'lnbc' },
  { name: 'testnet', addressHrps: ['sparkt'], invoicePrefix: 'lntb' },
  { name: 'signet', addressHrps: ['sparks'], invoicePrefix: 'lntbs' },
  { name: 'regtest', addressHrps: ['sparkrt'], invoicePrefix: 'lnbcrt' },
  { name: 'local', addressHrps: ['sparkl'], invoicePrefix: 'lnbcrt' },
]);
'''
resolve("src/spark/spark-network.ts", lambda i, ours, theirs: theirs)
write("src/spark/spark-network.ts", read("src/spark/spark-network.ts").rstrip("\n") + "\n" + INPUT_NETWORKS)

# --- src/addresses/spark-address.ts --------------------------------------------------------------------------------
ours_hunks = hunks("src/addresses/spark-address.ts")


def address(i, ours, theirs):
    if i == 0:
        return theirs.replace(
            "import { SPARK_NETWORK_PARAMETERS, SparkNetwork } from '../spark/spark-network';",
            "import {\n  SPARK_INPUT_NETWORKS,\n  SPARK_NETWORK_PARAMETERS,\n  SparkInputNetwork,\n  SparkNetwork,\n} from '../spark/spark-network';",
        )
    if i == 1:
        return ours
    return '''/** Decodes a Spark address of the given network, or returns undefined for anything else. Never throws. */
export function decodeSparkAddress(raw: unknown, network: SparkNetwork): SparkAddress | undefined {
  return decodeWithHrp(SPARK_NETWORK_PARAMETERS[network].addressHrp, raw);
}

/**
 * The network whose Spark address `raw` is, by the same rules as `decodeSparkAddress`; undefined when it is a Spark
 * address of no network. Never throws.
 */
export function sparkAddressNetwork(raw: unknown): SparkInputNetwork | undefined {
  return SPARK_INPUT_NETWORKS.find((network) => network.addressHrps.some((hrp) => decodeWithHrp(hrp, raw)));
}

/** Returns the address when it is a valid Spark address of the network; throws 400 `AddressInvalid` otherwise. */
export function assertSparkAddress(raw: unknown, network: SparkNetwork): string {
  const decoded = decodeSparkAddress(raw, network);
'''


assert len(ours_hunks) == 3, len(ours_hunks)
resolve("src/addresses/spark-address.ts", address)

# --- src/spark/spark-destination.ts: the destination branch's reader, with the configured network -------------------
write(
    "src/spark/spark-destination.ts",
    '''import { sparkAddressNetwork } from '../addresses/spark-address';
import { Bolt11Invoice, decodeBolt11 } from './bolt11';
import { SPARK_INPUT_NETWORKS, SparkInputNetwork, SparkNetwork } from './spark-network';

/**
 * What a Spark send may go to: a Spark address or a BOLT11 invoice of the deployment's Spark network (`SPARK_NETWORK`,
 * `spark-network.ts`); one of another network is refused like anything else. Both carry everything the SDK needs
 * to pay them, so preparing the send reaches only the Spark operators and the SSP. A Lightning address, an LNURL or a
 * BIP-21 URI would make the SDK fetch data from a third-party server first, which the architecture rule leaves to the
 * sync service's own lookups (docs/architecture-rule.md); they are refused before a request is stored.
 */
export type SparkDestination = { kind: 'sparkAddress' | 'bolt11'; destination: string };

/** A Spark address or a BOLT11 invoice of any Spark network, as `readSparkInput` reads it. */
export type SparkInput =
  | { kind: 'sparkAddress'; network: SparkInputNetwork; destination: string }
  | { kind: 'bolt11'; network: SparkInputNetwork; destination: string; invoice: Bolt11Invoice };

/**
 * Reads what the user pasted or scanned (surrounding white space and a `lightning:` prefix are dropped; an invoice may
 * be all upper case, as in QR codes) as a Spark address or a BOLT11 invoice of any network. Undefined for everything
 * else. `POST /v1/wallet/spark/send` and `POST /v1/wallet/destination` both decide with it.
 */
export function readSparkInput(raw: string): SparkInput | undefined {
  const text = raw.trim().replace(/^lightning:/i, '');
  const addressNetwork = sparkAddressNetwork(text);
  if (addressNetwork) {
    return { kind: 'sparkAddress', network: addressNetwork, destination: text };
  }
  const lower = text.toLowerCase();
  // bech32 is either all lower or all upper case; mixed case is refused.
  const invoice = text === lower || text === text.toUpperCase() ? decodeBolt11(lower) : undefined;
  if (invoice) {
    const network = SPARK_INPUT_NETWORKS.find((entry) => entry.invoicePrefix === invoice.prefix) as SparkInputNetwork;
    return { kind: 'bolt11', network, destination: lower, invoice };
  }
  return undefined;
}

/** True when an input belongs to the deployment's Spark network. */
export function isOfSparkNetwork(input: SparkInput, network: SparkNetwork): boolean {
  return input.network.name === network;
}

/** What a send may go to, as `readSparkInput` reads it; undefined for everything else, also for another network. */
export function readSparkDestination(raw: string, network: SparkNetwork): SparkInput | undefined {
  const input = readSparkInput(raw);
  return input && isOfSparkNetwork(input, network) ? input : undefined;
}

/** Classifies what the user pasted or scanned (see `readSparkInput`); undefined for everything a send may not go to. */
export function classifySparkDestination(raw: string, network: SparkNetwork): SparkDestination | undefined {
  const input = readSparkDestination(raw, network);
  return input ? { kind: input.kind, destination: input.destination } : undefined;
}

/** The kind of a stored send destination: the endpoints store an invoice in lower case, and every invoice starts `ln`. */
export function sparkDestinationKind(destination: string): SparkDestination['kind'] {
  return destination.startsWith('ln') ? 'bolt11' : 'sparkAddress';
}
''',
)

# --- src/spark/bolt11.ts ------------------------------------------------------------------------------------------
text = read("src/spark/bolt11.ts")
text = text.replace("import { SPARK_NETWORKS } from './spark-network';", "import { SPARK_INPUT_NETWORKS } from './spark-network';")
text = text.replace(
    "const PREFIXES = SPARK_NETWORKS.map((network) => network.invoicePrefix)",
    "const PREFIXES = [...new Set(SPARK_INPUT_NETWORKS.map((network) => network.invoicePrefix))]",
)
assert "SPARK_NETWORKS." not in text
write("src/spark/bolt11.ts", text)

# --- src/spark/spark.service.ts -----------------------------------------------------------------------------------
resolve(
    "src/spark/spark.service.ts",
    lambda i, ours, theirs: ours.replace(
        "readSparkDestination(request.destination)", "readSparkDestination(request.destination, this.network)"
    ),
)

# --- src/sync/spark/spark-wallets.ts: both import lists, without the removed constant ------------------------------
resolve(
    "src/sync/spark/spark-wallets.ts",
    lambda i, ours, theirs: ours.replace("  SPARK_NETWORK,\n", ""),
)
assert "SPARK_NETWORK," not in read("src/sync/spark/spark-wallets.ts").split("from './sdk-port'")[0]
# The claim leaf source of the sign-context chain builds its SDK configuration with the constant the network branch
# removes; it takes the configured network and the local network's operators, as the wallet's own SDK does.
text = read("src/sync/spark/spark-wallets.ts")
old_claim = "sparkSdkConfig(module, { network: SPARK_NETWORK, apiKey: this.deps.config.apiKey })"
if old_claim in text:
    text = text.replace(
        old_claim,
        "sparkSdkConfig(module, {\n"
        "          network: this.deps.config.network,\n"
        "          apiKey: this.deps.config.apiKey,\n"
        "          localSparkConfig: this.deps.config.localSparkConfig,\n"
        "        })",
    )
    write("src/sync/spark/spark-wallets.ts", text)

# --- src/sync/spark/spark-sdk-build.ts: the claim branch's config builder, with the local network's operators --------
# The sign-context chain (c511d0d2) moved the SDK configuration into `sparkSdkConfig`; the network branch sets the
# local network's operators and SSP inline. The builder stays, and it takes the local configuration as well.
resolve("src/sync/spark/spark-sdk-build.ts", lambda i, ours, theirs: ours)
text = read("src/sync/spark/spark-sdk-build.ts")
old_pick = "build: Pick<SparkSdkBuild, 'network' | 'apiKey'>): SdkConfig {"
assert old_pick in text
text = text.replace(old_pick, "build: Pick<SparkSdkBuild, 'network' | 'apiKey' | 'localSparkConfig'>): SdkConfig {")
old_parsers = "  config.useDefaultExternalInputParsers = false;\n"
assert text.count(old_parsers) == 1
text = text.replace(
    old_parsers,
    "  if (build.localSparkConfig !== undefined) {\n"
    "    // A local network (loc only, `readSparkSyncConfig`): its own operators and SSP instead of those of the SDK's\n"
    "    // preset. Everything else stays as on the hosted networks.\n"
    "    config.sparkConfig = module.parseSparkConfig(build.localSparkConfig);\n"
    "  }\n" + old_parsers,
)
write("src/sync/spark/spark-sdk-build.ts", text)

# --- src/destination: the configured network in the context ---------------------------------------------------------
text = read("src/destination/destination.ts")
text = text.replace(
    "import { SparkInput, readSparkInput } from '../spark/spark-destination';\nimport { sparkNetwork } from '../spark/spark-network';",
    "import { SparkInput, isOfSparkNetwork, readSparkInput } from '../spark/spark-destination';\nimport type { SparkNetwork } from '../spark/spark-network';",
)
text = text.replace(
    "  /** The Bitcoin network the wallet pays on. */\n  network: BitcoinNetwork;",
    "  /** The Bitcoin network the wallet pays on. */\n  network: BitcoinNetwork;\n  /** The Spark network of the deployment (`SPARK_NETWORK`). */\n  sparkNetwork: SparkNetwork;",
)
text = text.replace(
    "function isPayableInvoice(input: SparkInput, now: number): boolean {\n  return input.kind === 'bolt11' && input.network === sparkNetwork() && bolt11ExpiresAt(input.invoice).getTime() > now;",
    "function isPayableInvoice(input: SparkInput, context: DestinationContext): boolean {\n  return (\n    input.kind === 'bolt11' &&\n    isOfSparkNetwork(input, context.sparkNetwork) &&\n    bolt11ExpiresAt(input.invoice).getTime() > context.now\n  );",
)
text = text.replace("if (input.network !== sparkNetwork()) {", "if (!isOfSparkNetwork(input, context.sparkNetwork)) {")
text = text.replace("isPayableInvoice(lightning, context.now)", "isPayableInvoice(lightning, context)")
assert "sparkNetwork()" not in text
write("src/destination/destination.ts", text)

text = read("src/destination/destination.service.ts")
text = text.replace(
    "import { WalletFamilies } from '../config/wallet-families';",
    "import { WalletFamilies } from '../config/wallet-families';\nimport { SparkNetworkSetting } from '../spark/spark-network';",
)
text = text.replace(
    "    private readonly config: ConfigService,\n  ) {}",
    "    private readonly config: ConfigService,\n    private readonly spark: SparkNetworkSetting,\n  ) {}",
)
text = text.replace("      network,\n      now,", "      network,\n      sparkNetwork: this.spark.network,\n      now,")
assert "this.spark.network" in text
write("src/destination/destination.service.ts", text)

# --- test files in conflict: the integration's side ----------------------------------------------------------------
left = subprocess.run(["git", "-C", ROOT, "diff", "--name-only", "--diff-filter=U"], capture_output=True, text=True).stdout.split()
for path in left:
    if path.startswith("test/"):
        subprocess.run(["git", "-C", ROOT, "checkout", "--ours", "--", path], check=True)
        print("test ours:", path)
subprocess.run(["git", "-C", ROOT, "add", "-A"], check=True)
print("resolved")
