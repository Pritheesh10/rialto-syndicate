#!/usr/bin/env bash
# Create the HTS loan-note collection for one bond. HTS charges an HBAR fee, sent as value.
#   usage: create-note-collection.sh <bond address> "<name>" <symbol>
set -euo pipefail
source "$(dirname "$0")/../../.env"
BOND="$1"; NAME="$2"; SYMBOL="$3"
FEE="${FEE:-30ether}"   # creation fee headroom in HBAR; unused value is not refunded by every relay, keep it modest
cast send "$NOTE_REGISTRY_ADDRESS" "createCollection(address,string,string)" "$BOND" "$NAME" "$SYMBOL" \
  --value "$FEE" --gas-limit 2500000 --private-key "$PRIVATE_KEY" --rpc-url "$HEDERA_TESTNET_RPC"
cast call "$NOTE_REGISTRY_ADDRESS" "collectionOf(address)(address)" "$BOND" --rpc-url "$HEDERA_TESTNET_RPC"
