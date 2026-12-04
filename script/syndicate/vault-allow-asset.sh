#!/usr/bin/env bash
# Allow a bond as collateral for the vault's lending (the vault admin's only power).
#   usage: vault-allow-asset.sh <bond address>
set -euo pipefail
source "$(dirname "$0")/../../.env"
cast send "$VAULT_ADDRESS" "allowAsset(address,bool)" "$1" true \
  --private-key "$PRIVATE_KEY" --rpc-url "$HEDERA_TESTNET_RPC"
