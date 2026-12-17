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

Changed for the run: `bitcoind` gets `-txindex`, ZMQ and a second RPC login (the operators' configuration names
it); `wallet-api` gets `SPARK_NETWORK=regtest` and `SPARK_LOCAL_SSP_IDENTITY_PUBLIC_KEY`; `wallet-sync` gets
`SPARK_NETWORK=regtest`, `SPARK_CONFIG_FILE` on the volume `e2e-spark-out`, `SPARK_STORAGE` and shorter Spark
intervals, and keeps the price mock of `compose.yml`.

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

| Project (`playwright.config.ts`) | Spec                                 | What it is                                                              |
| -------------------------------- | ------------------------------------ | ----------------------------------------------------------------------- |
| `spark`                          | `specs/passkey-wallet-spark.spec.ts` | one wallet through the screens: session, receive, four sends, declined  |
| `spark-controls`                 | `specs/spark-controls.spec.ts`       | every control of the error paths, tested on its own                     |
| `spark-latency`                  | `specs/spark-latency.spec.ts`        | the transfer measurement with device latency ("Device latency")         |
| `spark-paths`                    | `specs/spark-paths.spec.ts`          | the paths that need no new app screen ("Paths on the existing screens") |
| `spark-leaves`                   | `specs/spark-leaves.spec.ts`         | the leaves of a wallet against the leaf cap ("Leaves")                  |
| `spark-cases`                    | `specs/spark-cases.spec.ts`          | the cases of the set, each asserting its outcome ("The cases")          |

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

- wallet-api, base DFXswiss develop `f1fe45e9`, nine heads in this order (`scripts/pins.sh`): `7b5c6cf6`
  (`feat/spark-sync-fiat-rates`), `12395dd2` (`fix/spark-sync-package-refunds-no-renewal`, on
  `feat/spark-sync-sign-context` `c511d0d2`, which carries `fix/spark-send-leaf-swap-2` `56ef3b50`, the proxy signer
  rules of `fix/spark-sync-claim-message-rule` `0ce6a245` with the commit of `fix/spark-sync-no-lnurl-server`, and the
  leaf cap of `fix/spark-sync-leaf-cap` `fe3566b3`), `90b31acf` (`feat/spark-send-cleanup`), `f51b5504`
  (`test/spark-send-retry-states`), `2c3cc4ba` (`feat/spark-local-network-2`), `57b96881`
  (`feat/spark-local-operators`, on `2c3cc4ba`), `91d45045` (`feat/payment-passkey-confirmation-2`), `0502198a`
  (`feat/spark-receive-paid-balance-fiat`), `c455b8cb` (`feat/spark-payments-contract`). `feat/spark-sync-sign-context`
  does not carry the operators of a local network; `feat/spark-local-operators` is merged here, in the harness only,
  and not into the sign-context branch. The integration's head in the runs below was `da8ea192` (a local commit, never
  pushed; the script makes it again from the pins).
- packages: `1e69e381` (`fix/wallet-spark-held-leaf-return`: a leaf leaves the held set once its transfer is signed,
  so a leaf that comes back is claimed in the same session), on `fix/wallet-spark-renewal-zero` `44a8dac4` (the
  renewal the SDK makes inside `buildUnsignedTransferPackage`, before the confirmation, is signed under the renewal
  rule), on `fix/wallet-spark-receive-answer-bound` `8e1d0c0a`: the end of the package chain, as tarballs of
  `@dfx.swiss/core`, `react` and `wallet`. The app of this branch builds with it.
- app: the branch this file is on, on `fix/passkey-wallet-spark-error-texts` `c44c24d4` (the sentences of an expired
  invoice and of a device answer too large to store, and the gate fix of `jest-fs-tests.txt`), on
  `feat/passkey-wallet-spark-swap-confirm` `c1d4fcc4` (on
  `feat/passkey-wallet-lightning-history-2` `f99956f1`): the Lightning confirmation shows the leaf swap and its limit,
  the Spark session takes the SSP and the operators a local wallet-api names (`sparkLocalSsp`,
  `sparkLocalOperators`). wallet-api gets the operators as `SPARK_LOCAL_OPERATORS`, which `scripts/spark.sh` reads
  from the configuration `spark-init` writes; without it the device refused every receive of the local network
  (`prepareLightningReceive`, `policy`).

One harness-side patch, applied to a copy at image build and in no product branch:

- `patches/wallet-api-loc-spark-on.patch`: `spark`, `destinationCheck` and `paymentConfirmation` on in wallet-api's
  `loc.ts`. Switching Spark on in wallet-api is the owner's own configuration change; the harness never pushes it.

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
  (`1799180000000`) and becomes `1799190000000`, after it, in file name, class name and every reference.
