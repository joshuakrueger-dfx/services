# Full-Stack test for Lightning in the passkey wallet (local Spark network)

This is a Full-Stack test, not an E2E test: the real end-to-end run is on mainnet and is released separately.
It runs through the harness of this directory's parent (`compose.yml`, `scripts/up.sh`, front-api, the DFX API) with a
local Spark network added to it. At test time nothing leaves the harness's `sandbox` network, which has no route to
the internet: no hosted faucet, no Breez or Lightspark service, no hosted regtest.

## The chain under test

App screens and the device signer of `@dfx.swiss/wallet` in Chromium (passkey with PRF from Chromium's virtual
authenticator, identity proof, sign policy, send check) -> front-api -> wallet-api (database only) -> its sync service
with the proxy signers (every signer call is a `spark_sign_request` row the browser answers) -> Breez SDK 0.28.3 ->
three local Spark operators and a Spark service provider (SSP) -> Lightning -> Alice, a second Lightning node with a
channel to the SSP's node. Prices come from the harness's price mock.

Scan to pay (stage 2) adds: a payment link of the local DFX API -> its QR code as an image -> the app's camera scan
path -> wallet-api's destination check and lookup -> the sync service at the DFX API (pay request, quote, callback
with the invoice) -> the device's check of the offer -> the merchant confirmation -> Spark pays -> the DFX API sees
the invoice paid and completes the payment. The DFX API's invoices are Alice's (see "What is real, what is not").

Stage 3 adds the wallet of one passkey from receive to restore: invoices in sats and in fiat, the balance on the desk
and in the portfolio, the one history list (wallet-api's merged history with the Spark payments), every kind of code
scanned from an image (BOLT11, Lightning address, payment link, BIP-21 with an invoice or an LNURL, Spark address, a
plain Bitcoin address on-chain), the own Lightning address on the local domain `wallet.e2e.test`, sign-out and
restore, and "Passkey before every payment" with a wrong passkey.

The swap cases (`specs/spark-swap-kept.spec.ts`) add the leaf swap the user confirmed, through the real device: kept
when a refresh reorders the leaves between offer and confirmation, offered anew with a second confirmation when its
leaves are taken. This branch sits on the app commit `87f39e57` of `test/passkey-wallet-lightning-app-fixes`
(`fix/passkey-wallet-passkey-not-verified-text` `3799953b` with the change of
`fix/passkey-wallet-lookup-receiver-codes` `7cc88fa0`, a fresh commit), and wallet-api takes
`fix/spark-swap-kept-plan` `0ec75934` and `fix/lightning-address-lookup-reasons` `9c756c49` (`scripts/pins.sh`).

## Running it

```bash
# once, and again after a pin changed (pins.sh)
bash e2e-stack/spark/scripts/sources.sh               # the public sources at their pinned commits
bash e2e-stack/spark/scripts/integrate-wallet-api.sh  # wallet-api: the local integration branch (see below)

# the run: stack up, the project `spark`, stack down
E2E_SPARK=1 \
E2E_API_REPO=<checkout of DFXswiss/backend> \
E2E_WALLET_API_REPO=~/.cache/dfx-e2e-spark/wallet-api \
E2E_FRONT_API_REPO=~/.cache/dfx-e2e-spark/front-api \
E2E_PACKAGES_REPO=~/.cache/dfx-e2e-spark/packages \
npm run e2e:stack -- --project=spark
```

`E2E_SPARK=1` is the only switch. With it `scripts/lib.sh` joins `compose.spark.yml`, and `scripts/up.sh` runs the
steps of `scripts/spark.sh`: it builds the images of the Spark network (`spark/scripts/build-images.sh`, layer cache
after the first build), builds wallet-api from a copy of the checkout with `patches/wallet-api-loc-spark-on.patch`,
reads the network's keys out of the tools image into `.env.generated`, starts the network next to the rest of the
stack and waits until it can serve a wallet. Without `E2E_SPARK=1` none of this runs: the default harness starts no
Spark service and has no project `spark` (`playwright.config.ts`). The package tarballs of the app images are not
part of the Spark run: `scripts/up.sh` builds them in every run from `E2E_PACKAGES_REPO`
(`../package-overrides/README.md`); `sources.sh` leaves that checkout at the pinned commit of the package chain.

`npm run e2e:stack:up` with the same variables leaves the stack up; `npm run e2e:stack:down` (with `E2E_SPARK=1`)
removes it. The work directory is `E2E_SPARK_WORK` (default `~/.cache/dfx-e2e-spark`).

On a machine with 16 GiB set `COMPOSE_BAKE=false`: the harness builds the STG and the DEV app image in one
`compose build`, and with Bake the two React builds run at the same time and were ended by the kernel for lack of
memory here (measured below). That is independent of the Spark network.

## What the Spark run adds to the harness

| Service (`compose.spark.yml`)                                  | What it is                                                                                   |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `spark-so-0`, `spark-so-1`, `spark-so-2`                       | three Spark operators with their FROST signers (threshold 2)                                 |
| `spark-postgres`, `spark-migrations-0..2`                      | the operators' and the SSP's databases and the operators' schema                             |
| `spark-sspd`                                                   | the Spark service provider                                                                   |
| `spark-ldk-ssp`, `spark-ldk-alice`                             | the SSP's Lightning node and Alice's                                                         |
| `spark-init`, `spark-miner`, `spark-lightning`, `spark-funder` | certificates and configuration, a block every 5 s, Alice's channel, the SSP's funds and pool |
| `spark-proxy`                                                  | plain HTTP in front of the operators (TLS only) and the SSP, for the SDK of `wallet-sync`    |
| `spark-alice`                                                  | Alice's control service for the tests (`images/alice`, `specs/fixtures/spark.ts`)            |
| `wallet-spark-db`                                              | the Breez SDK's state of `wallet-sync` (`SPARK_STORAGE`), a database of its own              |
| `wallet-lnurl`                                                 | the origin `https://wallet.e2e.test` of the own Lightning addresses (stage 3), see below     |

Changed for the run: `bitcoind` gets `-txindex`, ZMQ and a second RPC login (the operators' configuration names
it); `wallet-api` gets `SPARK_NETWORK=regtest` and `SPARK_LOCAL_SSP_IDENTITY_PUBLIC_KEY`; `wallet-sync` gets
`SPARK_NETWORK=regtest`, `SPARK_CONFIG_FILE` on the volume `e2e-spark-out`, `SPARK_STORAGE` and shorter Spark
intervals, and keeps the price mock of `compose.yml`. Since stage 3 both also get `WALLET_LIGHTNING_ADDRESS_DOMAIN=wallet.e2e.test`
and the pair `https://wallet.e2e.test=http://wallet-lnurl:8080` in `LNURL_LOCAL_ORIGINS`: a payer's sync service
reaches an own Lightning address through `wallet-lnurl` (nginx), which maps `/.well-known/lnurlp/<name>` to
wallet-api's public route `/v1/wallet/lnurlp/<name>` and passes its callback on; every other path is 404. The loc
patch also switches `dfxHistory` on (the merged history).

**Stations.** Four services run their own command below a supervisor (`images/station`), built as an image of its own
on top of the station's image: `wallet-sync`, `spark-sspd`, `spark-ldk-ssp` and `spark-ldk-alice`. See "Controls for
the error paths".

**One regtest chain.** The harness's own `bitcoind` is the chain of the Spark network; no second node runs. The
operators, the SSP, both Lightning nodes and the set-up scripts work on it with the three additions above, and the
sync service's Bitcoin index (`btc_chain_tip` of `BitcoinRegtest`, read through the harness's electrs) is the chain
the SDK's Spark wallets are on. `scripts/spark.sh` gives the set-up scripts' wallet `default` the first 100 blocks
before the funding wallet of the tests gets its 101, so their coins are mature when the network starts.

**Keys.** The network uses the fixed regtest keys of breez/spark-sdk's local environment (`regtest/local/.env` at the
pinned commit, "never reuse them on a network where coins have value"). They are not in this repository:
`images/tools` copies that file into the tools image and `scripts/spark.sh` reads it into `.env.generated`. The
operators' identity keys in `compose.spark.yml` are the constants of that environment's compose file
(`0101…`, `0202…`, `0303…`).

## The projects

| Project (`playwright.config.ts`) | Spec                                                                                         | What it is                                                                                    |
| -------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `spark`                          | `specs/passkey-wallet-spark.spec.ts`                                                         | one wallet through the screens: session, receive, four sends, declined                        |
| `spark-controls`                 | `specs/spark-controls.spec.ts`                                                               | every control of the error paths, tested on its own                                           |
| `spark-latency`                  | `specs/spark-latency.spec.ts`                                                                | the transfer measurement with device latency ("Device latency")                               |
| `spark-paths`                    | `specs/spark-paths.spec.ts`                                                                  | the paths that need no new app screen ("Paths on the existing screens")                       |
| `spark-leaves`                   | `specs/spark-leaves.spec.ts`                                                                 | the leaves of a wallet against the leaf cap ("Leaves")                                        |
| `spark-cases`                    | `specs/spark-cases.spec.ts`, `specs/spark-scan-to-pay.spec.ts`, `specs/spark-stage3.spec.ts` | the cases of the set, of scan to pay and of stage 3, each asserting its outcome ("The cases") |

All six exist only with `E2E_SPARK=1`, and the `chromium` project ignores their specs. Against a stack that
`npm run e2e:stack:up` left up, one project runs with
`docker compose -p dfx-e2e-stack --env-file e2e-stack/.env.generated -f e2e-stack/compose.yml -f e2e-stack/compose.tests.yml -f e2e-stack/compose.package-overrides.yml -f e2e-stack/compose.spark.yml run --rm tests --project=<name>`.
`spark-latency`, `spark-paths` and `spark-leaves` are measurements: they print what happened (`LATENCY`, `PATH`,
`LEAVES` lines) and assert only what must hold whatever the stack answers (nothing arrives twice, one row per request
id, the stations run again). They wait out time limits on purpose and take long; run each alone.

## Controls for the error paths

Everything a test of an error path needs to bring the stack into that state, as fixtures in `specs/fixtures`, each
with a test of its own in `specs/spark-controls.spec.ts` (10 tests, 3.9 minutes).

**Stopping and starting a station** (`fixtures/stations.ts`: `stopStation`, `startStation`, `whileStationStopped`,
`stationState`, `stationListens`). The tests container has no Docker and gets none: like the wallet-link outage
switch, a station is controlled over a control port inside the `sandbox` network. The difference is that the
station's process is stopped for real. The station's container runs a supervisor (`images/station/station.mjs`,
control port 3998) whose child is the station's own command; `PUT /station {"running": false}` ends the child
(SIGTERM, or SIGKILL at once with `kill`), `{"running": true}` starts it again in the same container, on the same
volumes and addresses. Peers of a stopped station get a refused connection, as for a process that died. No Docker
socket and no bind mount is involved; the supervisor image is the station's image plus two files (and Node's binary
where the base has none). When the child ends by itself the supervisor ends with its exit code, so restart policy
and health behave as before.

| Station           | What it is                   | Stop (SIGTERM) | Start until it listens | Note                                                            |
| ----------------- | ---------------------------- | -------------- | ---------------------- | --------------------------------------------------------------- |
| `wallet-sync`     | wallet-api's sync service    | 5.1 s          | 0.5 s                  | started again it answers `/health` `ok` or `degraded`           |
| `spark-sspd`      | the Spark service provider   | 0.03 s         | 0.5 s                  | also tested with SIGKILL                                        |
| `spark-ldk-ssp`   | the SSP's Lightning node     | 0.01 s         | 0.5 s                  | Alice's channel carries payments again after 52.6 s             |
| `spark-ldk-alice` | Alice's Lightning node       | 0.01 s         | 0.5 s                  | the channel was usable again at the first read (0.05 s)         |
| `spark-so-2`      | the third of three operators | at once        | 1.5 s                  | a process group: the FROST signer and the operator end together |

The operator's entrypoint starts its FROST signer and the operator in the background and waits for both, so its
supervisor runs it in a process group of its own (`STATION_PROCESS_GROUP=1`) and a stop ends the whole group. With
one of three operators stopped the threshold (2) still holds.

After one of the two Lightning nodes was stopped, `waitForLightningChannel()` (`fixtures/spark.ts`) waits until
Alice's node lists the channel as usable again.

**The renew path** (`withSparkPackageLifetime(seconds, run)`): the supervisor of `wallet-sync` may start the sync
service with another `SPARK_PACKAGE_LIFETIME_SECONDS` (the only variable it accepts, `STATION_ENV_ALLOW`; wallet-api's
minimum is 30). The helper restarts the sync service with the short lifetime, runs the case and restarts it with the
stack's own value: two restarts, 18.7 s in its test.

**An invoice of Alice with a short expiry**: `aliceInvoice(sats, description, expirySeconds)`; her node decodes it
with that expiry (`aliceDecode`).

**What arrived at Alice**: `aliceReceivedSats(invoice)` and `alicePaidSats(invoice)` read the payment of one invoice
from her node, `aliceNetSats()` the sum of all her succeeded payments. Her channel balance (`aliceBalance`) is no
proof of a payment: she funds the channel, so it also moves when the channel's fee rate changes. One run of the
project `spark` failed on a balance that was 3,437 sats off; the specs assert her payments since.

**The price source** (`fixtures/wallet-api.ts`: `setPriceMockPrices`, `freezePriceMockTime`, `priceMockState`,
`storedQuote`, next to the existing `whilePriceSource`). Measured in the control's test:

- A changed price (`PUT /prices`) was in wallet-api's `price_quote` after 5.1 s; the sync service reads the source
  about every 30 s.
- A frozen source time (`PUT /clock`, the source keeps answering its last update) does **not** make the quote stale
  by wallet-api's rule. wallet-api takes a price only with a newer source time, so a price set while the time is
  frozen was not stored (80,000 stayed, 90,000 was offered twice), and it measures freshness from its own last
  successful read (`synced_at`), which a frozen source keeps refreshing: the age stayed below 30 s.
- A quote older than 60 seconds needs a source wallet-api cannot read: with the source answering HTTP 500
  (`whilePriceSource('error', …)`) the stored quote was older than 60 s after 35 s.

