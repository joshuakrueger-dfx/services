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

## What is integrated

- wallet-api, base DFXswiss develop `952a764b`, in this order: `963788d9` (claim signature, on L0 `3e66b1a7`),
  `517a521e` (S2 documents), `1bc03927` (destination), `b04e23fd` (leaf swap, on send `d8887c3c`), `5e1e738e` (local
  network, on network `8fb82aa3`), `475f3cdf` (payment confirmation), `eca6505f` (receive state and fiat balance),
  `5728f3ad` (sign answers up to 512 KiB).
- packages: `52d1c180` (`feat/wallet-spark-local-network`, the end of the chain), as tarballs of
  `@dfx.swiss/core`, `react` and `wallet`.
- app: the branch this file is on, which contains the whole app chain: the Spark session takes the SSP of a local
  Spark network from wallet-api's config (`sparkLocalSsp`). The runs below were measured on the chain before it was
  rebuilt on a newer develop: runs 1 and 2 with that change as a patch of the harness, runs 3 and 4 with the change
  itself. They have not been repeated on the rebuilt chain.

One harness-side patch, applied to a copy at image build and in no product branch:

- `patches/wallet-api-loc-spark-on.patch`: `spark`, `destinationCheck` and `paymentConfirmation` on in wallet-api's
  `loc.ts`. Switching Spark on in wallet-api is the owner's own configuration change; the harness never pushes it.

## Merge conflicts resolved (wallet-api)

`scripts/integrate-wallet-api.sh` merges the heads in order and resolves every conflict by a rule in `wallet-api/`;
a conflict no rule covers stops it. Whoever merges the branches for real can repeat each rule.

- Documents (`docs/*`, `README.md`, `CONTRIBUTING.md`) keep the integration's side at `b04e23fd`, `5e1e738e`,
  `475f3cdf` and `5728f3ad`; the incoming branch's paragraphs must be re-added by hand by whoever merges second.
- `5e1e738e`, code (`resolve_network.py`): `src/spark/spark-network.ts`, `src/addresses/spark-address.ts`,
  `src/spark/spark-destination.ts`, `src/spark/spark.service.ts`, `src/sync/spark/spark-wallets.ts`, and by
  consequence `src/spark/bolt11.ts`, `src/destination/destination.ts`, `src/destination/destination.service.ts`. The
  network branch's module is the one source of the deployment's network; the destination branch's table of input
  networks stays as `SPARK_INPUT_NETWORKS`; readers take the configured network as an argument.
- `5e1e738e`, tests (`resolve_network_tests.py`): `test/spark-address.spec.ts`, `test/spark/bolt11.fixtures.ts`,
  `test/spark/spark-destination.spec.ts`, `test/spark/spark-service.spec.ts`, `test/spark/spark.db-spec.ts`. Both
  sides' tests are kept: import lists are joined, the network branch's regtest cases follow the send branch's cases,
  and in `spark.db-spec.ts` the send branch's `describe` is closed before the network branch's regtest test, which
  calls the send branch's store (`createSend` helper, `unsettledSendTo` instead of `hasUnsettledSendTo`).
- `475f3cdf` (`resolve_union.py`): `jest.sync.config.js`, `src/database/migrations.ts`, `src/spark/spark.dto.ts`,
  `test/schema-safety.spec.ts` keep both sides; the migration `PaymentConfirmation` is renumbered
  `1799140000000` -> `1799150000000` because `SparkSendRenew` has that number.
- `eca6505f`: `src/spark/bolt11.ts`, `src/spark/spark-network.ts`, `test/spark/bolt11.fixtures.ts` were added on both
  sides and stay as integrated.
- `5728f3ad` (`resolve_answer_size.py`): the imports of `test/spark/spark-service.spec.ts` keep both lists.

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
- `test/spark/spark-http.spec.ts`: the size-limit tests answer a whole send row;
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

The off position on that state is the same as below, measured again: the strictly default `frontend` build fails
with the same import error (the merged `package.json` still pins `@dfx.swiss/core` 1.0.0-beta.6); with
`E2E_PACKAGE_OVERRIDES=1` the stack has 24 containers and none of the Spark network (`up.sh` 1 min 45 s with every
image cached), the unchanged `specs/passkey-wallet*.spec.ts` gave 30 passed and 6 failed in 16.6 minutes (the same 6
of `passkey-wallets.spec.ts`), the five Spark tables hold 0 rows after 27 registered passkeys, the traces of the two
traced cases show no Spark route, and `GET /v1/wallet/spark/state` answers 403.

## The off position

The off position is the harness without `E2E_SPARK=1`: wallet-api built from the checkout as it is (Spark off in
`loc`), no Spark service, the existing specs unchanged.

**The strictly default run cannot be built on `890063eb`.** The app at that commit imports from packages that are
not published: with the committed `package.json` (`@dfx.swiss/core` 1.0.0-beta.6) the `frontend` image fails with
`Attempted import error: 'sparkSendResume' is not exported from '@dfx.swiss/core' (imported as 'sparkSendResume')`.
That is the state of the app branch, not of the harness. Until the package chain is published and pinned, the off
position needs the tarballs too: `E2E_PACKAGE_OVERRIDES=1` joins `compose.package-overrides.yml` and nothing else.

Measured that way (same VM and commits, wallet-api the integration without the `loc` patch):

- `up.sh`: 24 containers, none of the Spark network; 1 min 25 s from the chain's start to a healthy stack (3 min
  17 s with the Spark network); 6 min 16 s in all with the app images rebuilt.
- `specs/passkey-wallet*.spec.ts`, unchanged, in the `chromium` project: 36 tests in 16.9 minutes, 30 passed and 6
  failed. Passed: `passkey-wallet.spec.ts` 20 of 20 (among them "wallet-api runs in the stack and offers Bitcoin
  only", which reads `families: { bitcoin: true, spark: false, evm: false }`), `passkey-wallet-hosted.spec.ts` 6 of
  6, and the 4 setup cases. Failed: all 6 of `passkey-wallets.spec.ts`, each at the list "Wallets" that never
  appears. wallet-api answers `walletManagement: false` in `loc`, in this integration and on DFXswiss develop
  (`91b6f28`) alike; whether the cause is that switch or the newer package tarballs was not analysed, and no Spark
  service or request is involved. The project `spark` does not exist in this run, and `chromium` ignores the
  Lightning spec.
- No request below `/v1/wallet/spark`: after the 30 passed cases (25 registered passkeys) wallet-api's tables
  `spark_session`, `spark_identity_challenge`, `spark_sign_request`, `spark_receive_request` and `spark_send_request`
  hold 0 rows; the Playwright network traces of the registration case and of the unlocked-desk case (`--trace=on`)
  show `/v1/wallet/config`, `portfolio`, `bitcoin`, `addresses`, `register`, `authenticate`, `prices`, `assets` and
  `seed`, and no Spark route; a direct `GET /v1/wallet/spark/state` answers 403. wallet-api, front-api and
  wallet-link keep no request log, so the traces cover those two cases and the tables cover all of them.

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
