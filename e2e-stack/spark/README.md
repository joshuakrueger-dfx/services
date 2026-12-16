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

| Project (`playwright.config.ts`) | Spec                                 | What it is                                                             |
| -------------------------------- | ------------------------------------ | ---------------------------------------------------------------------- |
| `spark`                          | `specs/passkey-wallet-spark.spec.ts` | one wallet through the screens: session, receive, four sends, declined |
| `spark-controls`                 | `specs/spark-controls.spec.ts`       | every control of the error paths, tested on its own                    |
| `spark-latency`                  | `specs/spark-latency.spec.ts`        | the transfer measurement with device latency ("Device latency")        |
| `spark-paths`                    | `specs/spark-paths.spec.ts`          | the paths that need no new app screen ("Paths on the existing screens") |
| `spark-leaves`                   | `specs/spark-leaves.spec.ts`         | the leaves of a wallet against the leaf cap ("Leaves")                 |

All five exist only with `E2E_SPARK=1`, and the `chromium` project ignores their specs. Against a stack that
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

| Station           | What it is                    | Stop (SIGTERM) | Start until it listens | Note                                                         |
| ----------------- | ----------------------------- | -------------- | ---------------------- | ------------------------------------------------------------ |
| `wallet-sync`     | wallet-api's sync service     | 5.1 s          | 0.5 s                  | started again it answers `/health` `ok` or `degraded`        |
| `spark-sspd`      | the Spark service provider    | 0.03 s         | 0.5 s                  | also tested with SIGKILL                                     |
| `spark-ldk-ssp`   | the SSP's Lightning node      | 0.01 s         | 0.5 s                  | Alice's channel carries payments again after 52.6 s          |
| `spark-ldk-alice` | Alice's Lightning node        | 0.01 s         | 0.5 s                  | the channel was usable again at the first read (0.05 s)      |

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

- wallet-api, base DFXswiss develop `f1fe45e9`, eleven heads in this order (`scripts/pins.sh`): `72a0733a`
  (`fix/spark-sync-no-lnurl-server`), `d520905d` (`fix/spark-sync-claim-message-rule`, on the claim signature
  `535cae09`), `7b5c6cf6` (`feat/spark-sync-fiat-rates`), `56ef3b50` (`fix/spark-send-leaf-swap-2`, on the send
  `c1f5043e`, on the destination `8ac546e3`), `90b31acf` (`feat/spark-send-cleanup`), `f51b5504`
  (`test/spark-send-retry-states`), `2c3cc4ba` (`feat/spark-local-network-2`, on the network `46678a78`), `5332deea`
  (`feat/payment-passkey-confirmation-2`), `0502198a` (`feat/spark-receive-paid-balance-fiat`), `a2ca2593`
  (`fix/spark-sync-leaf-cap`, on the answer size `4896d29b`), `c455b8cb` (`feat/spark-payments-contract`). The
  integration's head in the runs below was `f938868f` (a local commit, never pushed).
- packages: `81d7ce1c` (`fix/wallet-spark-claim-rule`), as tarballs of `@dfx.swiss/core`, `react` and `wallet`. This
  is not the end of the package chain (`4aa737cc`, `fix/wallet-spark-send-rate-limit-and-gone`): from `48e64ad` on
  the chain changes what the app calls (the passkey prompt in the click, the binding fee, the payments history), and
  the app of this branch does not build with it. The build stops with `TS2741: Property 'change' is missing in type
  'PaymentConfirmation' but required in type 'PaymentConfirmationControl'`. `81d7ce1c` is the newest commit of the
  chain this app compiles against; the runs below do not cover the six package commits after it. Set
  `PACKAGES_COMMIT` to the end of the chain once the app follows it.
- app: the branch this file is on, which contains the app chain as rebuilt on DFXswiss develop (up to
  `feat/passkey-wallet-spark-local-network-2`, `6cd8516d`): the Spark session takes the SSP of a local Spark network
  from wallet-api's config (`sparkLocalSsp`).

One harness-side patch, applied to a copy at image build and in no product branch:

