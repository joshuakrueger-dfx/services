#!/usr/bin/env python3
"""Moves the tests of the integration to the integrated code, after the last merge.

The destination and send branches wrote their tests for one fixed network; in the integration the deployment's Spark
network is an argument (resolve_network.py). This gives every call that lacks it the network the test was written
for, mainnet, and adds what the integrated constructors and types ask for. It changes test files only.
"""
import glob
import sys

ROOT = sys.argv[1]

# Functions whose last parameter is the configured network, with the number of arguments a call without it has.
NETWORK_LAST = {
    "classifySparkDestination(": 1,
    "readSparkDestination(": 1,
    "decodeSparkAddress(": 1,
    "assertSparkAddress(": 1,
    "new SparkService(": 1,
}


def arguments(text, start):
    """The end of the call whose arguments start at `start`, and how many arguments it has."""
    depth, count, index, quote, seen = 0, 0, start, None, False
    while index < len(text):
        char = text[index]
        if quote:
            if char == "\\":
                index += 1
            elif char == quote:
                quote = None
        elif char in "'\"`":
            quote, seen = char, True
        elif char in "([{":
            depth += 1
            seen = True
        elif char in ")]}":
            if depth == 0:
                return index, count + (1 if seen else 0)
            depth -= 1
        elif char == "," and depth == 0:
            count += 1
            seen = False
        elif not char.isspace():
            seen = True
        index += 1
    raise ValueError("unbalanced call")


def add_network(text):
    changed = 0
    for name, without in NETWORK_LAST.items():
        position = 0
        while True:
            position = text.find(name, position)
            if position < 0:
                break
            before = text[position - 1] if position > 0 else " "
            start = position + len(name)
            position = start
            if before.isalnum() or before in "_.":
                continue
            # A declaration or an import is no call.
            if text[max(0, start - len(name) - 9) : start - len(name)].endswith("function "):
                continue
            end, count = arguments(text, start)
            if count == without:
                body = text[start:end].rstrip()
                tail = text[start + len(body) : end]
                separator = "" if body.endswith(",") else ","
                text = text[:start] + body + f"{separator} 'mainnet'" + tail + text[end:]
                changed += 1
    return text, changed


def edit(path, pairs):
    with open(f"{ROOT}/{path}", encoding="utf-8") as handle:
        text = handle.read()
    for old, new in pairs:
        if text.count(old) == 0:
            # The branch moved on since the edit was written (the sign-context chain rewrote several tests): the
            # type check and the suites of test-wallet-api.sh show whether something is still to adapt.
            print("not present, left as it is:", path, repr(old[:60]))
            continue
        text = text.replace(old, new)
    with open(f"{ROOT}/{path}", "w", encoding="utf-8") as handle:
        handle.write(text)
    print("adapted:", path)


for path in sorted(glob.glob(f"{ROOT}/test/**/*.ts", recursive=True)):
    with open(path, encoding="utf-8") as handle:
        text = handle.read()
    new, changed = add_network(text)
    if changed:
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(new)
        print(f"network argument ({changed}): {path[len(ROOT) + 1:]}")

