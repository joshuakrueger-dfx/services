#!/usr/bin/env bash
# Alice: the second Lightning node of the local Spark stack (it holds a channel with the SSP's node). The counterparty
# of the Full-Stack test: it pays the wallet's invoice and issues the invoices the wallet pays.
#   alice.sh invoice <sats> [description]   -> prints a BOLT11 invoice
#   alice.sh pay <invoice>                  -> pays it, prints the answer
#   alice.sh payments                       -> list of payments (JSON)
#   alice.sh balance                        -> Lightning balance in sats
set -euo pipefail
cd /root/fs/spark-sdk/regtest/local
A="docker compose -f docker-compose.dfx.yml exec -T ldk-alice ldk-server-cli --config /local/ldk-alice.toml --base-url localhost:3536"
case "$1" in
  invoice) $A bolt11-receive "$(( $2 * 1000 ))msat" -d "${3:-full-stack test}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["invoice"])' ;;
  pay) $A bolt11-send "$2" ;;
  payments) $A list-payments ;;
  balance) $A get-balances | python3 -c 'import json,sys; print(json.load(sys.stdin)["total_lightning_balance_sats"])' ;;
  *) echo "unknown command" >&2; exit 2 ;;
esac