So "the price changes between two requests" is `setPriceMockPrices`, and "the quote is older than 60 s" is a failing
source held for a minute, not a frozen timestamp. That a source can repeat an old `last_updated_at` for any length
of time without wallet-api calling the price stale is a property of wallet-api's rule, recorded here as measured.

**A second passkey wallet** (`newSparkWallet(browser, name)`): a wallet in a browser context of its own, with its
own virtual authenticator and its own account, its Spark session open; `receiveFromAlice(page, sats)` funds it over
Lightning through the Receive screen. Two of them are two devices. Funding the second wallet with 20,000 sats showed
"Payment received" 9.9 s after Alice paid; Alice's node holds exactly that payment.

**Device latency** (`delayDeviceAnswers(page, ms)`): see "Device latency".

**Leaves** (`sparkLeaves`, `sparkSignRequestSizes`): the leaves the first operator keeps for a wallet's identity,
and the size and leaf count of every sign request; see "Leaves".

## What is integrated

The heads of the newest runs (after the owner decisions of 2026-12-17) are named in `scripts/pins.sh` and in the
first section of "Measured"; the list below is the chain as it was first integrated.

- wallet-api, base DFXswiss develop `f1fe45e9`, nine heads in this order (`scripts/pins.sh`): `7b5c6cf6`
  (`feat/spark-sync-fiat-rates`), the scan-to-pay stack at its fix `fix/spark-scan-to-pay-host-refusal` `9e79a82f`
  (defects below), on `feat/spark-scan-to-pay-send` `6b66091d` (on
  `feat/spark-scan-to-pay-lookup-table` `c3dd2abe`, on `feat/spark-scan-to-pay-lnurl` `85694776`, on the stack's
  documents `eb18ed05`, on `fix/spark-sync-package-refunds-no-renewal` `12395dd2`, on `feat/spark-sync-sign-context`
  `c511d0d2`, which carries `fix/spark-send-leaf-swap-2` `56ef3b50`, the proxy signer rules of
  `fix/spark-sync-claim-message-rule` `0ce6a245` with the commit of `fix/spark-sync-no-lnurl-server`, and the leaf cap
  of `fix/spark-sync-leaf-cap` `fe3566b3`), `90b31acf` (`feat/spark-send-cleanup`), `f51b5504`
  (`test/spark-send-retry-states`), `2c3cc4ba` (`feat/spark-local-network-2`), `57b96881`
  (`feat/spark-local-operators`, on `2c3cc4ba`), `91d45045` (`feat/payment-passkey-confirmation-2`), `0502198a`
  (`feat/spark-receive-paid-balance-fiat`), `c455b8cb` (`feat/spark-payments-contract`). `feat/spark-sync-sign-context`
  does not carry the operators of a local network; `feat/spark-local-operators` is merged here, in the harness only,
  and not into the sign-context branch. The integration's head in the runs below was `8cec1a6d` (a local commit, never
  pushed; the script makes it again from the pins).
- packages: `c89f0bfa` (`feat/wallet-spark-scan-to-pay-check`: the device's check of an LNURL offer, its invoice and
  the description hash of its metadata; the direct check of the DFX callback, open decision D1, is present and off), on
  `47dc3c43`, on `1e69e381` (`fix/wallet-spark-held-leaf-return`: a leaf leaves the held set once its transfer is
  signed, so a leaf that comes back is claimed in the same session), on `fix/wallet-spark-renewal-zero` `44a8dac4`
  (the renewal the SDK makes inside `buildUnsignedTransferPackage`, before the confirmation, is signed under the
  renewal rule), on `fix/wallet-spark-receive-answer-bound` `8e1d0c0a`: the end of the package chain, as tarballs of
  `@dfx.swiss/core`, `react` and `wallet`. The app of this branch builds with it.
- app: the branch this file is on, on `feat/passkey-wallet-spark-merchant-confirm` `1a0beda8` (the merchant
  confirmation of scan to pay), on `feat/passkey-wallet-spark-scan-to-pay` `35c55e47` (one scan entry for a payment
  link, an LNURL-pay or a Lightning address, and the amount screen of a pay request without a fixed amount), on
  `fix/passkey-wallet-spark-error-texts` `c44c24d4` (the sentences of an expired invoice and of a device answer too
  large to store, and the gate fix of `jest-fs-tests.txt`), on `feat/passkey-wallet-spark-swap-confirm` `c1d4fcc4` (on
  `feat/passkey-wallet-lightning-history-2` `f99956f1`): the Lightning confirmation shows the leaf swap and its limit,
  the Spark session takes the SSP and the operators a local wallet-api names (`sparkLocalSsp`,
  `sparkLocalOperators`). wallet-api gets the operators as `SPARK_LOCAL_OPERATORS`, which `scripts/spark.sh` reads
  from the configuration `spark-init` writes; without it the device refused every receive of the local network
  (`prepareLightningReceive`, `policy`).

Two harness-side patches, applied to a copy at image build and in no product branch:

- `patches/wallet-api-loc-spark-on.patch`: `spark`, `destinationCheck` and `paymentConfirmation` on in wallet-api's
  `loc.ts`. Switching Spark on in wallet-api is the owner's own configuration change; the harness never pushes it.
- `patches/api-loc-lightning-node.patch` (scan to pay): the DFX API's `LightningClient` issues and looks up the
  invoices of a payment link at a Lightning node of the harness (`src/integration/lightning/loc-lightning-node.ts`,
  Alice's control service) while `LOC_LIGHTNING_NODE_URL` is set, on loc only. The API's Lightning side is its own
  Spark wallet, whose SDK is pinned to mainnet (`SparkWalletOptions`), and on the one SSP of the local network its
  invoice would be paid by the SSP's node to itself, which the public Lightning node of the harness cannot do (case b
  of stage 1). The rest of the API's Lightning path is unchanged: the open-invoice lookup (`LightningInvoiceSubscriber`)
  finds the paid invoice and books it as the payment's pay-in.

Scan to pay in the Spark run (`compose.spark.yml`): the DFX API runs with payment links and Lightning on (as in every
run) and, in the Spark run only, with `PayIn` and `PayInRegistration`, the jobs that look up the open invoices and book
a paid one. wallet-api and its sync service get `LNURL_LOCAL_ORIGINS` (the loc host list is empty):
`http://localhost:3000=http://spark-alice:8081` (the local DFX API writes `http://localhost:3000` into its links; port
8081 of Alice's control service passes every request on to `http://api:3000` and lies only for a link the D1 case
names) and `https://wallet.e2e.test=http://wallet-lnurl:8080`. Alice's merchant (a Lightning address
`shop@merchant.e2e.test` and a plain LNURL-pay, `images/alice`) is no longer on that list since owner decision D2: the
device asks it itself, through tls-edge (section "The owner decisions of 2026-12-17"). The project `spark-cases`
depends on the setup project, which seeds the fresh price rules the DFX API prices a payment link with.

## Merge conflicts resolved (wallet-api)

`scripts/integrate-wallet-api.sh` merges the heads in order and resolves every conflict by a rule in `wallet-api/`;
a conflict no rule covers stops it. Whoever merges the branches for real can repeat each rule.

- `fix/spark-sync-no-lnurl-server`, `fix/spark-sync-claim-message-rule` and `fix/spark-sync-leaf-cap` are not merged
  on their own: `feat/spark-sync-sign-context` brought them in (its commits `7c3189c`, `ccc19a0`; the commit
  `012e8794` it carries is the patch of `72a0733a`). Merged next to it, each conflicts with it over lines it already
  holds.
- Documents (`docs/*`, `README.md`, `CONTRIBUTING.md`) keep the integration's side wherever they conflict
  (`12395dd2`, `90b31acf`, `57b96881`, `91d45045`, `c455b8cb`); the incoming branch's paragraphs must be re-added by
  hand by whoever merges second. One of them is checked by a test: the config example of `README.md` lacks the switch
  `paymentConfirmation`, which `test/readme-config-example.spec.ts` compares with the code; `adapt_tests.py` adds
  that line.
- Both sides only add (`resolve_blocks.py`, with the conflict style `diff3`, so an addition is told from a change):
  imports of the same module become one import with the names of both sides; two `describe` or `it` blocks at the
  same place are both kept, the integration's first; two declarations at the end of a file are both kept. A hunk that
  changes a line of the common ancestor stops the script. Used for `90b31acf` (`src/sync/spark/spark-module.ts`,
  `test/spark/spark-http.spec.ts`, `test/sync/spark/spark-store.spec.ts`), `f51b5504` (`test/sync/spark.db-spec.ts`),
  `57b96881` (`src/spark/spark-network.ts`: the local network's operators after the table of input networks) and
  `c455b8cb` (`src/spark/spark.store.ts`, `test/spark/spark-service.spec.ts`).
- `2c3cc4ba`, code (`resolve_network.py`): `src/spark/spark-network.ts`, `src/addresses/spark-address.ts`,
  `src/spark/spark-destination.ts`, `src/spark/spark.service.ts`, `src/sync/spark/spark-wallets.ts`,
  `src/sync/spark/spark-sdk-build.ts`, and by consequence `src/spark/bolt11.ts`, `src/destination/destination.ts`,
  `src/destination/destination.service.ts`. The network branch's module is the one source of the deployment's
  network; the destination branch's table of input networks stays as `SPARK_INPUT_NETWORKS`; readers take the
  configured network as an argument. The sign-context chain builds the SDK configuration in `sparkSdkConfig`, also
  for its claim leaf source: that builder stays, takes the local network's operators and SSP (`localSparkConfig`),
  and the claim leaf source passes the configured network instead of the constant the network branch removes.
- `2c3cc4ba`, tests (`resolve_network_tests.py`): `test/spark-address.spec.ts`, `test/spark/bolt11.fixtures.ts`,
  `test/spark/spark-destination.spec.ts`, `test/spark/spark-service.spec.ts`, `test/spark/spark.db-spec.ts` keep both
  sides' tests; `test/sync/spark/spark-module.spec.ts` and `test/sync/spark/spark-wallets.spec.ts` keep the
  integration's side (the network branch's regtest cases of these two files are not in the integration).
- `91d45045` (`resolve_union.py`): `jest.sync.config.js`, `src/database/migrations.ts`, `src/spark/spark.dto.ts`,
  `test/schema-safety.spec.ts` and `src/spark/spark.controller.ts` keep both sides; in `src/spark/spark.module.ts` the
  two `imports` lists become one. `PaymentConfirmation` carries the number of `SparkSendSignContext`
  (`1799180000000`) and takes the next free number after the integration's last migration, in file name, class name
  and every reference: `1799210000000`, after `LnurlLookup` (`1799190000000`) and `SparkSendLookup` (`1799200000000`)
  of the scan-to-pay stack.
- `0502198a`: `src/spark/bolt11.ts`, `src/spark/spark-network.ts`, `test/spark/bolt11.fixtures.ts` were added on both
  sides and stay as integrated. `resolve_receive.py`: the imports of `test/sync/spark.db-spec.ts` keep both.
- The scan-to-pay stack `6b66091d` against the later heads (`resolve_scan_to_pay.py`, after every merge):
  `src/config/config.module.ts` keeps the host list (`createLnurlHostList`) and the network setting
  (`createSparkNetworkSetting`), both exported; the comment of `destination` in `src/spark/spark.dto.ts` is the network
  branch's with the sentence that it is required unless `lookupId` is given; the imports of `src/spark/spark.store.ts`
  and `src/spark/spark.service.ts` and the decoder tests of `test/spark/bolt11.spec.ts` keep both sides' lines. After
  `2c3cc4ba` the scan-to-pay code takes the configured network instead of the constant `sparkNetwork()` the network
  branch removes: `DestinationService` gets the network setting, the send of a lookup reads its invoice on the
  deployment's network, and the LNURL resolver of the sync service checks the callback's invoice against
  `SPARK_NETWORK` (mainnet without it, as on the stack).

After the last merge `wallet-api/adapt_tests.py` moves the tests to the integrated code, in test files only (an edit
whose text the branches no longer have is skipped and named):

- every call of `classifySparkDestination`, `readSparkDestination`, `decodeSparkAddress`, `assertSparkAddress` and
  `new SparkService` that lacks the network gets `'mainnet'`, the network its test was written for;
- `test/destination/destination.spec.ts`: the context names `sparkNetwork`; `test/destination/destination-http.spec.ts`:
  the test module provides `SparkNetworkSetting`;
- `test/spark/spark-destination.spec.ts`, `test/spark/spark-receive.spec.ts`, `test/spark-address.spec.ts`: the table
  of input networks is `SPARK_INPUT_NETWORKS` with its entry `local` for `sparkl` addresses, and the regtest invoice
  without amount is a real invoice with tagged fields;
- `test/spark/spark-service.spec.ts`: the network branch's send test expects what the send branch's store takes and
  answers (`clientRequestId`, `fiat`, `{ row, created }`, and the lookup of a send, `lnurl`, since scan to pay);
- `test/spark/spark-destination.spec.ts`: the payment hash constant of the scan-to-pay test is imported;
  `test/spark/spark-send-lookup.spec.ts`: the service is built with the network before its clock;
- `test/spark/spark-http.spec.ts`: the test module provides `DestinationLimiter`;
- `test/spark/spark-payment-confirmation.spec.ts`: the controller built by hand gets a budget as its second argument;
- `test/spark/spark.db-spec.ts`: the test that takes `SparkSendSignContext` away reverts every later migration with
  it, because `PaymentConfirmation` now follows it;
- `test/sync/spark/spark-wallets.spec.ts`: the sync configuration names the network and the local configuration;
- `test/sync/spark/spark-sdk-build.spec.ts`, `test/sync/spark/spark-sdk-lnurl.db-spec.ts`: the SDK module has
  `parseSparkConfig`.

The script ends with the repository's formatter over `src` and `test` (three files change).

## Patches to public sources, and why