- `0502198a`: `src/spark/bolt11.ts`, `src/spark/spark-network.ts`, `test/spark/bolt11.fixtures.ts` were added on both
  sides and stay as integrated. `resolve_receive.py`: the imports of `test/sync/spark.db-spec.ts` keep both.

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
  answers (`clientRequestId`, `fiat`, `{ row, created }`);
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

## Measured

### The project `spark-cases`, twice from a clean state

2026-12-16, one work VM (8 CPU, 16 GiB and 16 GiB of swap, arm64). Each run is `scripts/run.sh --project=spark-cases`
with `E2E_SPARK=1`: `up.sh` on removed volumes, the project, `down.sh`. The commits of "What is integrated", the DFX
API from DFXswiss/backend `ae7460d5` (develop), front-api `bcad1632` (develop). Both runs on this branch at `4dc8a003`,
one after the other, nothing changed between them.

| Run | Result                                                                                   | `run.sh`    |
| --- | ---------------------------------------------------------------------------------------- | ----------- |
| 1   | 15 of 15 passed (b) passes as "not settled": handed over once, the payee got 0, see why) | 35 min 4 s  |
| 2   | 15 of 15 passed, the same                                                                | 22 min 59 s |

Run 1 built the app image again (the app changed); run 2 reused it. Times in seconds, per step as the `CASE` lines
print them, run 1 / run 2.

| Case and step                                                    | On the screen and in the rows (the same in both runs)                                                                                                                                                               | Run 1                     | Run 2                      |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | -------------------------- |
| Setup: new wallet with its Spark session                         | the desk with the Lightning row; 4 sign requests (operator logins)                                                                                                                                                  | 16.3                      | 16.3                       |
| c) Spark address: B's address, A's offer                         | "Amount 4000 sats", fee 0, total 4000                                                                                                                                                                               | 2.0, 2.2                  | 2.0, 2.2                   |
| c) A confirms until the end; B claimed and on the desk           | published; B +4,000, A -4,000                                                                                                                                                                                       | 3.9, 14.2                 | 3.9, 9.6                   |
| a) expired at entry: shown after                                 | no offer; "This invoice has expired. Please ask the recipient for a new one."                                                                                                                                       | 0.1                       | 0.1                        |
| a) expired after the offer: offer, confirmation after the expiry | "Amount 2000 sats Fee 10 sats"; "The payment failed. Nothing was sent. The invoice expired before the payment was sent. ..."; send `failed` / `expired`; Alice 0                                                    | 2.1, 1.9                  | 2.1, 1.9                   |
| a) answer over 512 KiB: offer, confirmation                      | the answer 8,891 bytes sent as 623,304 bytes, wallet-api 413; "The signature of your device for this payment was too large to be stored. ...", not the amount sentence; send `failed` / `answer-too-large`; Alice 0 | 2.1, 1.9                  | 2.1, 1.9                   |
| a) unknown outcome: confirmation with the SSP gone               | "The result of this payment is not known yet. Do not pay it again." and "Check again", no "Try again"                                                                                                               | 1.9                       | 1.9                        |
| a) unknown outcome: SSP back, checked again until known          | "Payment sent"; one send, Alice paid once (2,500)                                                                                                                                                                   | 0.5, 15.0                 | 0.5, 30.1                  |
| a) operator down: offer, confirmation                            | "The exchange with the service provider was interrupted ..."; send `failed` / `swap-interrupted`; Alice 0                                                                                                           | 2.2, 4.9                  | 2.2, 4.9                   |
| a) operator down: operator back; balance; next payment           | the operator listens after 1.5 s; balance whole (143,488 before and after); the next payment published, no claim refused                                                                                            | 1.5, 0.0, 2.1 + 3.9       | 1.5, 0.0, 2.1 + 3.9        |
| d) renewal: P funded, one leaf                                   | 4,096 sats in one leaf                                                                                                                                                                                              | 12.0                      | 7.0                        |
| d) renewal: transfers 1 to 18 (each: offer, sent, claimed)       | published, no swap, no reopening                                                                                                                                                                                    | 4.6 to 6.2 each           | 4.7 to 7.7 each            |
| d) renewal: transfer 19                                          | the SDK renews the leaf (`signFrost`, `zero`) in the send; the device answers it; published; one leaf of 4,096 at the holder                                                                                        | 5.1                       | 5.2                        |
| e) price change: offer of 5.00 CHF, new price stored, confirmed  | "Amount 6896 sats Fee 29 sats"; the price source at -20 %; published; Alice exactly 6,896                                                                                                                           | 2.2, 6.6, 3.9             | 2.2, 21.4, 3.9             |
| e) stale price: offer, source failing until 65 s, confirmed      | "Amount 6896 sats"; published at the confirmed sats; Alice exactly 6,896                                                                                                                                            | 2.2, 47.9, 4.9            | 2.1, 47.8, 3.9             |
| g) swap: funding, offer, confirmation                            | one leaf of 16,384; "Amount 3000 sats Fee 14 sats", "Exchanged first 16384 sats" and the limit sentence; published, Alice 3,000                                                                                     | 7.0, 2.1, 3.9             | 6.9, 2.1, 3.9              |
| g) cap: three receives of 400,000                                | 30 leaves, 18 of 65,536 (the third receive waited for the SSP's pool)                                                                                                                                               | 12.0, 7.1, 67.1           | 12.0, 7.0, 67.2            |
| g) cap: payment of 1,100,000                                     | the cap sentence, no "Confirm and send", no "Try again", send `failed` / `swap-cap`, no sign request, Alice 0                                                                                                       | 1.9                       | 1.9                        |
| f) 0 ms: session; invoice, paid shown; offer, sent               | 4 session sign requests; 19 device answers held 28 / 23 ms in all                                                                                                                                                   | 16.3; 2.0, 9.9; 2.2, 3.9  | 16.3; 2.1, 9.9; 2.1, 4.9   |
| f) 200 ms: session; invoice, paid shown; offer, sent             | 19 answers held 3.8 s in all                                                                                                                                                                                        | 16.2; 2.0, 9.9; 2.1, 6.9  | 16.3; 2.0, 9.9; 2.1, 7.9   |
| f) 800 ms: session; invoice, paid shown; offer, sent             | 19 answers held 15.2 s in all                                                                                                                                                                                       | 16.2; 3.0, 9.9; 2.1, 19.9 | 16.5; 3.0, 14.9; 2.1, 19.9 |
| b) one to two (3,000): invoice, offer, sent; at the payee        | "Fee 14 sats", published; after 90 s the payee got 0 (not settled, see "What is real")                                                                                                                              | 2.2, 2.1, 3.9; 0          | 2.1, 2.1, 3.9; 0           |
| b) two to one (1,000): invoice, offer, sent; at the payee        | "Fee 6 sats", published; after 90 s the payee got 0                                                                                                                                                                 | 2.2, 2.2, 3.9; 0          | 2.2, 2.1, 3.9; 0           |