MAINNET_ENTRY = "{ name: 'mainnet', addressHrps: ['spark'], invoicePrefix: 'lnbc' }"
EDITS = {
    # The context of the destination check names the deployment's Spark network.
    "test/destination/destination.spec.ts": [
        (
            "network: BITCOIN_NETWORKS.Bitcoin, now: NOW, ...overrides };",
            "network: BITCOIN_NETWORKS.Bitcoin, sparkNetwork: 'mainnet', now: NOW, ...overrides };",
        ),
    ],
    # DestinationService takes the network setting of the deployment.
    "test/destination/destination-http.spec.ts": [
        (
            "import { DestinationService } from '../../src/destination/destination.service';\n",
            "import { DestinationService } from '../../src/destination/destination.service';\n"
            "import { SparkNetworkSetting } from '../../src/spark/spark-network';\n",
        ),
        (
            "      DestinationService,\n      DestinationLimiter,\n",
            "      { provide: SparkNetworkSetting, useValue: new SparkNetworkSetting('mainnet') },\n"
            "      DestinationService,\n      DestinationLimiter,\n",
        ),
    ],
    # The table of input networks is SPARK_INPUT_NETWORKS; the function that named the service's network is gone
    # (the network is configuration), and the local network's addresses (`sparkl`) have an entry of their own.
    "test/spark/spark-destination.spec.ts": [
        (
            "  it('names mainnet as the network of this service', () => {\n"
            "    expect(sparkNetwork()).toBe(SPARK_NETWORKS[0]);\n"
            f"    expect(sparkNetwork()).toEqual({MAINNET_ENTRY});\n"
            "    expect(SPARK_NETWORKS.map((network) => network.name)).toEqual(['mainnet', 'testnet', 'signet', 'regtest']);\n",
            "  it('lists the networks an input can belong to, mainnet first', () => {\n"
            f"    expect(SPARK_INPUT_NETWORKS[0]).toEqual({MAINNET_ENTRY});\n"
            "    expect(SPARK_INPUT_NETWORKS.map((network) => network.name)).toEqual([\n"
            "      'mainnet',\n      'testnet',\n      'signet',\n      'regtest',\n      'local',\n    ]);\n",
        ),
        ("network: sparkNetwork(),", "network: SPARK_INPUT_NETWORKS[0],"),
        ("      ['sparkl', 'regtest'],\n", "      ['sparkl', 'local'],\n"),
        # The destination branch's reader takes an invoice only with its tagged fields; the network branch's test
        # used a bare bech32 string for the regtest invoice without an amount.
        (
            "    expect(classifySparkDestination(bech32String('lnbcrt', 200), 'regtest')).toEqual({\n"
            "      kind: 'bolt11',\n      destination: bech32String('lnbcrt', 200),\n    });\n",
            "    const withoutAmount = bolt11Invoice({ hrp: 'lnbcrt' });\n"
            "    expect(classifySparkDestination(withoutAmount, 'regtest')).toEqual({\n"
            "      kind: 'bolt11',\n      destination: withoutAmount,\n    });\n",
        ),
    ],
    "test/spark-address.spec.ts": [("      ['sparkl', 'regtest'],\n", "      ['sparkl', 'local'],\n")],
    # Scan to pay (6b66091d) and the network branch both changed the imports of this file; the integration took the
    # network branch's list, and the test of scan to pay for the payment hash of an invoice needs its constant.
    "test/spark/spark-destination.spec.ts#scan": [
        ("  BOLT11_SPEC_INVALID,\n  bech32String,\n", "  BOLT11_SPEC_INVALID,\n  SPEC_PAYMENT_HASH,\n  bech32String,\n"),
    ],
    # The network branch's test names the network type; on the stage-3 stack (ca221be5) the file took the stack's
    # imports, which lack it.
    "test/spark/spark-service.spec.ts#stage3": [
        (
            "import type { PaymentRow, SparkStore } from '../../src/spark/spark.store';\n",
            "import type { SparkNetwork } from '../../src/spark/spark-network';\n"
            "import type { PaymentRow, SparkStore } from '../../src/spark/spark.store';\n",
        ),
    ],
    # The Lightning address service of the stage-3 stack takes the network setting (resolve_scan_to_pay.py).
    "test/lightning-address/lightning-address.service.spec.ts": [
        (
            "new LightningAddressService(store as unknown as LightningAddressStore, config as unknown as ConfigService),",
            "new LightningAddressService(\n      store as unknown as LightningAddressStore,\n"
            "      config as unknown as ConfigService,\n      new SparkNetworkSetting('mainnet'),\n    ),",
        ),
        (
            "import type { LightningAddressStore } from '../../src/lightning-address/lightning-address.store';\n",
            "import type { LightningAddressStore } from '../../src/lightning-address/lightning-address.store';\n"
            "import { SparkNetworkSetting } from '../../src/spark/spark-network';\n",
        ),
    ],
    # The send of a lookup (6b66091d) builds the service with a clock: the network goes before it.
    "test/spark/spark-send-lookup.spec.ts": [
        (
            "new SparkService(store as unknown as SparkStore, () => clock.now)",
            "new SparkService(store as unknown as SparkStore, 'mainnet', () => clock.now)",
        ),
    ],
    # The network branch's test of the send request, with what the send branch's store answers and stores.
    "test/spark/spark-service.spec.ts": [
        (
            "    regtest.store.createSend.mockResolvedValue(sendRow);\n",
            "    regtest.store.createSend.mockResolvedValue({ row: sendRow, created: true });\n",
        ),
        # ... and, since scan to pay (6b66091d), the lookup of the send (none here).
        (
            "      { destination: BOLT11_REGTEST_INVOICE, amountSats: null },\n",
            "      { destination: BOLT11_REGTEST_INVOICE, amountSats: null, clientRequestId: null, fiat: null, lnurl: null },\n",
        ),
        (
            "      { destination: regtestAddress, amountSats: 5 },\n",
            "      { destination: regtestAddress, amountSats: 5, clientRequestId: null, fiat: null, lnurl: null },\n",
        ),
    ],
    # In the integration PaymentConfirmation (renumbered 1799190000000) follows SparkSendSignContext, so the test that
    # takes SparkSendSignContext away reverts every later migration with it; `runMigrations` brings them back.
    "test/spark/spark.db-spec.ts": [
        (
            "      // SparkSendSignContext is the last migration.\n      await owner.undoLastMigration();\n",
            "      // SparkSendSignContext is not the last migration: revert every later one with it.\n"
            "      while (\n"
            "        (await owner.query(`SELECT 1 FROM \"migrations\" WHERE \"name\" LIKE 'SparkSendSignContext%'`)).length > 0\n"
            "      ) {\n"
            "        await owner.undoLastMigration();\n"
            "      }\n",
        ),
    ],
    "test/spark/spark-http.spec.ts": [
        # The controller of the integration takes the budget of the destination check (feat/spark-send-cleanup).
        (
            "        SessionGuard,\n        SparkFamilyGuard,\n      ],\n    }).compile();\n"
            "    app = moduleRef.createNestApplication({ bodyParser: false, logger: false });\n",
            "        SessionGuard,\n        SparkFamilyGuard,\n        DestinationLimiter,\n      ],\n    }).compile();\n"
            "    app = moduleRef.createNestApplication({ bodyParser: false, logger: false });\n",
        ),
    ],
    # Not a test file, but compared with the code by test/readme-config-example.spec.ts: the documents keep the
    # integration's side at every merge, so the config example lacks the switch of the confirmation branch.
    "README.md": [
        ('    "passwordWallet": false,\n    "portfolioHistory": true,\n', '    "passwordWallet": false,\n    "paymentConfirmation": false,\n    "portfolioHistory": true,\n'),
    ],
    # The confirmation branch builds the controller by hand; in the integration its second parameter is the budget of
    # the destination check (feat/spark-send-cleanup), which signing a send does not touch.
    "test/spark/spark-payment-confirmation.spec.ts": [
        (
            "      service as unknown as SparkService,\n      confirmations as unknown as PaymentConfirmationService,\n",
            "      service as unknown as SparkService,\n      { take: jest.fn() } as unknown as DestinationLimiter,\n"
            "      confirmations as unknown as PaymentConfirmationService,\n",
        ),
        (
            "new SparkController(service as unknown as SparkService);",
            "new SparkController(\n      service as unknown as SparkService,\n"
            "      { take: jest.fn() } as unknown as DestinationLimiter,\n    );",
        ),
        (
            "import { SparkController } from '../../src/spark/spark.controller';\n",
            "import { DestinationLimiter } from '../../src/destination/destination-limiter';\n"
            "import { SparkController } from '../../src/spark/spark.controller';\n",
        ),
    ],
    "test/spark/spark-receive.spec.ts": [
        (
            "import { SPARK_NETWORKS, sparkNetwork } from '../../src/spark/spark-network';",
            "import { SPARK_INPUT_NETWORKS } from '../../src/spark/spark-network';",
        ),
        (
            "    expect(sparkNetwork()).toBe(SPARK_NETWORKS[0]);\n"
            f"    expect(sparkNetwork()).toEqual({MAINNET_ENTRY});\n",
            f"    expect(SPARK_INPUT_NETWORKS[0]).toEqual({MAINNET_ENTRY});\n",
        ),
    ],
    # The SDK module of the network branch parses the configuration of a local network.
    "test/sync/spark/spark-sdk-build.spec.ts": [
        (
            "    postgresStorage: jest.fn((config: unknown) => ({ storage: config })),\n    SdkBuilder: { newWithSigner },\n",
            "    postgresStorage: jest.fn((config: unknown) => ({ storage: config })),\n"
            "    parseSparkConfig: jest.fn((json: string) => JSON.parse(json) as unknown),\n"
            "    SdkBuilder: { newWithSigner },\n",
        ),
        # The SDK configuration builder of the sign-context chain takes the local network's operators and SSP since
        # the merge of the network branch (resolve_network.py); the network branch's own test of that is not merged.
        (
            "    expect(config().lnurlDomain).toBeUndefined();\n  });\n});\n",
            "    expect(config().lnurlDomain).toBeUndefined();\n  });\n\n"
            "  it('hands the builder the operators and SSP of a local network as the SDK parses them', async () => {\n"
            "    const { module, config } = recordingModule(preset);\n"
            "    const localSparkConfig = '{\"threshold\":2}';\n"
            "    await buildSparkSdk(module, {\n"
            "      ...build({ kind: 'directory', path: '/var/lib/spark' }),\n"
            "      network: 'regtest',\n"
            "      localSparkConfig,\n"
            "    });\n"
            "    expect(module.parseSparkConfig).toHaveBeenCalledWith(localSparkConfig);\n"
            "    expect(config()).toMatchObject({\n"
            "      network: 'regtest',\n"
            "      sparkConfig: { threshold: 2 },\n"
            "      useDefaultExternalInputParsers: false,\n"
            "    });\n"
            "  });\n});\n",
        ),
    ],
    # The configuration of the sync service names the Spark network and the local network's operators since the
    # network branch; the sign-context chain's test of the wallets was written before.
    "test/sync/spark/spark-wallets.spec.ts": [
        (
            "const CONFIG: Extract<SparkSyncConfig, { enabled: true }> = {\n  enabled: true,\n  apiKey: 'breez-key',\n",
            "const CONFIG: Extract<SparkSyncConfig, { enabled: true }> = {\n  enabled: true,\n  network: 'mainnet',\n"
            "  apiKey: 'breez-key',\n  localSparkConfig: undefined,\n",
        ),
    ],
    "test/sync/spark/spark-sdk-lnurl.db-spec.ts": [
        (
            "      postgresStorage: (config) => real.postgresStorage(config),\n",
            "      postgresStorage: (config) => real.postgresStorage(config),\n"
            "      parseSparkConfig: (json) => real.parseSparkConfig(json),\n",
        ),
    ],
}
for path, pairs in EDITS.items():
    # A second entry for the same file carries a `#` suffix.
    edit(path.split("#")[0], pairs)