| Image                                     | Source                                                                                | Patch                                                                      | Reason                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `dfx-e2e-spark-ldk` (`images/ldk-server`) | upstream `lightningdevkit/ldk-server` `8163f4fe` + public `breez/ldk-node` `17f01bb5` | `images/ldk-server/glue.py`: four protocol fields carried through          | breez/spark-sdk pins the fork `breez/ldk-server`, which is not public |
| `dfx-e2e-spark-sspd` (`images/sspd`)      | `breez/spark-sdk` `7b612422`                                                          | `patches/sspd-silent-payment-proof.patch` (Breez's own commit `ce29ca045`) | SDK 0.28.3 queries that field                                         |
| `dfx-e2e-spark-so` (`images/operator`)    | `breez/spark` `b54845c6`                                                              | `patches/spark-so-query-nodes-unknown-status.patch`                        | SDK 0.28.3 names a node status this operator does not know            |

Unpatched from the same pins: `dfx-e2e-spark-migrations` (the operators' schema) and `dfx-e2e-spark-tools` (the
set-up scripts of `regtest/local/scripts` with the CLIs of the SSP and of the Lightning node). The services of
`compose.spark.yml` follow `regtest/local/docker-compose.yml` of breez/spark-sdk at the pin, without bind mounts
(scripts and configuration are in the images) and on the harness's network and chain. Not started: that
environment's LNURL server, data-sync, mempool explorer and its own bitcoind and electrs.

## The cases

`specs/spark-cases.spec.ts`, project `spark-cases`. Every case starts on the desk of a real passkey wallet (Chromium's
virtual authenticator with PRF), does what a visitor does on the screens and asserts what the visitor sees and what
arrived (Alice's node, wallet-api's rows, the operator's leaves). Every step prints a `CASE` line with its time; every
sign request a device refuses is printed as `REFUSED {wallet, method, job, reason, status}` and counted in one
`REFUSED-SUMMARY` line at the end of the run.

| Case                         | What it does and asserts                                                                                                                                                                                                                                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| c) Spark address             | A pays 4,000 sats to the Spark address of B: published, B's desk and wallet-api hold exactly 4,000 more, A spent exactly 4,000 (no fee)                                                                                                                                                                         |
| a) expired at entry          | An invoice that ran out before it was entered: no offer, "This invoice has expired. Please ask the recipient for a new one.", no send row, Alice gets nothing                                                                                                                                                   |
| a) expired after the offer   | An invoice that runs out between the offer and the confirmation: not published, the send ends `failed` / `expired`, Alice gets nothing                                                                                                                                                                          |
| a) answer over 512 KiB       | The device's next answer leaves the browser padded to over 600 KiB: wallet-api answers 413, the device refuses the sign request (`answer-too-large`), the send ends `failed` / `answer-too-large`, nothing is paid                                                                                              |
| a) unknown outcome           | The SSP is stopped (SIGKILL) before the confirmation: the screen says "The result of this payment is not known yet. Do not pay it again.", offers no "Try again"; after the SSP is back "Check again" reads the outcome; one send row, Alice paid at most once                                                  |
| a) one operator down         | `spark-so-2` stopped (SIGKILL): the payment does not go out twice; after the operator is back the balance is whole and a new payment goes out                                                                                                                                                                   |
| d) leaf renewal              | Two new wallets pass one leaf of 4,096 sats to each other's Spark address, in one session each (no reopening), until its refund timelock runs low and the SDK renews it; every renewal (`signFrost` with a renewal context, built and verified on the device) is answered, none refused, and the value is whole |
| e) price change              | 5.00 in the display currency; the price source changes the price by -20 % before the confirmation: the confirmed sats are paid, exactly the offer's amount                                                                                                                                                      |
| e) stale price               | The price source fails until wallet-api's quote is older than 60 s, then the visitor confirms: the confirmed sats are paid or nothing, never another amount                                                                                                                                                     |
| g) swap                      | A wallet with one leaf of 16,384 sats pays 3,000: the confirmation shows "Exchanged first 16384 sats" and the limit sentence; published once, Alice gets exactly 3,000                                                                                                                                          |
| g) over the swap cap         | A wallet of 1,200,000 sats pays 1,100,000: the cap sentence, no "Confirm and send", no answered sign request of a send, nothing paid, the balance unchanged                                                                                                                                                     |
| f) latency 0 / 200 / 800 ms  | Per delay a new wallet: session, receive of 5,000 sats, send of 2,000 sats, with every device answer held for the delay; the times per step and the answers held                                                                                                                                                |
| b) Lightning between wallets | Two wallets of the same SSP pay each other an invoice (3,000 one way, 1,000 the other): handed over once, the receiver gets the amount exactly or not at all                                                                                                                                                    |

### Scan to pay (stage 2)

