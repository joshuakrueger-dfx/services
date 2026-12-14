#!/usr/bin/env bash
# The pinned public sources of the Full-Stack test for Lightning. Sourced by the scripts of this directory.

E2E_SPARK_WORK="${E2E_SPARK_WORK:-${XDG_CACHE_HOME:-$HOME/.cache}/dfx-e2e-spark}"
SPARK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# wallet-api: the base every branch was built on, and the branch heads in merge order (integrate-wallet-api.sh).
WALLET_API_URL="${WALLET_API_URL:-https://github.com/joshuakrueger-dfx/wallet-api.git}"
WALLET_API_UPSTREAM_URL="${WALLET_API_UPSTREAM_URL:-https://github.com/DFXswiss/wallet-api.git}"
WALLET_API_BASE="${WALLET_API_BASE:-f1fe45e9}"
WALLET_API_MERGES="${WALLET_API_MERGES:-72a0733a d520905d 7b5c6cf6 56ef3b50 90b31acf f51b5504 2c3cc4ba 5332deea 0502198a a2ca2593 c455b8cb}"

# packages: the newest commit of the chain the app of this branch compiles against, 81d7ce1c
# (fix/wallet-spark-claim-rule). The end of the chain is 4aa737cc (fix/wallet-spark-send-rate-limit-and-gone); from
# 48e64ad on the chain changes what the app calls (the passkey prompt in the click, the binding fee, the payments
# history), and the app of this branch does not build with it: "TS2741: Property 'change' is missing in type
# 'PaymentConfirmation' but required in type 'PaymentConfirmationControl'" (passkey-desk). Set PACKAGES_COMMIT to
# the end of the chain once the app follows it.
PACKAGES_URL="${PACKAGES_URL:-https://github.com/joshuakrueger-dfx/packages.git}"
PACKAGES_COMMIT="${PACKAGES_COMMIT:-81d7ce1c}"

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
