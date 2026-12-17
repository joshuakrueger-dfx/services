#!/usr/bin/env bash
# agent-resources: cpus=8 memory=16GiB disk=100GiB
# The Spark steps of scripts/up.sh, sourced by it only for a run with E2E_SPARK=1 (the Full-Stack test for
# Lightning in the passkey wallet, spark/README.md). The default run never reads this file.

SPARK_STACK_DIR="$STACK_DIR/spark"

# Waits until a one-shot service ended with exit code 0. Returns 1 when it failed or the time is up.
wait_for_completed() {
  local service="$1" timeout_seconds="${2:-120}" elapsed=0 cid state code
  log_info "Waiting for service '${service}' to complete (timeout ${timeout_seconds}s)..."
  while (( elapsed <= timeout_seconds )); do
    cid="$(compose ps -aq "$service" 2> /dev/null || true)"
    if [[ -n "$cid" ]]; then
      state="$(docker inspect --format '{{.State.Status}}' "$cid" 2> /dev/null || true)"
      if [[ "$state" == "exited" ]]; then
        code="$(docker inspect --format '{{.State.ExitCode}}' "$cid" 2> /dev/null || true)"
        if [[ "$code" == "0" ]]; then
          log_info "Service '${service}' completed."
          return 0
        fi
        log_error "Service '${service}' ended with exit code ${code}. Recent logs:"
        service_logs --tail=50 "$service" || true
        return 1
      fi
    fi
    sleep 2
    elapsed=$((elapsed + 2))
  done
  log_error "Timed out after ${timeout_seconds}s waiting for '${service}' to complete."
  return 1
}

# The images of the Spark network, from pinned public commits (layer cache after the first build).
spark_build_images() {
  if [[ "${E2E_SPARK_SKIP_IMAGE_BUILD:-}" == "1" ]]; then
    log_info "E2E_SPARK_SKIP_IMAGE_BUILD=1 - using the Spark images that exist."
    return 0
  fi
  log_info "Building the images of the local Spark network (spark/scripts/build-images.sh)..."
  bash "$SPARK_STACK_DIR/scripts/build-images.sh"
}

# The fixed regtest keys of breez/spark-sdk's local environment, out of the tools image into the generated
# environment file as E2E_SPARK_<name>. They are public play-money keys; this repository holds none of them.
spark_write_env() { # generated env file
  local tools="${E2E_SPARK_TOOLS_IMAGE:-dfx-e2e-spark-tools:e2e}" keys
  if ! keys="$(docker run --rm --entrypoint cat "$tools" /spark.env)"; then
    log_error "Could not read the network keys from the image ${tools}. Build it with spark/scripts/build-images.sh."
    exit 1
  fi
  printf 'E2E_SPARK=1\n' >> "$1"
  printf '%s\n' "$keys" | grep -E '^[A-Z_]+=' | grep -v '^DATA_SYNC_VERSION=' | sed 's/^/E2E_SPARK_/' >> "$1"
  # bitcoind takes the network's RPC login as an -rpcauth line (user:salt$hmac-sha256), next to the harness's own.
  local user password salt hash
  user="$(printf '%s\n' "$keys" | sed -n 's/^BITCOIND_RPC_USER=//p')"
  password="$(printf '%s\n' "$keys" | sed -n 's/^BITCOIND_RPC_PASSWORD=//p')"
  salt="$(openssl rand -hex 16)"
  hash="$(printf '%s' "$password" | openssl dgst -sha256 -hmac "$salt" -hex | sed 's/^.*= *//')"
  # Single quotes: Compose reads the value as it is, with its `$`.
  printf "E2E_SPARK_BITCOIND_RPCAUTH='%s:%s\$%s'\n" "$user" "$salt" "$hash" >> "$1"
}

# A copy of the wallet-api checkout with the harness-side patch that switches Spark, the destination check and the
# payment confirmation on in its loc configuration. The patch is applied to the copy only: no branch of wallet-api
# carries it (switching Spark on there is the owner's own configuration change). Prints the directory.
spark_wallet_api_context() { # checkout
  spark_patched_context "$1" wallet-api-loc-spark-on.patch
}

# A copy of a checkout (its HEAD) with one patch of spark/patches/ applied, for an image of the Spark run only; the
# checkout and every branch stay as they are. Prints the directory.
spark_patched_context() { # checkout patch-file-name
  local source="$1" patch="$2" target
  target="$(mktemp -d "${TMPDIR:-/tmp}/dfx-e2e-patched.XXXXXX")"
  if git -C "$source" rev-parse --git-dir > /dev/null 2>&1; then
    git -C "$source" archive HEAD | tar -x -C "$target"
  else
    tar -c -C "$source" --exclude=./node_modules --exclude=./dist --exclude=./.git . | tar -x -C "$target"
  fi
  if ! patch -s -p1 -d "$target" < "$SPARK_STACK_DIR/patches/${patch}" >&2; then
    log_error "spark/patches/${patch} does not apply to ${source}."
    exit 1
  fi
  printf '%s\n' "$target"
}