`specs/spark-scan-to-pay.spec.ts`, in the same project after the cases above, with one wallet of its own (200,000 sats
from Alice) and one merchant of the local DFX API (a user with KYC level 30 and payment links allowed, its Lightning
sell route from the factory's SQL with a deposit address that is an LNURL of the API, as the API's deposit pool writes
one). Every payment link and payment is created through the API's own routes (`POST /v1/paymentLink`,
`POST`/`DELETE /v1/paymentLink/payment`, `PUT /v1/paymentLink`). The QR code is rendered as a PNG image (the text of
the merchant's sticker, `http://frontend.e2e.test/pl?lightning=LNURL1…`, or the LNURL or address of the case), and the
image is played as the camera of Chromium (each frame of the fake capture device is the decoded image); the app's
camera scan path reads it as it reads any camera. Every step prints the state of the link's payments in the DFX API
(`PL`: payment, quotes, Lightning activations, pay-ins).

| Case                     | What it does and asserts                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| payment link with amount | 10.00 CHF: scanned from its image, the merchant confirmation shows the merchant (the metadata of the pay request), "CHF 10.00", the sats, the fee and the total; confirmed with the passkey: published, "Paid to …"; the DFX API's invoice is paid at its node with exactly the sats shown; the payment is `Completed`, its quote `TxCompleted`, one pay-in; one send in wallet-api |
| expired link             | The payment of a link expires (20 s): scanned, the lookup ends without an invoice, no "Confirm and send", no send                                                                                                                                                                                                                                                                   |
| amount changed           | 10.00 CHF scanned and shown; the merchant cancels that payment and asks 12.50 CHF; the offer runs out (the DFX API's quote, 300 s), "Get a new invoice": `amountChanged`, nothing paid; "Show the new amount": 12.50 CHF in sats, confirmed, published; the new payment `Completed`, the old one `Cancelled` without a pay-in                                                       |
| link without Lightning   | The merchant offers the link on Ethereum only (`config.blockchains`): scanned, "This payment request is not supported" (`noLightning`), nothing paid                                                                                                                                                                                                                                |
| host not on the list     | An LNURL of `https://shop.not-listed.e2e.test` and a Lightning address `shop@not-listed.e2e.test`: refused in the destination check with the sentence of `hostNotAllowed`, no lookup, nothing paid                                                                                                                                                                                  |
| Lightning address        | `shop@merchant.e2e.test` (Alice's merchant, on the list): the amount is asked, 1,500 sats, the merchant confirmation shows "Payment to shop@merchant.e2e.test", published; Alice's invoice paid with exactly 1,500                                                                                                                                                                  |
| plain LNURL-pay          | An LNURL of `https://merchant.e2e.test/lnurlp/plain`: the amount is asked, 2,100 sats, "Coffee at the Full-Stack test shop", published; paid with exactly 2,100                                                                                                                                                                                                                     |

### Defects the cases found

- **Every send ended `unknown` (wallet-api, `feat/spark-sync-sign-context` `c511d0d2`).** When the sync service
  publishes a package the device signed, the SDK signs the refunds of the package's leaves with `signFrost` and no
  `prepareTransfer` of the job; the proxy signer took that call for a renewal, handed the renewal context, and the
  device, which built no renewal matching those hashes, refused it (`policy`). Fixed on
  `fix/spark-sync-package-refunds-no-renewal` `12395dd2` (the leaves of a published package are named in the job
  first); its two tests fail on `c511d0d2`. The integration takes the fix.
- **A leaf that comes back to the device that gave it away cannot be claimed in the same connect (packages, held leaf
  rule, `spark-held-leaf-rule.ts`).** The device refused every `prepareClaim` that named a leaf it had signed away
  since `connect` (`policy`): the return of a leaf swap an operator outage interrupted (case "one operator down", red:
  the next payment ended `swap-incomplete`) and a leaf a second wallet pays back (case "leaf renewal" had to reopen the
  receiver). Fixed on `fix/wallet-spark-held-leaf-return` `1e69e381` (a leaf leaves the held set once its transfer is
  signed); the integration takes it, both cases are green on it, and "leaf renewal" no longer reopens.
- **The device refused the renewal of a leaf whose refund timelock ran low (packages, renewal rule, kind `zero`).**
  After 18 transfers of one leaf its refund timelock is 100; at the next send the SDK renews it and the device refused
  the `signFrost` (`policy`); the send ended `unknown`. The cause: the SDK makes that renewal inside
  `buildUnsignedTransferPackage`, before the confirmation, and the send policy refused a renewal there. Fixed on
  `fix/wallet-spark-renewal-zero` `44a8dac4` (allowed under the renewal rule); the integration takes it, and transfer 19
  renews (`signFrost`, `zero`, answered).
- **Wording (app).** An invoice that expired between the offer and the confirmation ended with "The payment failed.
  Nothing was sent." and no reason; a device answer over 512 KiB ended with "This amount is too large to send in one
  payment." Fixed on `fix/passkey-wallet-spark-error-texts` `c44c24d4`: "The invoice expired before the payment was
  sent. Nothing was sent. ..." and "The signature of your device for this payment was too large to be stored. Nothing
  was sent. ..."; the leaf limit keeps the amount sentence. The cases assert the new sentences.

Harness defects the first runs showed, fixed on this branch: wallet-api did not name the local operators
(`SPARK_LOCAL_OPERATORS`), so the device refused every receive; the local Lightning node did not answer a payment it
could not send with the fork's error code, so the SSP never gave such a payment up; one operator could not be
stopped as a station.

Defects of scan to pay (stage 2):

- **A host that is not listed got the sentence of a destination the wallet cannot pay yet (wallet-api, scan-to-pay
  stack `6b66091d`).** The destination check and the lookup endpoint refused an LNURL or a Lightning address of a host
  that is not on the list as plain `DestinationUnsupported`, whose sentence is "The wallet cannot pay this kind of
  destination yet."; `docs/spark-scan-to-pay.md` (section 4) names the reason `hostNotAllowed`, and the app has its
  sentence, but never got it. Fixed on `fix/spark-scan-to-pay-host-refusal` `9e79a82f` (on `6b66091d`): the same code
  with `reason` `hostNotAllowed` and the reason's own `userMessage` ("This payment request leads to a server the
  wallet does not pay. Nothing was paid. Please check the code with the receiver."), passed on by the exception
  filter. 3 of 33 of its tests fail on `6b66091d`; in the Full-Stack test the case "host not on the list" showed the
  old sentence before the fix. The integration takes it.
- **A payment link without Lightning ends as "nothing to pay", not as "not supported" (the DFX API and wallet-api do
  not agree).** With the link's `config.blockchains` set to Ethereum only, the DFX API answers the pay request with
  404 `No BTC transfer amount found` (`PaymentLinkService.createPayRequest`, which requires a Lightning BTC amount of
  every quote) although the payment is pending; wallet-api reads a 404 of the pay request as `nothingToPay`, so the
  app says "There is nothing to pay for this payment link right now. Please ask the receiver for a new one." Its
  `noLightning` ("This payment link offers no Lightning payment", the "not supported" state) needs a pay request
  without an available Lightning entry, which the DFX API never answers (`docs/spark-scan-to-pay.md`, section 1 and
  D3, assumes it does). Not fixed: either the DFX API answers the pay request of such a link (with its other
  methods and no Lightning entry, or Lightning `available: false`), or wallet-api reads that 404; the choice changes
  the public answer of the DFX API or ties wallet-api to its error text, and is the owner's (open decision D3). The
  case stays red.
- Seen, not a defect of the screens: an expired payment ends the same way ("nothing to pay"), since the DFX API
  answers 404 for a link without a pending payment; the app's sentence of `expired` is for a quote or an invoice that
  ran out. After the merchant cancelled a payment, the old invoice stays payable at the node until it expires (the
  case "amount changed" pays only the new one); what the DFX API does with a payment to a cancelled payment's
  invoice is not part of these cases.

### Stage 3: the wallet of one passkey, from receive to restore

`specs/spark-stage3.spec.ts`, in the same project after scan to pay. One wallet A (passkey A), a second wallet R (the
Spark address and the payer of A's address) and one merchant of the local DFX API; the scan helpers of stage 2 are in
`specs/fixtures/scan-to-pay.ts`. Before each payment the leaves of the last one are left to settle
(`settleSparkLeaves`); a payment that ends `swap-changed` is started again once, as its screen asks, and counted
(`SWAP-CHANGED` line, see the defects). Every attempt of a payment prints an `ATTEMPT` line with the status and the
code its send ended with in wallet-api, the restart too.

| Case                            | What it does and asserts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. receive                      | An invoice of 3,000 sats and one of 5 CHF (6,896 sats at the price mock): QR shown, "Copy invoice" puts exactly the invoice on the clipboard, "Expires …", Alice pays, the screen turns to "Payment received" by itself; the desk shows the balance in sats and CHF, the portfolio's total and "Bitcoin Spark" with the same value; both payments in the one history list (no list of their own)                                                                                                                                                                                              |
| 2. send by scanned QR image     | Each code as a PNG on the camera: BOLT11 (1,000), Lightning address `shop@merchant.e2e.test` (1,200), payment link of the DFX API (10 CHF, `Completed`), BIP-21 with `lightning=` BOLT11 (1,000, Lightning first) and with `lightning=` LNURL (1,300), the Spark address of R (1,500): six sends published, each paid exactly; a plain Bitcoin address: "Bitcoin (on-chain)" with its sentence, 0.0002 BTC broadcast and in the mempool (regtest)                                                                                                                                             |
| 3. own Lightning address        | Settings: claim `sa…`: `sa…@wallet.e2e.test` and "Payments to this address are not possible yet."; Receive › Lightning › Lightning address shows it; R scans it while A is open: the lookup ends `notAvailableYet`, "Payments to this Lightning address are not available yet. Nothing was paid.", no send - not settled (L3 is blocked)                                                                                                                                                                                                                                                      |
| 4. sign-out and restore         | A's desk before (balance, history entries); sign-out; R scans A's address again until the lookup ends `receiverOffline`, "The receiver's wallet is offline right now. Nothing was paid.", no send; passkey A imported into a separate Chromium profile does not unlock (the virtual authenticator exports no PRF secret); the fresh profile on A's device (cookies, storage, IndexedDB and caches of the site removed): log in with passkey A, the same balance, every history entry and the Lightning address back; passkey B in its own profile: 0 sats, "No transactions yet.", no address |
| 5. passkey before every payment | Switched on in Settings; a payment of 2,000 sats asks the passkey (`payment-confirmation/begin` 200) and is published; B's key under A's credential id (signature 400 `ChallengeInvalid`, "Your passkey could not be verified. Nothing was sent or changed."), and B's credential as it is: not published, no signature stored, Alice gets nothing, the send's end is not `swap-changed`                                                                                                                                                                                                      |

Defects of stage 3:

- **The own Lightning address was read without the session (app, `feat/passkey-wallet-scan-entry-on-chain`
  `b4e5b23f`).** Settings and Receive asked wallet-api for the address without the wallet's session token: 401
  `SessionRequired`, and the group stayed empty. Fixed on `fix/passkey-wallet-lightning-address-session` `08df3e3f`
  (both views take the open session's token and read again when it changes); 5 of 296 of its tests fail on `b4e5b23f`,
  5 of 5 mutations killed, both files 100 % covered. This branch is built on it.
- **A BIP-21 URI with an LNURL in `lightning=` could not be paid (wallet-api, `feat/spark-destination-bip21-lnurl`
  `ca221be5`).** The destination check answers `lnurlPay` for `bitcoin:<address>?lightning=LNURL1…`, the app sends what
  was scanned to `POST /v1/wallet/lnurl/lookups`, and the lookup read the whole URI and refused it (400
  `DestinationUnrecognized`, "This payment request cannot be paid"). Fixed on `fix/spark-lnurl-lookup-bip21` `36bab14f`
  (the lookup reads a BIP-21 URI by its `lightning` value and refuses what the destination check refuses); 2 of 12 of
  its tests fail on `ca221be5`, mutations Q01 to Q05 killed, the service 100 % covered. The integration takes it.
- **A confirmed payment could end `swap-changed` with nothing changed by the user (wallet-api, sync service).** Every
  Lightning payment of these wallets needs a leaf swap; at the confirmation the swap was built again and had to equal
  the one confirmed (amount, fee, value to swap). While `-8` was built, 3 of 26 swaps did not; in its clean run 2 the
  BOLT11 payment and its restart did not, which turned case 2 red and, through the restarted worker, cases 4 and 5. The cause:
  SDK 0.28.3 selects the leaves of a swap in the order its tree store returns them (`SLIM_LEAF_CANDIDATES_SQL` has no
  ORDER BY; the plan is a bitmap heap scan, so the order is the order of the rows), and a refresh of the leaves deletes
  and inserts the rows again. Fixed on `fix/spark-swap-kept-plan` `0ec75934` (on `36bab14f`): the swap package shown
  at the prepare is kept with the send and carried out while its leaves are held; when they are not, nothing is
  signed and the send is offered anew for a second confirmation. The cases of "The swap the user was shown" below are
  red on the chain without it (`swap-changed` in both) and green with it.
- **A payer of an own Lightning address was told "refused" (wallet-api lookup and app).** wallet-api's own LNURL-pay
  callback answers "Payments to this Lightning address are not available yet" while the receiver's session is live and
  "receiver offline" while it is not; the lookup turned both into `refused`. Fixed on
  `fix/lightning-address-lookup-reasons` `9c756c49` (wallet-api: `notAvailableYet`, `receiverOffline`) and
  `fix/passkey-wallet-lookup-receiver-codes` `7cc88fa0` (app: a sentence for each, "Try again" for the offline one);
  cases 3 and 4 assert both. The app branch leaves one unit test behind: `passkey-scan-to-pay-translations.test.ts`
  still pins 31 texts of scan to pay, the two new sentences make 33 (both translated); 1 of its 3 tests fails on
  `7cc88fa0` and on this branch's app commit. Fixed on `fix/passkey-wallet-lookup-receiver-codes-count` (on
  `7cc88fa0`); not taken into the app commit of this branch, which the Full-Stack test does not run.
- **A passkey answer wallet-api could not verify got the generic sentence (app).** B's key under A's credential id
  (400 `ChallengeInvalid`) showed "Something went wrong. Your bitcoin is safe."; fixed on
  `fix/passkey-wallet-passkey-not-verified-text` `3799953b`: "Your passkey could not be verified. Nothing was sent or
  changed. Please try again with the passkey of this wallet." Case 5 asserts it.

### The swap the user was shown

`specs/spark-swap-kept.spec.ts`, in the same project after stage 3. Each case has a wallet of its own with three leaves
(8,192, 2,048 and 1,024 sats, one receive each) and pays Alice 3,000 sats (fee 14): the swap is either the leaf of
8,192 or the two small leaves, by the order of the rows. The test reads the swap the confirmation shows, the swap
package wallet-api kept (`swap_package`) and the rows of the SDK's tree store (`wallet-spark-db`), changes the store
between the offer and the confirmation, and asserts what the device signs (`spark_sign_request` of the send).

| Case                                  | Between offer and confirmation                                                                                                                                                                                                                                | Asserted with `0ec75934`                                                                                                                                                                                                                                                          | On the chain without it                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| (i)a a refresh reorders the leaves    | the wallet's unreserved leaf rows deleted and inserted again in one transaction, as `set_leaves` of the SDK's Postgres tree store does, until the store's own selection query returns an order whose swap is the other one (one refresh was enough each time) | one "Confirm and send"; the swap's `prepareTransfer` and `signFrost` name exactly the leaves shown; `swap_sats` the value shown; published; Alice exactly 3,000; one send                                                                                                         | `swap-changed` at the confirmation, no sign request, nothing sent                                |
| (i)b the leaves of the swap are taken | a reservation of the wallet's own store (purpose `Payment`, as a payment that holds leaves) on the leaves of the swap shown                                                                                                                                   | the offer comes again with the other swap value (8,192 after 3,072, or the reverse); the send `prepared` again with `confirmed_at` null; no sign request of the send before the second yes; the second "Confirm and send" publishes it with the other leaves; Alice exactly 3,000 | `swap-changed`, "The payment no longer matches what you confirmed. ... start the payment again." |

In the three runs of these cases on the old chain, in two of six wallets the rows read right after the offer were
already in an order whose swap is not the one the SDK had selected for the offer: the reorder happens by itself.

### The owner decisions of 2026-12-17

D1 the device fetches the DFX invoice of a payment link itself; D2 Lightning addresses and LNURL-pay of third-party
servers are paid, the device fetches pay request and invoice itself and exactly that invoice is paid; D3 the DFX API's
404 `No BTC transfer amount found` is "not supported"; G1 the on-chain fallback of a BIP-21 URI is labelled; the own
Lightning address of wallet-api is stopped and the official DFX design is integrated in the app and the package, its
wallet-api side (DFXswiss/wallet-api#174, #175, #198) not. `specs/spark-decisions.spec.ts` (D1, D2) runs after the
swap cases; D3 is the stage 2 case "a payment link without Lightning", G1 and the Lightning address are in stage 3.

Harness for them: Alice's control service is also a third-party LNURL server (`/third/<host>/...`, a new invoice per
callback, with CORS unless the host is `nocors.…`) and a proxy of the DFX API on port 8081, through which wallet-api
and its sync service reach the DFX API (`LNURL_LOCAL_ORIGINS`) and which lies for a payment link a case names
(`POST /dfx-proxy/lie`: the invoice of the callback replaced by one of Alice with the same amount and description
hash). Alice's merchant `merchant.e2e.test` is no longer on wallet-api's local list: under D2 only DFX API hosts are
resolved by wallet-api, every other server by the device. tls-edge answers `merchant.e2e.test`,
`thirdparty.e2e.test` and `nocors.thirdparty.e2e.test`, and the browser maps them onto it (`scanCameraArgs`,
`fixtures/third-party.ts`).

| Case                                  | What it does and asserts                                                                                                                                                                                                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1 dishonest                          | A payment link of 5.00 CHF; the proxy lies for it; scanned, the merchant confirmation of what wallet-api looked up, confirmed: the device asks the DFX API itself, refuses, no sign request of the send answered (the leaf swap included), the substitute unpaid, the payment `Pending` without pay-in |
| D2 Lightning address, plain LNURL-pay | `shop@thirdparty.e2e.test` and an LNURL of `https://thirdparty.e2e.test/lnurlp/plain`: the browser asks pay request and callback (wallet-api asks nothing), one invoice issued, exactly that one paid with the amount entered, one send                                                                |
| D2 without CORS                       | `shop@nocors.thirdparty.e2e.test`: the server answers 200 without CORS, the browser fails the request, the screen says "The wallet could not reach the receiver's server. The server may not allow requests from this app, …. Nothing was paid.", no send, no sign request                             |
| D3                                    | A payment link offered on Ethereum only: "This payment request is not supported" (`noLightning`), no send                                                                                                                                                                                              |
| G1 (stage 3, case 2)                  | `bitcoin:<address>?amount=0.0001&lightning=<expired invoice>`: the amount step says "On-chain, not Lightning" with the reason, "Check the payment" repeats it with the on-chain fee; not broadcast                                                                                                     |
| Lightning address (stage 3, 3 and 4)  | Settings and Receive show the official address's state (pending, failed or off), never an address; the restore shows the same state, passkey B none                                                                                                                                                    |

Defect of the decisions, fixed: **the direct check (D1) ran after the leaf swap (packages).** A payment link that
needs a leaf swap was confirmed, swapped and the swap's sign requests answered before the device asked the DFX API for
the invoice; the check ran only before the package's signature. With a lying wallet-api the device refused the payment,
but only after it had swapped the wallet's leaves for it (Full-Stack run on `b9716501`: `prepareTransfer`, `signFrost`,
`prepareClaim` and the leaf keys of the swap answered). Fixed on `fix/wallet-spark-direct-check-before-swap`
`40a10dff` (on `b9716501`): the check runs after the yes to the swap, before the swap is confirmed. 3 of 46 tests of
`spark-dishonest-server-lnurl.test.ts` fail on `b9716501`; mutations: the check removed, the quote not checked again,
the check moved after the swap's confirmation, all killed (a fourth, `&& !confirmed`, is equivalent: the yes to a swap
clears it); the lines of the fix covered; the wallet package 3,660 of 3,660.

### The scanned destination and the device's records

packages `fix/wallet-spark-scanned-destination-binding` `2c8fde46` and the app
`fix/passkey-wallet-scanned-destination-binding` `7b0b97e3` (security reviews A1 to A3): the device pays only what it
read in the scanned text, binds every send to an input it holds, keeps a record of every payment it started (IndexedDB
`dfx-wallet`, store `kv`, namespace `spark-send-records:<Spark identity>`, by request id) and takes a payment up again
only from that record, marks a record signed before it signs and never signs that payment again, and forgets its
records at the sign-out. The app shows the receiver the device read in full before the amount and the offer.
`specs/spark-binding.spec.ts` runs these cases first in the project:

| Case                               | What it does and asserts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) dishonest destination answer   | B's Spark address scanned, wallet-api's answer names the wallet's own Spark address; `shop@thirdparty.e2e.test` scanned, the answer names `shop@merchant.e2e.test`: "The server named another destination than the code you scanned. Nothing was paid."; no send, no sign request, no signature, no invoice issued                                                                                                                                                                                                                                                                                                                                                            |
| (b) resume, honest                 | A BOLT11 scanned to its offer, the page reloaded: the record is there, the list of unfinished payments shows it `takeUp`; "Continue this payment", the offer again, confirmed: published, Alice paid exactly once, one send                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| (b) resume, row rewritten          | The same, and before it is taken up wallet-api renews the row to another invoice of the same amount (status `requested`, its sync service prepares it again): the device runs its record and refuses; no answered sign request, no signature, `signed_at` empty, neither invoice paid                                                                                                                                                                                                                                                                                                                                                                                         |
| (b) a row the device never started | A send inserted into wallet-api's table for the account (new request id, an invoice of Alice), prepared by the sync service: listed `declineOnly` with "This payment cannot be continued here: this device does not hold the code it was started with.", no "Continue", "Scan the code again"; declined; nothing signed or paid                                                                                                                                                                                                                                                                                                                                               |
| (c) A1, signed once                | A BOLT11 confirmed; the SSP is stopped (SIGKILL) at the moment the device posts its signature: the outcome is unknown, one signature, the record marked signed. While the outcome is still unknown wallet-api lists the send `prepared` without signature. In the same page load the app shows the payment it holds ("The result of this payment is not known yet. Do not pay it again.", no "Try again", no confirmation); "Check again" ends with "This device already signed this payment, and it may still complete. Do not pay it again."; after a page reload the row is `deviceSigned`, decline-only, with that warning; no second signature, no answered sign request |
| (d) sign-out clears the records    | A payment interrupted by a reload (`takeUp`, its record there); "Use another passkey": no record left in IndexedDB; logged in again with the same passkey: the row is `declineOnly`; declined, nothing signed                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Harness for them: the destination answer is changed in the browser's network path (`page.route` on
`/v1/wallet/destination`), which is what the device receives from a dishonest wallet-api; the rewritten and the
inserted rows are written into wallet-api's database (the renewal trigger of `1799170000000-SparkSendRenew` clears the
old package, a `pg_notify` on `spark_send` wakes the sync service); for A1 the SSP is stopped by the route of the
device's signature (`POST /v1/wallet/spark/send/:id/signature`) before the request goes on, and the row is then set
back to `prepared` with `signed_at`, `signature` and `published_at` cleared. The device's records are read from
IndexedDB through the page.

## Measured

### The project `spark-cases` with the device's binding and records, twice from a clean state (`-11`)

2026-12-18, one work VM (8 CPU, 16 GiB and 16 GiB of swap, arm64). Each run is `scripts/run.sh --project=spark-cases`
with `E2E_SPARK=1` on removed volumes: setup, the binding cases, stage 1, the swap cases, the decisions, stage 2,
stage 3. The app `7b0b97e3` (`fix/passkey-wallet-scanned-destination-binding`, on `8ec652ed`), packages `2c8fde46`
(`fix/wallet-spark-scanned-destination-binding`, on `40a10dff`), the wallet-api integration of `scripts/pins.sh`
unchanged (head `f89eef5`, tree `57405cb3`, the two decision lines alone are `integration/spark-decisions`
`1405336d`), the loc patch with Spark on. Both runs on this branch at `31a59c2f`; nothing changed between them.

