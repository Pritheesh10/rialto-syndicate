#!/usr/bin/env bash
# Deposit into the vault and register underwriting agents with first-loss stakes.
#   usage: seed-vault.sh <depositAmount> <agentAddress> <stake> [<agentAddress> <stake> ...]
#   depositor key: DEPOSITOR_KEY; operator key (stakes agents): OPERATOR_KEY (defaults to PRIVATE_KEY)
set -euo pipefail
source "$(dirname "$0")/../../.env"
OP="${OPERATOR_KEY:-$PRIVATE_KEY}"
DEP="$1"; shift
cast send "$CASH_ADDRESS" "approve(address,uint256)" "$VAULT_ADDRESS" "$DEP" --private-key "$DEPOSITOR_KEY" --rpc-url "$HEDERA_TESTNET_RPC"
cast send "$VAULT_ADDRESS" "deposit(uint256,address)" "$DEP" "$(cast wallet address --private-key "$DEPOSITOR_KEY")" \
  --private-key "$DEPOSITOR_KEY" --rpc-url "$HEDERA_TESTNET_RPC"
while [ $# -ge 2 ]; do
  AGENT="$1"; STAKE="$2"; shift 2
  cast send "$CASH_ADDRESS" "approve(address,uint256)" "$VAULT_ADDRESS" "$STAKE" --private-key "$OP" --rpc-url "$HEDERA_TESTNET_RPC"
  cast send "$VAULT_ADDRESS" "registerAgent(address,uint256)" "$AGENT" "$STAKE" --private-key "$OP" --rpc-url "$HEDERA_TESTNET_RPC"
done
cast send "$VAULT_ADDRESS" "rebalance()" --gas-limit 6000000 --private-key "$OP" --rpc-url "$HEDERA_TESTNET_RPC" || \
  echo "rebalance not due yet; the scheduled epoch will run it"