A send with device latency: a payment of 2,000 sats needed a leaf swap and took 19 device answers (the swap's
`prepareTransfer`, `prepareClaim`, three `signFrost`, a `signMessage`, twelve leaf keys and the package's signature);
"confirm until the end" grew from 3.9 to 4.9 s to 6.9 to 7.9 s at 200 ms and 19.9 s at 800 ms per answer, the delays of
one job adding up. The session (4 operator logins) and the receive did not move with the delay at these sizes.

Refused sign requests (`REFUSED` lines, every device of the run):

| Method            | Job    | Reason             | Run 1 | Run 2 | Where                                             |
| ----------------- | ------ | ------------------ | ----- | ----- | ------------------------------------------------- |
| `prepareTransfer` | `send` | `answer-too-large` | 1     | 1     | answer over 512 KiB: the refusal the case expects |

The wallet-api suites (`scripts/test-wallet-api.sh`) on the integration `da8ea192`, one after the other, each on a
fresh Postgres, after the two runs: types, `test` (3,836 passed, 73 skipped), `test:spark` (560), `test:sync` (3,001,
195 s), `check:architecture` (156), lint and the formatter's check, all exit 0. `check:architecture` had failed in
this sequence before (its migrations found `spark_send_request_renew` that `test:sync` left in the shared database);
it was the harness's shared database, not the product, and a fresh database per suite ends it.

### Earlier measurements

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

Not real in the cases of `spark-cases`, by design of the case:

- The device answer over 512 KiB is the device's real answer with padding added in the browser's network path
  (`inflateNextDeviceAnswer`); wallet-api's 413, the device's refusal and the end of the send are real.
- The device latency is a delay in the browser's network path of the device's answers (`delayDeviceAnswers`); the
  device signs at its own speed.
- The stale price is a price source that fails for over a minute; the changed price is a price the mock answers.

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
- A Lightning address, LNURL (wallet-api does not resolve them), an on-chain deposit to Spark, a cooperative exit.
- Every kind of renewal: the case reaches the kind `zero`, which the device signs; the kinds `refund`, `node` and
  `decrement` were not reached. A Lightning payment the local SSP gives up hands the leaves back
  as they were, so no returned leaf came to be renewed.
- wallet-api in STG and DEV with Spark, and the DFX API of STG or DEV: only the `loc` wallet-api of the harness is on
  the local network, and the DFX API is the harness's own.
- GitHub CI: the runs below are runs on one work VM; the workflow Full-stack E2E does not start the local Spark
  network.
- The switch itself: this run needs `patches/wallet-api-loc-spark-on.patch`. What a deployed wallet-api answers with
  Spark off is the default harness run (the off position, below).