| Run | Binding (a)-(d) | Stage 1  | Swap cases | Decisions D1, D2 | Stage 2 (D3 included) | Stage 3 (G1, address) | `run.sh`    |
| --- | --------------- | -------- | ---------- | ---------------- | --------------------- | --------------------- | ----------- |
| 1   | 6 of 6          | 15 of 15 | 2 of 2     | 4 of 4           | 8 of 8                | 5 of 5                | 47 min 52 s |
| 2   | 6 of 6          | 15 of 15 | 2 of 2     | 4 of 4           | 8 of 8                | 5 of 5                | 43 min 40 s |

Every step of the binding cases in seconds, run 1 / run 2 (the screens and rows were the same in both runs unless
named):

| Case and step                                                   | On the screen and in the rows                                                                                                                                                                                                         | Run 1                         | Run 2                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ----------------------------- |
| Setup: wallet; B; 60,000 sats from Alice                        | two wallets with their Spark sessions                                                                                                                                                                                                 | 16.3; 16.2; 12.0              | 16.4; 16.2; 7.0               |
| (a) Spark address scanned, another one answered                 | "The server named another destination than the code you scanned. Nothing was paid. Please scan the code again."; answers substituted 4 (run 2: 11); no send, no sign request, no signature, no invoice                                | 1.9                           | 2.9                           |
| (a) Lightning address scanned, another one answered             | the same sentence; answers substituted 2; no send, no sign request, no signature, no invoice issued                                                                                                                                   | 1.4                           | 1.4                           |
| (b) honest: offer; reload; list; Continue and confirm           | 1,800 sats, fee 9; before the reload `prepared` and 1 record of the send; the row `takeUp`; published, Alice paid 1,800 once, 0 records after                                                                                         | 3.3; 1.9; 0.0; 4.0            | 3.3; 1.9; 0.0; 4.0            |
| (b) rewritten: offer; reload; the row rewritten; Continue       | wallet-api's row renewed to another invoice and `prepared` again; the row `takeUp`; "Something went wrong. Your bitcoin is safe." (code `SparkRequestIdConflict`, 409); no sign request, no signature, neither invoice paid; declined | 3.3; 1.9; 0.5; 0.1            | 3.3; 1.9; 0.5; 0.1            |
| (b) never started: inserted; reload; list; Decline              | `prepared` by the sync service; the row `declineOnly`, "Decline this payment" and "Scan the code again", no "Continue"; `refused` / `user-declined`; nothing signed, Alice paid 0                                                     | 0.5; 0.6; 0.0; 0.5            | 0.5; 0.8; 0.0; 0.0            |
| (c) A1: offer; confirm with the SSP stopped at the signature    | outcome unknown, "Do not pay it again", 1 signature, the record marked signed                                                                                                                                                         | 3.3; 3.9                      | 3.3; 3.9                      |
| (c) row set back to `prepared`; SSP started; Reload data; check | `signed_at` empty; the payment the app holds: "This device already signed this payment, and it may still complete. Do not pay it again." (shown 137 ms / 143 ms after "Check again")                                                  | 0.0; 0.5; 0.2; 0.2            | 0.0; 0.5; 0.3; 0.2            |
| (c) after a reload: the list                                    | the row `declineOnly`, signed on this device, with the warning; no signature and no sign request after the rewrite; the first signature completed at Alice (2,200, `SUCCEEDED`, once); declined                                       | 0.8                           | 0.9                           |
| (d) offer; reload; sign out; log in again; Decline              | before: `takeUp`, 1 record; after "Use another passkey": 0 records; logged in again: `declineOnly`; declined, nothing signed, Alice paid 0                                                                                            | 3.3; 1.7; 0.1; 0.4; 0.0       | 3.3; 1.9; 0.1; 0.4; 0.0       |
| Whole tests (a); (b) honest; rewritten; never started; (c); (d) |                                                                                                                                                                                                                                       | 7.6; 19.7; 56.9; 32.1; 90; 66 | 8.6; 19.6; 56.8; 31.7; 90; 66 |

The cases of `-10` gave the same screens and rows as there, in both runs; the longer tests: leaf renewal 2.8 min, the price changes 1.2 min / 50.8 s, the swap cap 2.2 min, Lightning between two
wallets 4.1 min (the payee got 0 after 90 s both ways, not settled, as before), amount changed by the merchant 5.2 min.

Every attempt of a payment (`ATTEMPT` lines, stage 3), both runs alike: the six scanned payments and the E6 payment of
passkey A published at attempt 1 (no restart, `SWAP-CHANGED` empty); B's key: the send stays `prepared` without a code;
B's credential: `refused` / `user-declined`. The binding cases make no attempt that is retried: each refusal ends
before any sign request, and (c) is never signed a second time.

The sync service's end of every send and every swap (its log), both runs alike: four sends ended, each the end its
stage 1 case asserts (`prepare` / `swap-cap`, `swap` / `answer-too-large`, `swap` / `expired`, `swap` /
`swap-interrupted`); 27 swaps carried out as kept (`plan: kept`); one offered again (`reason: leaves`, case (i)b); no
`swap-changed`.

Refused sign requests (`REFUSED` lines, every device of the run; method / job / reason, count): `prepareTransfer` /
`send` / `answer-too-large`, 1 in each run (stage 1, the refusal the case expects). The binding cases, the swap cases,
the decisions, stage 2 and stage 3: 0 in both runs. The binding refusals happen in the device before a sign request,
so they show as the screen sentence and as 0 sign requests, not as `REFUSED` lines.

### The project `spark-cases` after the owner decisions of 2026-12-17, twice from a clean state (`-10`)

