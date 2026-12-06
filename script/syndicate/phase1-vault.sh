#!/usr/bin/env bash
# Phase 1: put a vault to work on testnet and watch its HIP-1215 clock recurse.
#
#   1. deploy a fast-clock vault (FAST_EPOCH_SECONDS, default 180 s) unless FAST_VAULT_ADDRESS is set
#   2. give it HBAR for scheduling, allow the bond
#   3. a depositor deposits; an operator registers agents with first-loss stakes (DemoCash mint is open)
#   4. call rebalance() once by hand: it allocates and books epoch 2 with the network
#   5. watch-rebalance.sh then proves epochs 2, 3, ... ran from the network's own scheduled calls
#
#   usage: phase1-vault.sh [<agent address> ...]   (default: the agents already in the Scorebook)
#   keys:  PRIVATE_KEY (deployer), DEPOSITOR_KEY (defaults to PRIVATE_KEY), OPERATOR_KEY (defaults to PRIVATE_KEY)
set -euo pipefail
cd "$(dirname "$0")/../.."
source .env
RPC="$HEDERA_TESTNET_RPC"
DEP_KEY="${DEPOSITOR_KEY:-$PRIVATE_KEY}"
OP_KEY="${OPERATOR_KEY:-$PRIVATE_KEY}"
DEPOSIT="${DEPOSIT:-20000000000}"   # 20,000 dUSD (6 decimals)
STAKE="${STAKE:-1000000000}"        # 1,000 dUSD first-loss stake per agent
HBAR="${HBAR:-10ether}"
BOND="${BOND_ADDRESS:?BOND_ADDRESS not set}"
send () { cast send "$@" --rpc-url "$RPC" --json | python -c "import sys,json; r=json.load(sys.stdin); print('   tx', r['transactionHash'], 'status', r['status'])"; }

if [ -z "${FAST_VAULT_ADDRESS:-}" ]; then
  echo "== deploying fast-clock vault"
  OUT=$(forge script script/syndicate/DeployFastVault.s.sol:DeployFastVault --rpc-url "$RPC" --broadcast -g 2500 2>&1)
  echo "$OUT" | grep -E "FAST_VAULT|epochLength|Error|error" || true
  FAST_VAULT_ADDRESS=$(echo "$OUT" | grep -o "FAST_VAULT_ADDRESS=0x[0-9a-fA-F]*" | head -1 | cut -d= -f2)
  FAST_VAULT_SHARES_ADDRESS=$(echo "$OUT" | grep -o "FAST_VAULT_SHARES_ADDRESS=0x[0-9a-fA-F]*" | head -1 | cut -d= -f2)
  [ -n "$FAST_VAULT_ADDRESS" ] || { echo "deploy failed"; exit 1; }
  printf "\nFAST_VAULT_ADDRESS=%s\nFAST_VAULT_SHARES_ADDRESS=%s\n" "$FAST_VAULT_ADDRESS" "$FAST_VAULT_SHARES_ADDRESS" >> .env
fi
V="$FAST_VAULT_ADDRESS"
echo "vault $V"

echo "== HBAR for HIP-1215 scheduling ($HBAR)"
send "$V" --value "$HBAR" --private-key "$PRIVATE_KEY"
echo "== allow bond $BOND"
send "$V" "allowAsset(address,bool)" "$BOND" true --private-key "$PRIVATE_KEY"

DEP_ADDR=$(cast wallet address --private-key "$DEP_KEY")
OP_ADDR=$(cast wallet address --private-key "$OP_KEY")
echo "== depositor $DEP_ADDR deposits $DEPOSIT"
send "$CASH_ADDRESS" "mint(address,uint256)" "$DEP_ADDR" "$DEPOSIT" --private-key "$DEP_KEY"
send "$CASH_ADDRESS" "approve(address,uint256)" "$V" "$DEPOSIT" --private-key "$DEP_KEY"
send "$V" "deposit(uint256,address)" "$DEPOSIT" "$DEP_ADDR" --gas-limit 800000 --private-key "$DEP_KEY"

AGENTS=("$@")
if [ ${#AGENTS[@]} -eq 0 ]; then
  mapfile -t AGENTS < <(cast call "$SCOREBOOK_ADDRESS" "members()(address[])" --rpc-url "$RPC" | tr -d '[] ' | tr ',' '\n')
fi
for A in "${AGENTS[@]}"; do
  echo "== register agent $A, stake $STAKE (operator $OP_ADDR)"
  send "$CASH_ADDRESS" "mint(address,uint256)" "$OP_ADDR" "$STAKE" --private-key "$OP_KEY"
  send "$CASH_ADDRESS" "approve(address,uint256)" "$V" "$STAKE" --private-key "$OP_KEY"
  send "$V" "registerAgent(address,uint256)" "$A" "$STAKE" --gas-limit 1500000 --private-key "$OP_KEY"
done

echo "== first rebalance (by hand); it books the next one with the network"
send "$V" "rebalance()" --gas-limit 6000000 --private-key "$OP_KEY"
echo "epoch      $(cast call "$V" 'epoch()(uint256)' --rpc-url "$RPC")"
echo "nextEpoch  $(cast call "$V" 'nextEpoch()(uint64)' --rpc-url "$RPC")"
echo "schedule   $(cast call "$V" 'nextSchedule()(address)' --rpc-url "$RPC")"
echo "nav        $(cast call "$V" 'nav()(uint256)' --rpc-url "$RPC")"
echo "now run: script/syndicate/watch-rebalance.sh"