- `patches/wallet-api-loc-spark-on.patch`: `spark`, `destinationCheck` and `paymentConfirmation` on in wallet-api's
  `loc.ts`. Switching Spark on in wallet-api is the owner's own configuration change; the harness never pushes it.

## Merge conflicts resolved (wallet-api)

`scripts/integrate-wallet-api.sh` merges the heads in order and resolves every conflict by a rule in `wallet-api/`;
a conflict no rule covers stops it. Whoever merges the branches for real can repeat each rule.

- A copy of an integrated commit is dropped, not merged. `fix/spark-sync-claim-message-rule` and
  `fix/spark-sync-leaf-cap` both start with their own copy of the one commit of `fix/spark-sync-no-lnurl-server`
  (`012e8794` and `483a3ffd`, the same patch as `72a0733a` under other commit ids). Merged as they are, each
  conflicts with `72a0733a` in `src/sync/spark/sign-bridge.ts` and its test over lines that do not differ in
  content. The script replays such a branch onto the integrated commit without the copy (`git rebase --onto
  72a0733a <copy> <head>`), as a rebase of the branch after the first merge does; `d520905d` then merges clean.
- Documents (`docs/*`, `README.md`, `CONTRIBUTING.md`) keep the integration's side at `56ef3b50`
  (`docs/spark-spike.md`, `docs/sync-service.md`), `2c3cc4ba` (`README.md`, `docs/sync-service.md`), `5332deea`
  (`CONTRIBUTING.md`, `README.md`), `a2ca2593` (`README.md`) and `c455b8cb` (`README.md`); the incoming branch's
  paragraphs must be re-added by hand by whoever merges second. One of them is checked by a test: the config
  example of `README.md` lacks the switch `paymentConfirmation`, which `test/readme-config-example.spec.ts`
  compares with the code; `adapt_tests.py` adds that line.