2026-12-17, work VMs of 8 CPU, 16 GiB and 16 GiB of swap, arm64. Each run is `scripts/run.sh --project=spark-cases`
with `E2E_SPARK=1` on removed volumes: setup, stage 1, the swap cases, the decisions (D1, D2), stage 2, stage 3. The
wallet-api integration of `scripts/pins.sh` at this branch (`c61d93e0` D2 on `d5d802a6` on `6f36b417` D3, and
`abe0dfc2` G1 on `0ec75934`, both on `36bab14f`; the conflict of `abe0dfc2` resolved by `resolve_decisions.py`; head
`f89eef5`, tree `57405cb3`; the two lines alone, resolved the same way, are the fork branch
`integration/spark-decisions` `1405336d`), packages `40a10dff` (the fix below, on `b9716501`, which carries DFXswiss/packages#363),
the app `8ec652ed`, the loc patch with Spark on. Both runs on this branch at `ed142ab6`; nothing changed between them.
Run 2 ran on a new work VM (the first was lost during the first try of run 2), with the same integration tree and the
first build of the app images on that VM.

| Run | Stage 1  | Swap cases | Decisions D1, D2 | Stage 2 (D3 included) | Stage 3 (G1, address) | `run.sh`    |
| --- | -------- | ---------- | ---------------- | --------------------- | --------------------- | ----------- |
| 1   | 15 of 15 | 2 of 2     | 4 of 4           | 8 of 8                | 5 of 5                | 43 min 18 s |
| 2   | 15 of 15 | 2 of 2     | 4 of 4           | 8 of 8                | 5 of 5                | 49 min 18 s |

Every step in seconds, run 1 / run 2 (the screens and rows were the same in both runs unless named):

| Case and step                                                 | On the screen and in the rows                                                                                                                                                                                         | Run 1                            | Run 2                            |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | -------------------------------- |
| D1 dishonest: scan; confirm                                   | merchant confirmation of CHF 5.00 (what wallet-api looked up); after the yes: "The invoice no longer matches the payment request you saw, or it has run out. Nothing was signed."; 1 invoice substituted by the proxy | 1.9; 0.1                         | 1.9; 0.1                         |
| D1 dishonest: rows                                            | no sign request of the send (the leaf swap included); the substitute `PENDING` at Alice; the payment `Pending`, 0 pay-ins                                                                                             |                                  |                                  |
| D2 Lightning address `shop@thirdparty.e2e.test`               | amount asked by the device's own view; confirmation; published; the server: `/.well-known/lnurlp/shop` 200 (CORS), `/lnurlp/cb/shop` 200 (CORS); 1 invoice issued, exactly it paid with 1,700                         | 0.4; 1.9; 3.9                    | 0.4; 1.9; 3.9                    |
| D2 plain LNURL-pay `https://thirdparty.e2e.test/lnurlp/plain` | the same; `/lnurlp/plain` 200, `/lnurlp/cb/plain` 200; 1 issued, paid with 1,900                                                                                                                                      | 0.4; 1.9; 3.9                    | 0.4; 1.9; 3.9                    |
| D2 without CORS `shop@nocors.thirdparty.e2e.test`             | "The wallet could not reach the receiver's server. The server may not allow requests from this app, …"; the server answers 200 without CORS, the browser: `net::ERR_FAILED`; no send, no sign request                 | 0.4                              | 0.4                              |
| D3 a payment link without Lightning                           | "This payment request is not supported" (`noLightning`), no send                                                                                                                                                      | 0.9                              | 0.9                              |
| G1 BIP-21 with an expired `lightning=`                        | "On-chain, not Lightning — The Lightning invoice of this code has expired."; "Check the payment": 0.0001 BTC, network fee 282 sats, the same label; not broadcast                                                     | 2.2                              | 2.4                              |
| The official Lightning address: Settings; Receive             | state `off`: no Settings group, no Receive choice, no address (not settled)                                                                                                                                           | 3.1; 3.1                         | 3.1; 3.1                         |
| Restore with passkey A; passkey B                             | balance 69,388, every history entry, the address state `off` as before; B: 0, no history, `off`                                                                                                                       | 0.9; 16.1                        | 1.0; 16.1                        |
| E6: A pays 2,000; B's key; B's credential                     | published; 400, "Your passkey could not be verified. Nothing was sent or changed."; not asserted, "The passkey was not confirmed."                                                                                    | 21.5; 20.5; 17.7                 | 21.5; 21.4; 17.7                 |
| Stage 3: six scanned Lightning payments                       | BOLT11 1,000, Lightning address 1,200 (merchant, device-fetched), payment link 14,424 (Completed), BIP-21 BOLT11 1,000, BIP-21 LNURL 1,300, Spark address 1,500                                                       | 4.2 to 6.2                       | 4.2 to 6.3                       |
| Stage 2: payment link; expired; amount changed                | paid once, Completed; `nothingToPay`; `amountChanged`, then 12.50 CHF paid                                                                                                                                            | 1.9 + 3.9; 10.9; 0.4 + 1.9 + 3.9 | 1.9 + 3.9; 10.9; 0.4 + 1.9 + 3.9 |
| Swap cases (i)a; (i)b                                         | the swap shown carried out (run 1: 8,192; run 2: 3,072, after a refresh whose own swap would be 8,192); 8,192 shown, taken, offered anew with 3,072, published at the second yes                                      | 2.1; 3.9 / 2.9; 3.9              | 2.1; 3.9 / 2.9; 3.9              |

Every attempt of a payment (`ATTEMPT` lines, stage 3), both runs alike: the six scanned payments and the E6 payment of
passkey A published at attempt 1 (no restart, `SWAP-CHANGED` empty); B's key: the send stays `prepared` without a code
(nothing signed); B's credential: `refused` / `user-declined`. D1: the send ends at the device's check before any sign
request (no `ATTEMPT` restart, nothing retried).

The sync service's end of every send and every swap (its log): four sends ended, each the end its stage 1 case asserts
(`prepare` / `swap-cap`, `swap` / `answer-too-large`, `swap` / `expired`, `swap` / `swap-interrupted`), in both runs;
swaps carried out as kept (`plan: kept`) 25 in run 1, 26 in run 2; one offered again (`reason: leaves`, case (i)b) in
each; no `swap-changed`.

Refused sign requests (`REFUSED` lines, every device of the run; method / job / reason, count): `prepareTransfer` /
`send` / `answer-too-large`, 1 in each run (stage 1, the refusal the case expects). Swap cases, decisions (D1
included: its device refused before it was asked to sign anything), stage 2 and stage 3: 0 in both runs.

`f89eef5` passed the wallet-api suites on a fresh Postgres before the runs: types, `test` (4,055 passed, 73 skipped,
1 failed: `electrum-connection.spec`, a timing test that passed 5 of 5 alone), `test:spark` (593), `test:sync` (3,223),
`check:architecture` (165), lint and the formatter's check.

The fork branch `integration/spark-decisions` (`c61d93e0` D2, then `788562a5` the change of `0ec75934` and `1405336d`
the change of `abe0dfc2`, fresh signed commits; the tree of `1405336d`, `3ae0c3c2`, is exactly the merge of `c61d93e0`
and `abe0dfc2` resolved by `resolve_decisions.py`; a signed merge commit cannot be made through the platform's commit
operation, which writes commits of one parent). Its suites, each on a fresh Postgres (`scripts/test-wallet-api.sh`):
types; `test` 3,885 passed, 73 skipped; `test:spark` 476 (in the first pass, beside the starting stack, 1 failed:
`spark.db-spec.ts` "creates send requests up to the open limit …", whose wait `notified(5)` counts the notifications of
every channel and ended before the last one of the send channel arrived; 3 of 3 passes alone on `1405336d`, on
`788562a5` and on `c61d93e0`); `test:sync` 3,143; `check:architecture` 160; lint; `format:check` (sources and
Markdown).

### The project `spark-cases` with stage 3 and the swap cases, twice from a clean state

2026-12-17, one work VM (8 CPU, 16 GiB and 16 GiB of swap, arm64). Each run is `scripts/run.sh --project=spark-cases`
with `E2E_SPARK=1` on removed volumes: setup, stage 1, stage 2, stage 3, the swap cases; the log of the sync service is
kept for every run (`spark send ended`, `spark swap offered again`, `spark swap carried out`). The wallet-api
integration of `scripts/pins.sh` at this branch (`0ec75934` and `9c756c49` in the place of `36bab14f`; tree
`63fe085e`), packages `dfff29bc`, the app `87f39e57`, the loc patch with Spark, `dfxHistory`, `walletLightningAddress`
and `lightningAddress` on. Both runs on this branch at `a07bb937`, one after the other, nothing changed between them.

| Run | Stage 1  | Stage 2                                           | Stage 3 | Swap cases | `run.sh`    |
| --- | -------- | ------------------------------------------------- | ------- | ---------- | ----------- |
| 1   | 15 of 15 | 7 of 8; failed: link without Lightning (open, D3) | 5 of 5  | 2 of 2     | 53 min 15 s |
| 2   | 15 of 15 | 7 of 8, the same failure                          | 5 of 5  | 2 of 2     | 39 min 36 s |

Run 1 includes the first build of the app images on that VM.

Stage 3 and the swap cases, seconds per step, run 1 / run 2:

| Case and step                                          | On the screen and in the rows (the same in both runs unless named)                                                                                                                                              | Run 1                              | Run 2                |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | -------------------- |
| 1. invoices of 3,000 sats and 5.00 CHF; Alice pays     | QR, copy, expiry; "Payment received"; Total balance CHF 7.18; both receives in the one list                                                                                                                     | 1.9 + 9.9; 1.9 + 4.9               | 1.9 + 9.9; 1.9 + 4.9 |
| 2. six scanned Lightning payments                      | BOLT11 1,000, Lightning address 1,200, payment link 14,424 (`PL` Completed), BIP-21 BOLT11 1,000, BIP-21 LNURL 1,300, Spark address 1,500: each published at the first attempt                                  | 4.3 to 6.3                         | 4.2 to 6.3           |
| 2. plain Bitcoin address                               | "Bitcoin (on-chain)"; 20,000 sats broadcast on regtest                                                                                                                                                          | 0.4 + 1.0                          | 0.4 + 1.0            |
| 3. R pays A's address while A is open                  | `notAvailableYet`: "Payments to this Lightning address are not available yet. Nothing was paid."; no send; not settled                                                                                          | 0.9                                | 0.7                  |
| 4. R pays A's address after A signed out               | `receiverOffline`: "The receiver's wallet is offline right now. Nothing was paid. Please try again later." with "Try again"; no send                                                                            | 48.9 (3 × `notAvailableYet` first) | 0.7                  |
| 4. restore with passkey A; passkey B                   | balance 69,388, every history entry and the address back; B: 0, no history, no address                                                                                                                          | 0.9; 16.3                          | 1.1; 16.2            |
| 5. E6: A pays 2,000; B's key; B's credential           | begin before the click, one assertion, 201, published; 400 and "Your passkey could not be verified. Nothing was sent or changed."; not asserted, "The passkey was not confirmed."                               | 21.5; 20.6; 17.8                   | 21.5; 20.4; 17.7     |
| (i)a offer; refresh in another order; one confirmation | swap shown 8,192 (rows 2,048 · 1,024 · 8,192 / 8,192 · 2,048 · 1,024); after the refresh 1,024 · 2,048 · 8,192, whose swap is 1,024 + 2,048; the swap signed with the leaf of 8,192; published                  | 2.1; 0.0; 3.9                      | 2.2; 0.0; 3.9        |
| (i)b offer; leaves taken; offered anew; second yes     | run 1: 8,192 shown, taken, offered anew with 3,072; run 2: 3,072 shown, taken, offered anew with 8,192; `prepared`, `confirmed_at` null, no sign request before the second yes; published with the other leaves | 2.1; 2.1; 3.9                      | 2.1; 2.1; 3.9        |

Every attempt of a payment (`ATTEMPT` lines, stage 3), both runs alike: the six scanned payments and the E6 payment
of passkey A published at attempt 1 (no restart, `SWAP-CHANGED` empty); B's key: the send stays `prepared` without a
code (nothing signed); B's credential: `refused` / `user-declined`.

The sync service's end of every send and every swap (its log), both runs alike: 24 swaps carried out as kept
(`plan: kept`), one offered again (`reason: leaves`, case (i)b), no `swap-changed`; four sends ended, each the end its
stage 1 case asserts: `prepare` / `swap-cap`, `swap` / `answer-too-large`, `swap` / `expired`, `swap` /
`swap-interrupted`.

Refused sign requests (`REFUSED` lines, every device of the run): `prepareTransfer` / `send` / `answer-too-large`, 1 in
each run (stage 1, the refusal the case expects). Stage 2, stage 3 and the swap cases: 0 in both runs.

The wallet-api suites on this integration (`891d4719`, the same pins), each on a fresh Postgres, before the runs:
types, `test` (4,056 passed, 73 skipped), `test:spark` (593), `test:sync` (3,223), `check:architecture` (165), lint and
the formatter's check, all exit 0.

### The project `spark-cases` with stage 3, twice from a clean state (`-8`)

2026-12-17, one work VM (8 CPU, 16 GiB, arm64). Each run is `scripts/run.sh --project=spark-cases` with `E2E_SPARK=1`
on removed volumes: setup, stage 1, stage 2, stage 3. The wallet-api integration `1d59c45e` (the heads of the stage 3
instruction, the local operators merge, `36bab14f`), packages `dfff29bc`, the app `b4e5b23f` with `08df3e3f`, the loc
patch with Spark, `dfxHistory`, `walletLightningAddress` and `lightningAddress` on. Both runs on this branch at
`491334c7`, one after the other, nothing changed between them.

| Run | Stage 1  | Stage 2                                           | Stage 3                                                                                                                                                | `run.sh`    |
| --- | -------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| 1   | 15 of 15 | 7 of 8; failed: link without Lightning (open, D3) | 5 of 5; no `swap-changed`                                                                                                                              | 39 min 26 s |
| 2   | 15 of 15 | 7 of 8, the same failure                          | 2 of 5: case 2 red (BOLT11 `swap-changed`, the restart failed too); cases 4 and 5 red in the cascade (the worker restarted with a new, empty wallet A) | 38 min 31 s |

Stage 3, seconds per step, run 1 / run 2 (`-`: not reached):

| Case and step                                  | On the screen and in the rows                                                                                                         | Run 1              | Run 2                    |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------ |
| Setup: wallet A, wallet R, merchant            | the desk with the Lightning row                                                                                                       | 21.8, 16.2         | 21.8, 16.2               |
| 1. invoice of 3,000 sats; Alice pays           | QR shown (2 elements), copy equals the invoice, expiry shown; "Payment received 3000 sats"                                            | 1.9; 4.9           | 2.0; 4.9                 |
| 1. invoice of 5.00 CHF; Alice pays             | "6896 sats 5.00 CHF"; "Payment received 6896 sats 5.00 CHF"                                                                           | 1.9; 9.9           | 2.0; 9.9                 |
| 1. home and portfolio; history                 | Lightning row 9,896 sats, CHF 7.18; Total balance CHF 7.18; both receives in the one list                                             | 21.0; 0.0          | 16.1; 0.0                |
| 2. BOLT11 (QR image, camera path)              | 1,000 sats, fee 6; published                                                                                                          | 6.2                | 8.6, failed              |
| 2. Lightning address `shop@merchant.e2e.test`  | "Payment to shop@merchant.e2e.test", 1,200, fee 6; published                                                                          | 6.2                | -                        |
| 2. payment link of the local DFX API           | 14,424 sats, fee 59, "CHF 10.00"; published; `PL` Completed, one pay-in of 0.00014424 BTC                                             | 5.9; 3.1           | -                        |
| 2. BIP-21 with `lightning=` BOLT11; with LNURL | Lightning first, 1,000 / fee 6; "Coffee at the Full-Stack test shop", 1,300 / fee 7; both published                                   | 4.2; 6.3           | -                        |
| 2. Spark address                               | 1,500, fee 0; published                                                                                                               | 6.2                | -                        |
| 2. plain Bitcoin address                       | "Bitcoin (on-chain) This payment goes to the Bitcoin network, not over Lightning."; 20,000 sats broadcast on regtest, txid shown      | 26.8 + 0.4 + 0.9   | -                        |
| 3. claim; Receive › Lightning address          | `<name>@wallet.e2e.test`, "Payments to this address are not possible yet."                                                            | 0.2; 0.2           | 0.2; 0.2                 |
| 3. R pays the address                          | "This payment request cannot be paid. The receiver's server refused this payment request. Nothing was paid." (`refused`), not settled | 0.8                | 0.6                      |
| 4. sign out; fresh profile, passkey A          | balance 69,388 as before the sign-out; all history entries; the address back                                                          | 0.1, 1.0, 0.1, 0.1 | - (A new and empty)      |
| 4. passkey B in its own profile                | 0 CHF, "No history yet", no Lightning address                                                                                         | 16.2               | -                        |
| 5. E6 on; passkey A pays 2,000                 | `payment-confirmation/begin` 200 before the click, 1 assertion in the click, signature 201; published                                 | 21.5               | 17.6, no offer (A empty) |
| 5. B's key under A's credential id             | signature 400 (`ChallengeInvalid`); "Something went wrong. Your bitcoin is safe."; nothing signed, Alice 0                            | 20.5               | -                        |
| 5. B's credential as it is                     | not asserted; "The passkey was not confirmed. Nothing was sent."; nothing signed, Alice 0                                             | 17.7               | -                        |

Refused sign requests (`REFUSED` lines, every device of the run): `prepareTransfer` / `send` / `answer-too-large`, 1 in
each run (stage 1, the refusal the case expects). Stage 2 and stage 3: 0 in both runs.

The wallet-api suites on the integration `1d59c45e`, each on a fresh Postgres, before the runs: types, `test` (4,034
passed, 73 skipped), `test:spark` (593), `test:sync` (3,199), `check:architecture` (165), lint and the formatter's check,
all exit 0.

### The project `spark-cases` (stages 1 and 2), twice from a clean state

2026-12-17, one work VM (8 CPU, 16 GiB and 16 GiB of swap, arm64). Each run is `scripts/run.sh --project=spark-cases`
with `E2E_SPARK=1`: `up.sh` on removed volumes, the setup project, the stage 1 cases, the scan-to-pay cases, `down.sh`.
The commits of "What is integrated" (the wallet-api integration `8cec1a6d`), the DFX API from DFXswiss/backend
`c4ba44a0` (develop) with `patches/api-loc-lightning-node.patch`, front-api `bcad1632` (develop). Both runs on this
branch at `94c4573f`, one after the other, nothing changed between them.

| Run | Stage 1 (`spark-cases.spec.ts`)                                      | Stage 2 (`spark-scan-to-pay.spec.ts`)                                                              | `run.sh`    |
| --- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------- |
| 1   | 15 of 15 passed (b) as "not settled": handed over once, payee got 0) | 7 of 8 passed; failed: link without Lightning ("nothing to pay", not "not supported", see defects) | 30 min 28 s |
| 2   | 15 of 15 passed, the same                                            | 7 of 8 passed, the same failure                                                                    | 30 min 38 s |

Times in seconds, per step as the `CASE` lines print them, run 1 / run 2. Stage 1:

| Case and step                                                    | On the screen and in the rows (the same in both runs)                                                                                                                         | Run 1                     | Run 2                     |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------- |
| New wallet with its Spark session (each case's wallets)          | the desk with the Lightning row; 4 sign requests (operator logins)                                                                                                            | 16.2                      | 16.2                      |
| c) Spark address: B's address, A's offer                         | "Amount 4000 sats", fee 0, total 4000                                                                                                                                         | 2.0, 2.2                  | 2.0, 2.1                  |
| c) A confirms until the end; B claimed and on the desk           | published; B +4,000, A -4,000                                                                                                                                                 | 3.9, 14.2                 | 3.9, 9.6                  |
| a) expired at entry: shown after                                 | no offer; "This invoice has expired. Please ask the recipient for a new one."                                                                                                 | 0.1                       | 0.1                       |
| a) expired after the offer: offer, confirmation after the expiry | "Amount 2000 sats Fee 10 sats"; "The payment failed. Nothing was sent. The invoice expired before the payment was sent. ..."; send `failed` / `expired`; Alice 0              | 2.1, 1.9                  | 2.1, 1.9                  |
| a) answer over 512 KiB: offer, confirmation                      | the answer sent as over 600 KiB, wallet-api 413; "The signature of your device for this payment was too large to be stored. ..."; send `failed` / `answer-too-large`; Alice 0 | 2.2, 1.9                  | 2.1, 1.9                  |
| a) unknown outcome: confirmation with the SSP gone               | "The result of this payment is not known yet. Do not pay it again." and "Check again", no "Try again"                                                                         | 1.9                       | 1.9                       |
| a) unknown outcome: SSP back, checked again until known          | "Payment sent"; one send, Alice paid once (2,500)                                                                                                                             | 0.5, 15.0                 | 0.5, 30.1                 |
| a) operator down: offer, confirmation                            | "The exchange with the service provider was interrupted ..."; send `failed` / `swap-interrupted`; Alice 0                                                                     | 2.1, 4.9                  | 2.1, 4.9                  |
| a) operator down: operator back; balance; next payment           | the operator listens after 1.5 s; balance whole (143,488 before and after); the next payment published, no claim refused                                                      | 1.5, 0.0, 2.1 + 3.9       | 1.5, 0.0, 2.1 + 3.9       |
| d) renewal: P funded, one leaf                                   | 4,096 sats in one leaf                                                                                                                                                        | 12.0                      | 7.0                       |
| d) renewal: transfers 1 to 18 (each: offer, sent, claimed)       | published, no swap, no reopening                                                                                                                                              | 4.6 to 5.7 each           | 4.6 to 7.1 each           |
| d) renewal: transfer 19                                          | the SDK renews the leaf (`signFrost`, `zero`) in the send; the device answers it; published                                                                                   | 5.1                       | 4.6                       |
| e) price change: offer of 5.00 CHF, new price stored, confirmed  | "Amount 6896 sats Fee 29 sats"; the price source at -20 %; published; Alice exactly 6,896                                                                                     | 2.2, 27.5, 3.9            | 2.2, 6.1, 3.9             |
| e) stale price: offer, source failing until 65 s, confirmed      | "Amount 6896 sats"; published at the confirmed sats; Alice exactly 6,896                                                                                                      | 2.2, 47.3, 3.9            | 2.1, 47.6, 3.9            |
| g) swap: funding, offer, confirmation                            | one leaf of 16,384; "Amount 3000 sats Fee 14 sats", "Exchanged first 16384 sats" and the limit sentence; published, Alice 3,000                                               | 7.0, 2.2, 3.9             | 6.9, 2.1, 3.9             |
| g) cap: three receives of 400,000                                | 30 leaves, 18 of 65,536 (the third receive waited for the SSP's pool)                                                                                                         | 6.9, 7.1, 67.2            | 11.9, 7.1, 67.2           |
| g) cap: payment of 1,100,000                                     | the cap sentence, no "Confirm and send", no "Try again", send `failed` / `swap-cap`, no sign request, Alice 0                                                                 | 1.9                       | 1.9                       |
| f) 0 ms: session; invoice, paid shown; offer, sent               | 4 session sign requests; 19 device answers held 27 ms in all                                                                                                                  | 16.2; 2.0, 4.9; 2.1, 3.9  | 16.2; 2.0, 4.9; 2.1, 3.9  |
| f) 200 ms: session; invoice, paid shown; offer, sent             | 19 answers held 3.8 s in all                                                                                                                                                  | 16.2; 2.0, 4.9; 2.1, 6.9  | 16.2; 2.0, 4.9; 2.1, 6.9  |
| f) 800 ms: session; invoice, paid shown; offer, sent             | 19 answers held 15.2 s in all                                                                                                                                                 | 16.2; 3.0, 9.9; 2.1, 18.9 | 16.1; 3.0, 9.9; 2.1, 18.9 |
| b) one to two (3,000): invoice, offer, sent; at the payee        | "Fee 14 sats", published; after 90 s the payee got 0 (not settled, see "What is real")                                                                                        | 2.1, 2.1, 3.9; 0          | 2.1, 2.1, 3.9; 0          |
| b) two to one (1,000): invoice, offer, sent; at the payee        | "Fee 6 sats", published; after 90 s the payee got 0                                                                                                                           | 2.1, 2.1, 3.9; 0          | 2.1, 2.1, 3.9; 0          |