# The wallet `default` of the Spark network's set-up scripts, with the first 100 coinbases of the chain, so the
# miner, the funder and Alice's channel find mature coins at once. Runs before the funding wallet of the tests is
# given its 101 blocks (up.sh); on a chain that already has blocks it changes nothing.
spark_prepare_chain() {
  if ! bitcoin_cli listwallets | grep -q '"default"'; then
    bitcoin_cli -named createwallet wallet_name=default load_on_startup=true > /dev/null
  fi
  if [[ "$(bitcoin_cli getblockcount)" -eq 0 ]]; then
    bitcoin_cli generatetoaddress 100 "$(bitcoin_cli -rpcwallet=default getnewaddress mining bech32)" > /dev/null
  fi
}

# Starts what the network needs before the operators can make their keyshares, and lets them begin: that takes
# minutes and runs while the rest of the stack starts.
spark_start_network() {
  log_info "Starting the local Spark network (databases, configuration, operators, Lightning nodes)..."
  compose up -d --no-deps spark-postgres wallet-spark-db
  for service in spark-postgres wallet-spark-db; do
    if ! wait_for_healthy "$service" 240; then
      log_error "${service} failed to become healthy. Recent logs:"
      service_logs --tail=100 "$service" || true
      exit 1
    fi
  done
  compose up -d --no-deps spark-init spark-migrations-0 spark-migrations-1 spark-migrations-2
  for service in spark-init spark-migrations-0 spark-migrations-1 spark-migrations-2; do
    wait_for_completed "$service" 300 || exit 1
  done
  spark_write_local_operators "$STACK_DIR/.env.generated"
  compose up -d --no-deps spark-miner spark-so-0 spark-so-1 spark-so-2 spark-proxy spark-ldk-ssp spark-ldk-alice
}

# The signing operators of the network, as wallet-api names them to the device (SPARK_LOCAL_OPERATORS, `GET
# /v1/wallet/config` -> sparkLocalOperators): threshold, id, identifier and identity public key of each, read from the
# configuration spark-init wrote for the SDK of wallet-sync. The device signs a claim, a transfer or a receive only
# for exactly these operators; without them it refuses every receive of the local network (`policy`). Written into
# the generated environment file before wallet-api starts.
spark_write_local_operators() { # generated env file
  local container config operators
  container="$(compose ps -aq spark-init | head -n 1)"
  if ! config="$(docker cp "$container:/out/spark-config.json" - | tar -xO)"; then
    log_error "Could not read spark-config.json from spark-init."
    exit 1
  fi
  operators="$(printf '%s' "$config" | node -e '
    let text = "";
    process.stdin.on("data", (chunk) => (text += chunk));
    process.stdin.on("end", () => {
      const config = JSON.parse(text);
      const operators = config.signing_operators.map((operator) => ({
        id: operator.id,
        identifier: operator.identifier,
        identityPublicKey: operator.identity_public_key,
      }));
      process.stdout.write(JSON.stringify({ threshold: config.threshold, operators }));
    });
  ')"
  sed -i '/^E2E_SPARK_LOCAL_OPERATORS=/d' "$1"
  # Single quotes: Compose reads the JSON as it is.
  printf "E2E_SPARK_LOCAL_OPERATORS='%s'\n" "$operators" >> "$1"
  log_info "The operators of the local network for wallet-api: $(printf '%s' "$operators" | head -c 80)..."
}

# Waits until a wallet can be served: the operators hold their keyshares, the SSP's pool is stocked, and Alice's
# channel with the SSP's node carries payments.
spark_wait_ready() {
  local started=$SECONDS
  log_info "Waiting for the operators of the Spark network (they make their keyshares first)..."
  for service in spark-so-0 spark-so-1 spark-so-2; do
    # start_period of the operators' healthcheck (compose.spark.yml): 2400s.
    if ! wait_for_healthy "$service" 2460; then
      log_error "${service} failed to become healthy. Recent logs:"
      service_logs --tail=100 "$service" || true
      exit 1
    fi
  done
  log_info "Starting the SSP, the funder, Alice's channel and her control service..."
  # wallet-lnurl: the domain of the own Lightning addresses in front of wallet-api, which runs by now.
  if ! compose up -d --no-deps spark-sspd spark-lightning spark-funder spark-alice wallet-lnurl; then
    log_error "The SSP of the Spark network did not start. Recent logs:"
    service_logs --tail=100 spark-sspd spark-lightning spark-funder spark-alice || true
    exit 1
  fi
  # start_period of the funder's and of Alice's healthcheck (compose.spark.yml): 30 minutes.
  for service in spark-funder spark-alice; do
    if ! wait_for_healthy "$service" 1860; then
      log_error "${service} failed to become healthy. Recent logs:"
      service_logs --tail=100 "$service" spark-sspd spark-lightning || true
      exit 1
    fi
  done
  log_info "The local Spark network serves wallets (waited $((SECONDS - started))s after the rest of the stack)."
}