- `f51b5504` after `90b31acf` (`resolve_retry_states.py`): `test/sync/spark.db-spec.ts`, where both branches add a
  `describe` at the end of the same block ("the purge of final sends", "a send of every state, asked for again with
  its request id"). Both are kept, one after the other.
- `2c3cc4ba`, code (`resolve_network.py`): `src/spark/spark-network.ts`, `src/addresses/spark-address.ts`,
  `src/spark/spark-destination.ts`, `src/spark/spark.service.ts`, `src/sync/spark/spark-wallets.ts`, and by
  consequence `src/spark/bolt11.ts`, `src/destination/destination.ts`, `src/destination/destination.service.ts`. The
  network branch's module is the one source of the deployment's network; the destination branch's table of input
  networks stays as `SPARK_INPUT_NETWORKS`; readers take the configured network as an argument.
- `2c3cc4ba`, tests (`resolve_network_tests.py`): `test/spark-address.spec.ts`, `test/spark/bolt11.fixtures.ts`,
  `test/spark/spark-destination.spec.ts`, `test/spark/spark-service.spec.ts`, `test/spark/spark.db-spec.ts`. Both
  sides' tests are kept: import lists are joined, the network branch's regtest cases follow the send branch's cases,
  and in `spark.db-spec.ts` the send branch's `describe` is closed before the network branch's regtest test, which
  calls the send branch's store (`createSend` helper, `unsettledSendTo` instead of `hasUnsettledSendTo`).
- `5332deea` (`resolve_union.py`): `jest.sync.config.js`, `src/database/migrations.ts`, `src/spark/spark.dto.ts`,
  `test/schema-safety.spec.ts` and `src/spark/spark.controller.ts` keep both sides (the controller takes the budget
  of the destination check and, after it, the optional confirmation service); in `src/spark/spark.module.ts` the two
  `imports` lists become one with `DestinationModule` and `PaymentConfirmationModule`. The migrations need no
  renumbering any more (`SparkSendRenew` `1799170000000`, `PaymentConfirmation` `1799180000000`).
- `0502198a`: `src/spark/bolt11.ts`, `src/spark/spark-network.ts`, `test/spark/bolt11.fixtures.ts` were added on both
  sides and stay as integrated (the integration's files hold what the branch's hold; the branch's
  `SPARK_NETWORKS` and `sparkNetwork()` are the integration's `SPARK_INPUT_NETWORKS` and the configured network).
  `resolve_receive.py`: the imports of `test/sync/spark.db-spec.ts` keep both (`SPARK_SEND_RETENTION_MS` of the
  cleanup, `toStoredPayment` of this branch).
- `a2ca2593` (`resolve_leaf_cap.py`), the one conflict of substance: the leaf cap meets the claim signature and the
  leaf swap of a send.
  - `src/sync/spark/sign-bridge.ts`: the cap comes first. A signer call over more than 48 leaves is refused before
    anything else of the call runs (no sign request, no claim payload opened); the claim branch's bookkeeping of the
    claim signing payload stays around the bridge call; a refusal of that call is reported to `onRefused`, as the
    cap branch does.
  - `src/sync/spark/spark-wallets.ts`: `sparkErrorCode` knows both errors (`unsupported-package`, the leaf limit);
    the wallet's one pair of proxy signers, which the swap branch keeps for the leaf swap, is built with the cap
    branch's refusal callback; a prepare builds its package through the swap branch's `transferPackage` and then
    applies the cap to the transfer package it returns. The prepare of the leaf swap itself passes the proxy
    signer, so the cap applies to it as well.
  - Tests: `test/spark/spark-http.spec.ts` and `test/sync/spark/spark-wallets.spec.ts` keep both sides' blocks,
    `test/spark/spark-service.spec.ts` both import lists.
- `c455b8cb` (`resolve_payments.py`): the imports of `test/spark/spark-service.spec.ts` keep the integration's list
  with the two names the branch adds (`paymentView`, `PaymentRow`).

After the last merge `wallet-api/adapt_tests.py` moves the tests to the integrated code, in test files only:

- every call of `classifySparkDestination`, `readSparkDestination`, `decodeSparkAddress`, `assertSparkAddress` and
  `new SparkService` that lacks the network gets `'mainnet'`, the network its test was written for
  (`test/destination/destination.spec.ts`, `test/spark-address.spec.ts`, `test/spark/spark-destination.spec.ts`,
  `test/spark/spark-http.spec.ts`, `test/spark/spark-service.spec.ts`);
- `test/destination/destination.spec.ts`: the context names `sparkNetwork`; `test/destination/destination-http.spec.ts`:
  the test module provides `SparkNetworkSetting`;
- `test/spark/spark-destination.spec.ts`, `test/spark/spark-receive.spec.ts`, `test/spark-address.spec.ts`: the table
  of input networks is `SPARK_INPUT_NETWORKS` with its entry `local` for `sparkl` addresses, the function
  `sparkNetwork()` is gone, and the regtest invoice without amount is a real invoice with tagged fields;
- `test/spark/spark-service.spec.ts`: the network branch's send test expects what the send branch's store takes and
  answers (`clientRequestId`, `fiat`, `{ row, created }`);
- `test/spark/spark-http.spec.ts`: the size-limit tests answer a whole send row, and their test module provides
  `DestinationLimiter`, which the controller of the integration takes;
- `test/spark/spark-payment-confirmation.spec.ts`: the controller built by hand gets a budget as its second
  argument;
- `test/spark/spark.db-spec.ts`: the test that takes `SparkSendRenew` away undoes two migrations, because
  `PaymentConfirmation` now follows it;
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

## Measured

### The project `spark` on the rebuilt chain

2026-12-14, one work VM (8 CPU, 16 GiB and 16 GiB of swap, arm64), the commits of "What is integrated", the DFX API
from DFXswiss/backend `fc46d1c9` (develop), front-api `f570e14` (develop). One `scripts/up.sh` with `E2E_SPARK=1`,
then the project four times against that stack. The stations ran below their supervisors in all of them.

| Run | Result                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------- |
| 1   | 7 of 7 passed (2.0 min)                                                                                       |
| 2   | 1 passed, 1 failed, 5 did not run: the receive step asserted Alice's channel balance, which was 3,437 sats off |
| 3   | 7 of 7 passed (1.5 min), with the assertions on Alice's payments instead of her balance                       |
| 4   | 7 of 7 passed (1.9 min), the same spec as run 3                                                               |

Run 2 is a defect of the spec's measure, not of the chain: the wallet showed "Payment received 50000 sats" and its
balance; Alice's channel balance had moved with the fee rate of the channel she funds. The spec has asserted what
her node says about each invoice since ("Controls for the error paths").

| Step                                      | On the screen (the same in runs 1, 3 and 4)                                           | Run 1          | Run 3          | Run 4          |
| ----------------------------------------- | ------------------------------------------------------------------------------------- | -------------- | -------------- | -------------- |
| New wallet, Spark session                 | desk with the Lightning row, 0 sats; 4 sign requests answered                         | 1.5 s, 15.0 s  | 1.5 s, 15.0 s  | 1.6 s, 15.0 s  |
| Receive 50,000 sats: invoice, paid shown  | "Payment received 50000 sats", balance 50000 sats, "CHF 36.26"; Alice paid 50,000     | 1.9 s, 9.9 s   | 1.9 s, 4.9 s   | 1.9 s, 9.9 s   |
| Send to a BOLT11 invoice: offer, sent     | "Amount 10000 sats Fee 42 sats", "Payment sent"; balance 39958                        | 3.9 s, 1.9 s   | 2.9 s, 2.0 s   | 2.9 s, 2.0 s   |
| BIP21 URI with an invoice: offer, sent    | "Amount 7000 sats Fee 30 sats", "Payment sent"; balance 32928                         | 2.9 s, 1.9 s   | 3.9 s, 1.9 s   | 2.9 s, 1.9 s   |
| 5.00 CHF to an invoice without amount     | "Amount 6896 sats, Fee 29 sats, Total 6925 sats", "Price of 1 BTC 72514.31 CHF (time)" | 3.9 s, 2.0 s   | 2.9 s, 1.9 s   | 3.9 s, 1.9 s   |
| Passkey before the payment: setting, sent | `payment-confirmation/begin` 200; "Fee 22 sats", "Payment sent"; balance 20981        | 0.14 s, 1.9 s  | 0.16 s, 1.9 s  | 0.14 s, 1.9 s  |
| Declined passkey: shown after             | "The passkey was not confirmed. Nothing was sent."; no signature posted, Alice got 0  | 0.16 s         | 0.14 s         | 0.15 s         |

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
Lightning node, the SSP, the operators. And one patch of the harness on a copy of DFX's own code: Spark switched on
in wallet-api's `loc.ts`.

Not covered by a green run:

- The unmodified operator, SSP and Lightning node of Breez's hosted network, and the hosted network itself: its
  latency, its fees (the fees measured here are those of this local SSP), its limits and its failures.
- Mainnet, real money, a real channel partner; Alice is one node with one channel of 50 BTC of play money.
- A real passkey provider (iCloud Keychain, Google Password Manager, Windows Hello): the device is Chromium's
  virtual authenticator, and the declined passkey is its user verification switched off.
- Lightning between two Spark wallets of the same SSP, a Spark-to-Spark transfer to a Spark address, a Lightning
  address, LNURL (wallet-api does not resolve them), an on-chain deposit to Spark, a cooperative exit.
- The history of Lightning payments on the desk: after the received and the sent payments the desk's History still
  says "No transactions yet." (it lists Bitcoin on-chain transactions); the run records that and asserts nothing
  about a Lightning history.
- Fiat: the amount in fiat and the fiat value of the balance are computed from the price mock's fixed prices
  (CHF 72,514.31 for 1 BTC); a real price source, a stale price and a price change between offer and payment are not
  exercised here.
- Failure paths of a payment: an expired invoice, an expired offer and its renewal, a payment the SSP refuses, a
  send whose outcome stays unknown, the sync service or an operator going away mid-payment.
- wallet-api in STG and DEV with Spark: only the `loc` wallet-api of the harness is on the local network.
- The switch itself: this run needs `patches/wallet-api-loc-spark-on.patch`. What a deployed wallet-api answers with
  Spark off is the default harness run (the off position, below).
