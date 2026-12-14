# Full-Stack test for Lightning in the passkey wallet (local Spark network)

This is a Full-Stack test, not an E2E test: the real end-to-end run is on mainnet and is released separately.
Everything here runs in one work VM with no contact to any hosted service (no faucet, no Breez or Lightspark
service, no hosted regtest). Nothing in this directory is pushed anywhere; the integration branches are local.

## The chain under test

App screens and the device signer of `@dfx.swiss/wallet` in Chromium (passkey with PRF from Chromium's virtual
authenticator, identity proof, sign policy, send check) -> wallet-api (database only) -> the sync service with its
proxy signers (every signer call is a `spark_sign_request` row the browser answers) -> Breez SDK 0.28.3 -> three local
Spark operators and an SSP -> Lightning -> Alice, a second Lightning node with a channel to the SSP's node.

## Steps (scripts in this directory, in order)

| Script | What it does |
| --- | --- |
| `00_clone.sh` | fetches every public source at its pinned commit |
| `13_integrate.sh` | local integration branch of wallet-api (calls `10_merge_try.sh`, `11_resolve_network.py`, `12_resolve_union.py`) |
| `20_ldk_prepare.sh`, `21_ldk_glue.py` | the Lightning node from public sources |
| `22_stack_images.sh`, `23_stack_up.sh` | images and start of the Spark stack (`stack/make_compose.py`, `stack/patches/`) |
| `30_packages.sh` | tarballs of core, react, wallet from the packages chain head |
| `40_app_prepare.sh`, `41_app_build.sh` | the app with the tarballs and its build |
| `50_wallet_up.sh`, `51_standin_up.sh` | wallet-api, sync service, and the stand-in for front-api and the DFX API |
| `60_run_specs.sh` | the Playwright spec `stack/specs/passkey-wallet-spark.spec.ts` |

## What is integrated

- wallet-api, base DFXswiss develop `952a764b`: `963788d9` (claim signature, on L0 `3e66b1a7`), `517a521e`
  (S2 documents), `1bc03927` (destination), `b04e23fd` (leaf swap, on send `d8887c3c`), `5e1e738e` (local network, on
  network `8fb82aa3`), `475f3cdf` (payment confirmation), `eca6505f` (receive state and fiat balance).
- packages: `52d1c180` (`feat/wallet-spark-local-network`, the end of the chain).
- app: `890063eb` (`feat/passkey-wallet-owner-decisions`).

Local-only additions (in no pushed branch):
- wallet-api `loc.ts`: `spark`, `destinationCheck`, `paymentConfirmation` on. Switching Spark on in `loc.ts` is the
  owner's separate configuration pull request.
- wallet-api: sign answers up to 512 KiB instead of 64 KiB (the product fix `fix/spark-sign-answer-size`, whose first
  version was lost before it was pushed; here as one changed constant, without its tests).
- app: the Spark session takes the SSP of a local Spark network from wallet-api's config
  (`feat/passkey-wallet-spark-local-network`, lost before it was pushed; here the source change in
  `wallet-client.ts` and `passkey-spark.tsx`, without its unit tests).

## Merge conflicts resolved (wallet-api)

- `b04e23fd`: `docs/spark-spike.md`, `docs/sync-service.md` (integration's side kept; the send branch's paragraphs must
  be re-added by hand by whoever merges second).
- `5e1e738e`: `README.md`, `docs/sync-service.md` (integration's side); code in `src/spark/spark-network.ts`,
  `src/addresses/spark-address.ts`, `src/spark/spark-destination.ts`, `src/spark/spark.service.ts`,
  `src/sync/spark/spark-wallets.ts`, and by consequence `src/spark/bolt11.ts`, `src/destination/destination.ts`,
  `src/destination/destination.service.ts` (`11_resolve_network.py`: the network branch's module is the one source of
  the deployment's network; the destination branch's table of input networks stays as `SPARK_INPUT_NETWORKS`; readers
  take the configured network). Five test files in conflict were left on the integration's side and NOT adapted:
  the unit suites of the integration were not run.
- `475f3cdf`: `CONTRIBUTING.md`, `README.md` (integration's side); `jest.sync.config.js`, `src/database/migrations.ts`,
  `src/spark/spark.dto.ts`, `test/schema-safety.spec.ts` (both sides); migration `PaymentConfirmation` renumbered
  `1799140000000` -> `1799150000000` because `SparkSendRenew` has that number.
- `eca6505f`: `src/spark/bolt11.ts`, `src/spark/spark-network.ts` (added on both sides; kept as integrated).

## Patches to public sources, and why

| Component | Source | Patch | Reason |
| --- | --- | --- | --- |
| Lightning node | upstream `lightningdevkit/ldk-server` `8163f4fe` + public `breez/ldk-node` `17f01bb5` | `21_ldk_glue.py`: four protocol fields carried through | breez/spark-sdk pins the fork `breez/ldk-server`, which is not public |
| SSP (`sspd`) | `breez/spark-sdk` `7b612422` | `stack/patches/sspd-silent-payment-proof.patch` (Breez's own commit `ce29ca045`) | SDK 0.28.3 queries that field |
| Operator | `breez/spark` `b54845c6` | `stack/patches/spark-so-query-nodes-unknown-status.patch` | SDK 0.28.3 names a node status this operator does not know |
| Compose | `breez/spark-sdk` `regtest/local/docker-compose.yml` | `stack/make_compose.py` | the Lightning node image is built outside compose |

Not started: the stack's LNURL server, data-sync and mempool explorer.

## What is real, what is not

Real: the app build, Chromium WebAuthn with PRF, wallet-api and its database, the sync service with SDK 0.28.3 and
the proxy signers, three operators, the SSP, two Lightning nodes with a channel, bitcoind.

Not in this run:
- front-api and the DFX API: `stack/front-standin.mjs` forwards `/v1/wallet/*` to wallet-api unchanged and answers the
  five public routes the app shell reads at start (`language`, `fiat`, `country`, `asset`, `setting/infoBanner`).
  The DFX API is a private repository this run could not check out.
- The harness of the app (`e2e-stack/compose.yml`, `scripts/up.sh`): the services ran as processes and containers of
  the work VM, not through the harness's compose project. The spec is written for the harness's fixtures
  (`specs/fixtures/passkey-wallet.ts`) and runs from `e2e-stack/`.
- Prices: no price source ran, so fiat amounts and the fiat value of the balance were not exercised.
- Lightning between two Spark wallets on the same SSP, the unmodified 0.28.3 operator and SSP, mainnet.

## Where this lives

This directory is `e2e-stack/spark/` of the app. The scripts were written and run from `/workspace/fs` of a work VM;
set `FS_DIR` to this directory to run them from a checkout. The spec stays in `spark/stack/specs/` and is copied into
`e2e-stack/specs/` only for a run (`60_run_specs.sh`), so the default harness run and its route-coverage gate do not
pick it up. It is not yet wired into `compose.yml` and `scripts/up.sh`.
