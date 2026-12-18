#!/usr/bin/env bash
# The pinned public sources of the Full-Stack test for Lightning. Sourced by the scripts of this directory.

E2E_SPARK_WORK="${E2E_SPARK_WORK:-${XDG_CACHE_HOME:-$HOME/.cache}/dfx-e2e-spark}"
SPARK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# wallet-api: the base every branch was built on, and the branch heads in merge order (integrate-wallet-api.sh).
WALLET_API_URL="${WALLET_API_URL:-https://github.com/joshuakrueger-dfx/wallet-api.git}"
WALLET_API_UPSTREAM_URL="${WALLET_API_UPSTREAM_URL:-https://github.com/DFXswiss/wallet-api.git}"
WALLET_API_BASE="${WALLET_API_BASE:-f1fe45e9}"
# feat/spark-sync-sign-context (c511d0d2) carries the leaf swap (56ef3b50), the proxy signer rules of
# fix/spark-sync-claim-message-rule (with the commit of fix/spark-sync-no-lnurl-server) and the leaf cap of
# fix/spark-sync-leaf-cap, so none of those is merged on its own. It does not carry the local operators:
# feat/spark-local-operators (57b96881, on feat/spark-local-network-2 2c3cc4ba) is merged here, in the harness only.
# The sign-context chain is taken at fix/spark-sync-package-refunds-no-renewal (12395dd2, on c511d0d2): on c511d0d2
# the proxy signer handed the refunds of a published package to the device as a renewal, and every send ended unknown.
# Scan to pay is the stack on 12395dd2: its docs eb18ed05, feat/spark-scan-to-pay-lnurl 85694776,
# feat/spark-scan-to-pay-lookup-table c3dd2abe and feat/spark-scan-to-pay-send 6b66091d, taken at
# fix/spark-scan-to-pay-host-refusal 9e79a82f (on 6b66091d: a host that is not listed is refused with the reason
# hostNotAllowed and its sentence). Stage 3 is the stack on 9e79a82f: feat/spark-lightning-receive 341cc7bd,
# feat/spark-lightning-history a48bb5a9, feat/spark-sync-fiat-rates-2 730eebf1, feat/spark-portfolio-lightning
# f4345802, feat/spark-lightning-address-storage db4a3ed8, feat/spark-lightning-address-lnurl fd91e001 and
# feat/spark-destination-bip21-lnurl ca221be5, taken at fix/spark-lnurl-lookup-bip21 36bab14f (on ca221be5: the
# lookup reads a BIP-21 URI by its lightning value, as the destination check answers it). The owner decisions of
# 2026-12-17 are two lines on 36bab14f, both merged in the place of 12395dd2, one after the other: c61d93e0 (D2:
# Lightning addresses and LNURL-pay of third-party servers; on d5d802a6, on 6f36b417 D3: a payment link without a BTC
# transfer amount is "not supported") and abe0dfc2 (G1: the labelled on-chain fallback of a BIP-21 URI whose
# lightning= is refused; on fix/spark-swap-kept-plan 0ec75934). The own Lightning address of wallet-api is stopped; the
# official DFX wallet-api Lightning-address pull requests are not integrated. The stack carries ports of
# feat/spark-receive-paid-balance-fiat 0502198a (its 0026677) and feat/spark-payments-contract c455b8cb (its 8cd59c5),
# so those two are no longer merged on their own.
WALLET_API_MERGES="${WALLET_API_MERGES:-7b5c6cf6 c61d93e0 abe0dfc2 90b31acf f51b5504 2c3cc4ba 57b96881 91d45045}"

# packages: fix/wallet-spark-scanned-destination-binding 2c8fde46, on fix/wallet-spark-direct-check-before-swap
# 40a10dff, on integration/lightning-address-official b9716501 (on e9558a4d, dd055b02, 9ebd8a64, 07e473e9, on
# feat/wallet-history-spark-entry 0231f3f3; with DFX packages pull request #363 applied locally): the device fetches the
# DFX invoice itself (D1), also before the leaf swap of a payment link, and the pay request and invoice of a third-party
# server (D2); it pays only the destination it read in the scanned text, binds every send to an input it holds and a
# resumed send to its own record, and never signs a payment it signed before (security reviews A1 to A3).
PACKAGES_URL="${PACKAGES_URL:-https://github.com/joshuakrueger-dfx/packages.git}"
PACKAGES_COMMIT="${PACKAGES_COMMIT:-2c8fde46}"

FRONT_API_URL="${FRONT_API_URL:-https://github.com/DFXswiss/front-api.git}"

# The local Spark network: breez/spark-sdk at the last commit before the public-operator dockerfiles were dropped,
# and the Lightning node from upstream ldk-server with the public breez/ldk-node.
SPARK_SDK_URL="${SPARK_SDK_URL:-https://github.com/breez/spark-sdk.git}"
SPARK_SDK_COMMIT="${SPARK_SDK_COMMIT:-7b61242274e068861d66dc6de7527671e2926cf0}"
# The operators: breez/spark at the commit breez/spark-sdk pins in spark-so.dockerfile at SPARK_SDK_COMMIT.
SPARK_URL="${SPARK_URL:-https://github.com/breez/spark.git}"
SPARK_COMMIT="${SPARK_COMMIT:-b54845c68118197124c53eff5d0fa2db4338e3b5}"
LDK_SERVER_URL="${LDK_SERVER_URL:-https://github.com/lightningdevkit/ldk-server.git}"
LDK_SERVER_COMMIT="${LDK_SERVER_COMMIT:-8163f4fe139368613959bf4f10b19ee6a5b9b4ab}"
LDK_NODE_URL="${LDK_NODE_URL:-https://github.com/breez/ldk-node}"
LDK_NODE_COMMIT="${LDK_NODE_COMMIT:-17f01bb5d244ec330e8b2c947ec8339a99e027a3}"