Stage 2, scan to pay, with the state of the link's payments in the DFX API at the step (`PL`: payment; quotes;
Lightning activations; pay-ins):

| Case and step                                                                     | On the screen and in the DFX API (the same in both runs)                                                                                                                                 | Run 1                 | Run 2                 |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | --------------------- |
| Setup: wallet, 200,000 sats from Alice, leaves settled; merchant                  | 7 leaves; the merchant's user and route                                                                                                                                                  | 16.3, 12.0, 15.1; 0.3 | 16.2, 12.0, 15.1; 0.3 |
| Link 10.00 CHF: created                                                           | `PL` Pending; no quote; no activation; no pay-in                                                                                                                                         | 0.1                   | 0.1                   |
| Link: QR image to the camera, scan to the merchant confirmation                   | PNG of 3.8 kB; "Payment pay-1-… to Full-Stack pay - CHF 10", "CHF 10.00", 14,424 sats, fee 59, total 14,483; `PL` Pending; quote Actual; Lightning Open (invoice issued, 0.00014424 BTC) | 1.9                   | 1.9                   |
| Link: confirm with the passkey until the end                                      | "Paid to Payment pay-1-… - CHF 10", published                                                                                                                                            | 3.9                   | 3.9                   |
| Link: paid at the DFX API's node; payment completed                               | exactly 14,424 sats; `PL` Completed; quote TxCompleted; Lightning Closed; one pay-in of 0.00014424 BTC                                                                                   | 0.1; 0.5              | 0.1; 8.6              |
| Expired link (5.00 CHF, 20 s): expired; scan                                      | `PL` Expired, no quote; "There is nothing to pay for this payment link right now. Please ask the receiver for a new one." (`nothingToPay`), no send                                      | 20.4; 11.0            | 20.3; 10.9            |
| Amount changed: scan, confirmation of 10.00 CHF                                   | 14,424 sats, fee 59; `PL` Pending, quote Actual, Lightning Open                                                                                                                          | 1.9                   | 1.9                   |
| Amount changed: merchant cancels, asks 12.50 CHF                                  | `PL` Cancelled (quote Cancelled, Lightning Closed) and a new Pending payment of 12.50                                                                                                    | 0.1                   | 0.1                   |
| Amount changed: the offer runs out; new invoice                                   | "Get a new invoice"; "The receiver changed the amount since you saw it. Nothing was paid. ..." (`amountChanged`), nothing published                                                      | 296.6; 0.4            | 296.5; 0.4            |
| Amount changed: "Show the new amount", confirmation; confirmed; completed         | 18,029 sats, fee 74, "CHF 12.50"; published; `PL` Cancelled without a pay-in, the new one Completed with one pay-in of 0.00018029 BTC                                                    | 1.9; 3.9; 8.1         | 1.9; 3.9; 8.7         |
| Link without Lightning (Ethereum only): scan                                      | "There is nothing to pay for this payment link right now. ..." (`nothingToPay`), not "not supported"; `PL` Pending with a quote - red, the DFX API answers 404                           | 0.9                   | 0.9                   |
| Host not on the list: an LNURL; a Lightning address                               | "This destination cannot be used. This payment request leads to a server the wallet does not pay. Nothing was paid. ..."; no lookup, no send                                             | 0.4; 0.4              | 0.4; 0.4              |
| Lightning address `shop@merchant.e2e.test`: amount asked; confirmation; confirmed | "Payment to shop@merchant.e2e.test", 1,500 sats, fee 8; published; the merchant's invoice paid with exactly 1,500                                                                        | 0.4; 1.9; 3.9         | 0.4; 1.9; 3.9         |
| Plain LNURL-pay: amount asked; confirmation; confirmed                            | "Coffee at the Full-Stack test shop", 2,100 sats, fee 10; published; paid with exactly 2,100                                                                                             | 0.4; 1.9; 3.9         | 0.4; 1.9; 3.9         |

