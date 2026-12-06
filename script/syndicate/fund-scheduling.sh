#!/usr/bin/env bash
# Give SyndicateMarket and SyndicateVault a little HBAR to pay for HIP-1215 scheduling.
# Nothing depends on the balance: an empty one only means a manual claim()/rebalance().
#   AMOUNT defaults to 5 HBAR each. Hedera's EVM uses 18-decimal "weibars" over JSON-RPC.
set -euo pipefail
source "$(dirname "$0")/../../.env"
AMOUNT="${AMOUNT:-60ether}"   # schedules reserve their gas limit: ~11 HBAR per rebalance (6M), ~15 per claim (8M)
for target in "$SYNDICATE_MARKET_ADDRESS" "$VAULT_ADDRESS"; do
  echo "funding $target with $AMOUNT"
  cast send "$target" --value "$AMOUNT" --private-key "$PRIVATE_KEY" --rpc-url "$HEDERA_TESTNET_RPC"
done