A send with device latency: a payment of 2,000 sats needed a leaf swap and took 19 device answers (the swap's
`prepareTransfer`, `prepareClaim`, three `signFrost`, a `signMessage`, twelve leaf keys and the package's signature);
"confirm until the end" grew from 3.9 s to 6.9 s at 200 ms and 18.9 s at 800 ms per answer, the delays of one job adding
up. The session (4 operator logins) and the receive did not move with the delay at these sizes.

Refused sign requests (`REFUSED` lines, every device of the run):

| Method            | Job    | Reason             | Run 1 | Run 2 | Where                                                      |
| ----------------- | ------ | ------------------ | ----- | ----- | ---------------------------------------------------------- |
| `prepareTransfer` | `send` | `answer-too-large` | 1     | 1     | stage 1, answer over 512 KiB: the refusal the case expects |

Scan to pay: no sign request refused in either run (`REFUSED-SUMMARY` of the set: 0; it is printed twice per run,
because the red case restarts the worker of the spec).

The wallet-api suites (`scripts/test-wallet-api.sh`) on the integration `8cec1a6d`, one after the other, each on a
fresh Postgres, before the runs: types, `test` (3,949 passed, 73 skipped), `test:spark` (576), `test:sync` (3,108,
164 s), `check:architecture` (160), lint and the formatter's check, all exit 0.

### Earlier measurements

On `test/passkey-wallet-spark-full-stack-5` (`d4930ffd`: packages `1e69e381`, wallet-api with `12395dd2`, app
`c44c24d4`, DFX API `ae7460d5`), the project `spark-cases` (stage 1 only) twice from a clean state on 2026-12-16: 15 of
15 passed in both runs (35 min 4 s and 22 min 59 s), one `prepareTransfer` / `send` / `answer-too-large` refused in
each (expected), the wallet-api suites all exit 0.

On `test/passkey-wallet-spark-full-stack-4` (packages `8e1d0c0a`, wallet-api with `12395dd2`, app `c1d4fcc4`), the
same project twice: 12 and 13 of 15 passed; one operator down (5 `prepareClaim` refused, `policy`, held leaf rule)
and leaf renewal (1 `signFrost` refused, `policy`, `zero`) failed in both runs; the cap case failed once on a wait of
the harness (fixed). Both product defects are fixed in packages `1e69e381` (above).

### The project `spark` on the rebuilt chain

2026-12-14, one work VM (8 CPU, 16 GiB and 16 GiB of swap, arm64), the commits of "What is integrated", the DFX API
from DFXswiss/backend `fc46d1c9` (develop), front-api `f570e14` (develop). One `scripts/up.sh` with `E2E_SPARK=1`,
then the project four times against that stack. The stations ran below their supervisors in all of them.

| Run | Result                                                                                                         |
| --- | -------------------------------------------------------------------------------------------------------------- |
| 1   | 7 of 7 passed (2.0 min)                                                                                        |
| 2   | 1 passed, 1 failed, 5 did not run: the receive step asserted Alice's channel balance, which was 3,437 sats off |
| 3   | 7 of 7 passed (1.5 min), with the assertions on Alice's payments instead of her balance                        |
| 4   | 7 of 7 passed (1.9 min), the same spec as run 3                                                                |

Run 2 is a defect of the spec's measure, not of the chain: the wallet showed "Payment received 50000 sats" and its
balance; Alice's channel balance had moved with the fee rate of the channel she funds. The spec has asserted what
her node says about each invoice since ("Controls for the error paths").

| Step                                      | On the screen (the same in runs 1, 3 and 4)                                            | Run 1         | Run 3         | Run 4         |
| ----------------------------------------- | -------------------------------------------------------------------------------------- | ------------- | ------------- | ------------- |
| New wallet, Spark session                 | desk with the Lightning row, 0 sats; 4 sign requests answered                          | 1.5 s, 15.0 s | 1.5 s, 15.0 s | 1.6 s, 15.0 s |
| Receive 50,000 sats: invoice, paid shown  | "Payment received 50000 sats", balance 50000 sats, "CHF 36.26"; Alice paid 50,000      | 1.9 s, 9.9 s  | 1.9 s, 4.9 s  | 1.9 s, 9.9 s  |
| Send to a BOLT11 invoice: offer, sent     | "Amount 10000 sats Fee 42 sats", "Payment sent"; balance 39958                         | 3.9 s, 1.9 s  | 2.9 s, 2.0 s  | 2.9 s, 2.0 s  |
| BIP21 URI with an invoice: offer, sent    | "Amount 7000 sats Fee 30 sats", "Payment sent"; balance 32928                          | 2.9 s, 1.9 s  | 3.9 s, 1.9 s  | 2.9 s, 1.9 s  |
| 5.00 CHF to an invoice without amount     | "Amount 6896 sats, Fee 29 sats, Total 6925 sats", "Price of 1 BTC 72514.31 CHF (time)" | 3.9 s, 2.0 s  | 2.9 s, 1.9 s  | 3.9 s, 1.9 s  |
| Passkey before the payment: setting, sent | `payment-confirmation/begin` 200; "Fee 22 sats", "Payment sent"; balance 20981         | 0.14 s, 1.9 s | 0.16 s, 1.9 s | 0.14 s, 1.9 s |
| Declined passkey: shown after             | "The passkey was not confirmed. Nothing was sent."; no signature posted, Alice got 0   | 0.16 s        | 0.14 s        | 0.15 s        |

Amounts, fees (42, 30, 29, 22 sats), balances and fiat values are those of the chain before its rebuild. New on the
screen: the confirm step names the time of the price next to it. The browser made 274 requests below
`/v1/wallet/spark` in run 4.

`up.sh` took 10 min 23 s with the backend and Spark images built before (the four app images, the package tarballs,
the station images and the tests image were built in it); it waited 98 s for the Spark network after the rest of
the stack was healthy. Built before, on the same VM: the Lightning node image 8 min 51 s, the SSP 6 min 30 s, the
operator 4 min 35 s, the migrations 24 s (the four side by side). `docker buildx` has to be installed: the image
scripts use BuildKit options the legacy builder refuses (`unknown flag: --progress`).

wallet-api integration `f938868f`, measured with `scripts/test-wallet-api.sh` (one suite after the other against one
throwaway Postgres; two at once fail each other's database tests): `npm test` 149 suites, 3249 tests passed, 73
skipped; `npm run test:spark` 11 suites, 480 tests; `npm run test:sync` 126 suites, 2477 tests (285 s);
`npm run check:architecture` 3 suites, 155 tests; the type check, `npm run lint` and the formatter's check of `src`
and `test` clean.

### Before the rebuild

The rest of this section was measured on the chain before its rebuild and is kept for comparison.

Two runs through the harness on one work VM (8 CPU, 16 GiB, arm64), 2026-12-14, on the app chain before its rebuild
(see "What is integrated"), the DFX API from DFXswiss/backend `9cd5f997` (develop), front-api from DFXswiss/front-api
develop. Run 1 ran the project against a stack `scripts/up.sh` had started; run 2 was the one-shot
`scripts/run.sh --project=spark` (up, tests, down). Both: 7 of 7 passed. The numbers below are taken from the `STEP`
lines the spec prints; the logs of the runs are not kept in the repository. Two earlier runs without the harness (a
stand-in for front-api and the DFX API, 6 tests each) passed 6 of 6 with the same amounts and fees.

| Step                                                                               | Result on the screen                                                                                                                                                          | Run 1                                                 | Run 2         |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------- |
| New wallet, Spark session                                                          | desk with "Lightning (Spark)", 0 sats; 4 sign requests answered by the device                                                                                                 | wallet 1.7 s, session 14.9 s                          | 1.7 s, 14.9 s |
| Receive, invoice of 50,000 sats                                                    | invoice `lnbcrt500u…`; after Alice paid: "Payment received 50000 sats", balance 50000 sats, "CHF 36.26"; History: "No transactions yet."                                      | invoice 1.9 s, paid shown 4.9 s after Alice's payment | 1.9 s, 9.9 s  |
| Send to a BOLT11 invoice, 10,000 sats                                              | "Amount 10000 sats, Fee 42 sats, Total 10042 sats", then "Payment sent"; balance 39958                                                                                        | offer 2.9 s, sent 1.9 s                               | 3.9 s, 2.0 s  |
| Send through the destination check, BIP21 URI with a Lightning invoice, 7,000 sats | Lightning chosen; "Fee 30 sats", total 7030, "Payment sent"; balance 32928                                                                                                    | offer 3.0 s, sent 1.9 s                               | 3.9 s, 1.9 s  |
| Send with an amount in fiat, 5.00 CHF to an invoice without amount                 | "Amount 6896 sats, Fee 29 sats, Total 6925 sats, Amount you entered 5.00 CHF, Price of 1 BTC 72514.31 CHF"; balance 26003, its value "CHF 23.88" before and "CHF 18.86" after | offer 2.9 s, sent 2.0 s                               | 2.9 s, 1.9 s  |
| "Passkey before every payment" on, 5,000 sats                                      | setting stored; the send asks wallet-api for a passkey assertion (`payment-confirmation/begin` 200); "Fee 22 sats", "Payment sent"; balance 20981                             | setting 0.15 s, sent 1.9 s                            | 0.15 s, 1.9 s |
| Declined passkey, 3,000 sats                                                       | "The passkey was not confirmed. Nothing was sent."; no signature posted, Alice receives 0                                                                                     | shown after 0.14 s                                    | 0.15 s        |

Alice paid exactly 50,000 sats for the wallet's invoice (the receiver pays no fee) and received exactly the invoice
amounts of the sends; the fees above are what the local SSP charged the wallet. The browser made 284 requests below
`/v1/wallet/spark` in a run, on 13 routes, all through front-api; the app shell's `/v1/asset`, `/v1/country`,
`/v1/fiat`, `/v1/language` and `/v1/setting/infoBanner` were answered by front-api and the DFX API.

| Time                                                                           | Measured                                                                                                 |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Images of the Spark network, first build                                       | Lightning node 3 min 48 s, SSP 3 min 23 s, migrations 23 s, tools 9 s (operator: see the note)           |
| The same with the layer cache                                                  | 1 s in all                                                                                               |
| wallet-api integration (`integrate-wallet-api.sh`, with `npm ci` done)         | 26 s                                                                                                     |
| Package tarballs (then a script of their own, with `npm ci`)                   | 1 min 5 s                                                                                                |
| `up.sh` with `E2E_SPARK=1`, backend images cached, the four app images rebuilt | 8 min 37 s: 5 min 20 s of image builds, 3 min 17 s from the chain's start to a stack that serves wallets |
| of that, waiting for the Spark network after the rest of the stack was healthy | 93 s (the operators had their keyshares by then; the wait is the SSP's pool and Alice's channel)         |
| The project `spark` (7 tests)                                                  | 1.4 min in run 1, 1.9 min in run 2                                                                       |
| `run.sh --project=spark`, one shot                                             | 11 min 17 s (with 31 s of teardown)                                                                      |

Note on the operator image: its first build ran next to the others and was not timed on its own; a second build of
all five images after the first is the 1 s above.

Memory: the running stack with the Spark network used 5,112 MiB of the VM (`free`, after a run of the project), the
containers 4,339 MiB by `docker stats`, of which the Spark services 2,772 MiB (operators' Postgres 857, miner 696,
SSP 670, the three operators 413). The peak of a run is not the stack but an app image build: 10,326 MiB while one
React build ran. Two
at once (the harness builds the STG and the DEV image in one `compose build`) were ended by the kernel on 16 GiB;
the runs above set `COMPOSE_BAKE=false COMPOSE_PARALLEL_LIMIT=1`.

wallet-api integration, measured on the same VM: `npm test` 137 suites, 2806 tests passed, 73 skipped; `npm run lint`
and `npm run format:check` clean; `npm run test:spark` 11 suites, 461 tests; `npm run test:sync` 115 suites, 2041
tests; `npm run check:architecture` 3 suites, 147 tests (the last three against a throwaway Postgres).

### On the final heads of the app chain

The two runs above were made with the app's local-SSP change as a patch of the harness. Two more runs were made with
the app's own change and no patch, same VM, same day, same commits of the other repositories: 7 of 7 passed in each.
Amounts, fees (42, 30, 29, 22 sats), balances and fiat values are the same as above.

| Step                                      | Run 3 (one shot) | Run 4 (after `up.sh`) |
| ----------------------------------------- | ---------------- | --------------------- |
| New wallet, Spark session                 | 2.4 s, 15.1 s    | 1.8 s, 15.0 s         |
| Receive: invoice, paid shown              | 1.9 s, 4.9 s     | 1.9 s, 4.9 s          |
| Send to a BOLT11 invoice: offer, sent     | 5.9 s, 2.0 s     | 3.9 s, 2.0 s          |
| BIP21 URI: offer, sent                    | 3.9 s, 2.0 s     | 3.9 s, 2.0 s          |
| Amount in fiat: offer, sent               | 3.9 s, 2.0 s     | 2.9 s, 2.0 s          |
| Passkey before the payment: setting, sent | 0.15 s, 1.9 s    | 0.14 s, 1.9 s         |
| Declined passkey: shown after             | 0.15 s           | 0.14 s                |

The project took 2.2 and 2.0 minutes; the one-shot run 14 min 58 s (4 min 37 s from the chain's start to a stack that
serves wallets, 147 s of it waiting for the Spark network); `up.sh` of run 4 took 9 min 52 s (3 min 35 s, 107 s).

## The off position

The off position is the harness without `E2E_SPARK=1`: wallet-api built from the checkout as it is (Spark off in
`loc`), no Spark service, the existing specs unchanged.

The app of this branch does not build against the published packages (its `package.json` keeps the published pins),
so every run, with or without the Spark network, builds it with the package tarballs `scripts/up.sh` makes from
`E2E_PACKAGES_REPO` (`../package-overrides/README.md`). Nothing else differs from the default harness.

Measured on the rebuilt chain, 2026-12-14, one work VM (8 CPU, 16 GiB, arm64): the app on DFXswiss develop `8f08419c`
with the chain, the packages as the chain head `52d1c180` merged locally with the commit of the published pins
(`3c09312`), wallet-api DFXswiss develop `34f415f` unpatched, front-api `faf0e59`, the DFX API `25c096fb`:

- `specs/passkey-wallet*.spec.ts` in the `chromium` project: 49 cases and the 4 setup cases; 40 cases passed, 9 failed.
  Passed: `passkey-wallets.spec.ts` 7 of 7, `passkey-wallet-hosted.spec.ts` 6 of 6, `passkey-wallet-block.spec.ts` 4 of
  4, `passkey-wallet-lock.spec.ts` 3 of 3, `passkey-wallet.spec.ts` 20 of 29.
- The 9 failed cases of `passkey-wallet.spec.ts` fail the same way without the chain: a control run of that spec on
  DFXswiss develop `8f08419c` with the published packages and the same other commits gave 20 passed and the same 9
  failed, with the same errors (the payment to the receive address, the resubmitted payment, the four invitation
  cases and the three cases of the wallet's own buy and sell pages). They are a state of develop at these commits, not
  of this chain or of the switch position.
- The 6 cases of `passkey-wallets.spec.ts` that failed on the chain before its rebuild (at the list "Wallets") pass.
  Their cause was the base of that chain, not Spark and not the package tarballs: there the spec ran on the loc
  build against wallet-api's `loc` environment, which keeps `walletManagement` off
  (`src/config/environments/loc.ts`). DFXswiss/app#1891 moved the spec to the DEV build and wallet-api's `dev`
  environment, where the feature is on; the rebuilt chain contains that change. A control run of the spec on
  DFXswiss develop gave 7 of 7.
- The project `spark` does not exist in this run, and `chromium` ignores the Lightning spec. That no Spark request is
  sent and no Spark row is written with Spark off was measured on the chain before its rebuild (0 rows in the five
  Spark tables after 27 registered passkeys, no Spark route in the two traced cases, `GET /v1/wallet/spark/state`
  answers 403) and was not measured again.

## What is real, what is not

Real in this run: the app build and its screens, Chromium WebAuthn with PRF, front-api (the browser's only API
address), the DFX API with its database (it answers the app shell's public routes through front-api), wallet-api with
its database and its migration chain, the sync service with Breez SDK 0.28.3 and the proxy signers, three operators,
the SSP, two Lightning nodes with a channel, one regtest chain (bitcoind and electrs), the price mock as price source.

Patched public builds, each because the public source at the pin cannot serve SDK 0.28.3 as it is (table above): the
Lightning node, the SSP, the operators. The Lightning node also answers a payment it cannot send as the fork does
(`PaymentSendingFailed` -> grpc ABORTED, `images/ldk-server/glue.py`), so the SSP gives such a payment up and hands the
payer's leaves back. And one patch of the harness on a copy of DFX's own code: Spark switched on in wallet-api's
`loc.ts`.

Real in scan to pay: the DFX API's payment links, payments, quotes, its pay request and callback
(`/v1/lnurlp/<id>`, `/v1/lnurlp/cb/<id>`), its invoice with the description hash of its metadata, the open-invoice
lookup and the booking of the paid invoice as the payment's pay-in, and the payment's completion; wallet-api's
destination check, host list, lookup and send of a lookup; the sync service's resolver at the DFX API; the device's
check of the offer (packages `c89f0bfa`, the direct check D1 off); the app's camera scan path with a real
`MediaStream` (Chromium's fake capture device playing the rendered PNG image of the QR code) and its merchant
confirmation; the passkey; Spark paying the invoice over Lightning.

Not real in scan to pay:

- The DFX API's Lightning side is Alice's node (`patches/api-loc-lightning-node.patch`), not its own Spark wallet:
  that wallet is pinned to mainnet in the API, and on the one local SSP its invoice would be one the SSP's node pays
  to itself. In production the user's Spark wallet pays an invoice of DFX's Spark wallet; here it pays an invoice of
  another Lightning node, over the channel of the SSP's node.
- The Lightning address and the plain LNURL-pay are a merchant of Alice's control service (`images/alice`), because
  the DFX API has no Lightning-address route; the payment link is the DFX API's own. Since owner decision D2 the
  merchant and the third-party servers are asked by the device in the browser: the browser has no DNS for their
  names, its launch arguments map them onto tls-edge, which answers them over HTTPS with the run's certificate
  authority and passes each request on to Alice's control service. The browser's own CORS check is real.
- The dishonest server of D1 is a proxy of the harness in front of the DFX API (Alice's control service, port 8081)
  that wallet-api and its sync service reach the DFX API through; it changes nothing unless a case tells it to lie for
  one payment link.
- The merchant's route comes from the factory's SQL (no free Lightning deposit in the harness's seed); the link and its
  payments are created through the API.
- The quote expiry (300 s) is waited out in real time in the case "amount changed"; nothing shortens it.
- The camera is Chromium's fake capture device, not a phone camera; the QR code is rendered, not photographed.

Not real in the cases of `spark-cases`, by design of the case:

- The device answer over 512 KiB is the device's real answer with padding added in the browser's network path
  (`inflateNextDeviceAnswer`); wallet-api's 413, the device's refusal and the end of the send are real.
- The device latency is a delay in the browser's network path of the device's answers (`delayDeviceAnswers`); the
  device signs at its own speed.
- The stale price is a price source that fails for over a minute; the changed price is a price the mock answers.
- The swap cases change the SDK's tree store from the test: (i)a writes the wallet's leaf rows again in another order
  as a refresh of the leaves writes them (same rows, values and data; not a refresh the SDK ran), (i)b puts a
  reservation of purpose `Payment` on the leaves of the swap shown (not a payment that holds them). A real spend of
  those leaves between offer and confirmation needs a second device of the same wallet, and wallet-api allows one Spark
  session per identity; the device, wallet-api, the sync service, the SDK's swap and the payment are real.

Not covered by a green run:

- The unmodified operator, SSP and Lightning node of Breez's hosted network, and the hosted network itself: its
  latency, its fees (the fees measured here are those of this local SSP), its limits (its pool here: leaves up to
  65,536 sats, about 1,000,000 sats in all) and its failures.
- Mainnet, real money, a real channel partner; Alice is one node with one channel of 50 BTC of play money.
- A real passkey provider (iCloud Keychain, Google Password Manager, Windows Hello) and a real device (Safari, iOS,
  Android): the device is Chromium's virtual authenticator in a Linux container, and the declined passkey is its user
  verification switched off.
- Lightning between two Spark wallets of the same SSP as a settled payment. Why it cannot settle here: a Spark
  wallet's Lightning invoice is an invoice of the SSP's own node (`Bolt11ReceiveForHash`), and every Spark wallet of
  this wallet-api has the one SSP the configuration pins (`sparkLocalSsp`). Paying it from another Spark wallet asks
  the SSP's node to pay an invoice whose payee is itself. sspd expects its node to do that and reads the incoming side
  of such a payment from the payment list (`sspd/src/lightning/ldk.rs`, `inbound_payment`: "a payment the node made to
  its own invoice"); that is a feature of Breez's fork of ldk-server, which is not public. Upstream ldk-server with the
  public ldk-node finds no route to its own node id and fails the payment ("Failed to send the given payment"); a route
  over Alice does not help, because the payee is still the SSP's node, and a second SSP needs a second wallet-api with
  a configuration of its own. The case asserts that nothing moves twice and the receiver gets the amount exactly or
  not at all, and stays marked as not settled.
- A payment to the wallet's own Lightning address: claimed and shown, but a payer gets "not available yet" (L3 is
  blocked); not settled.
- The restore in a fresh profile: the same Chromium with storage, cookies and caches cleared and the virtual
  authenticator holding passkey A's credential; a second browser on another device is not covered. The PRF output of
  the credential is the authenticator's own, so a restore on a provider that syncs the passkey without its PRF secret
  is not covered either.
- An on-chain deposit to Spark, a cooperative exit.
- Every kind of renewal: the case reaches the kind `zero`, which the device signs; the kinds `refund`, `node` and
  `decrement` were not reached. A Lightning payment the local SSP gives up hands the leaves back
  as they were, so no returned leaf came to be renewed.
- wallet-api in STG and DEV with Spark, and the DFX API of STG or DEV: only the `loc` wallet-api of the harness is on
  the local network, and the DFX API is the harness's own.
- GitHub CI: the runs below are runs on one work VM; the workflow Full-stack E2E does not start the local Spark
  network.
- The switch itself: this run needs `patches/wallet-api-loc-spark-on.patch`. What a deployed wallet-api answers with
  Spark off is the default harness run (the off position, below).
