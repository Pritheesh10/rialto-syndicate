#!/usr/bin/env bash
# Open a syndicated request against an ATS bond. Uses cast, not forge script: anything that
# touches an ATS diamond must (forge simulates locally and the mirror node times out; ARCHITECTURE.md 3.4).
#   usage: open-request.sh <bond> <collateralAmount> <principal> <termSeconds> <reserveBps> <minFillBps>
#   borrower key: BORROWER_KEY. Approve the market for the bond first (this script does it).
set -euo pipefail
source "$(dirname "$0")/../../.env"
BOND="$1"; COLL="$2"; PRINCIPAL="$3"; TERM="$4"; RESERVE="$5"; MINFILL="$6"
WINDOW="${WINDOW:-60}"
DOC="$(cast --format-bytes32-string prospectus)"
cast send "$BOND" "approve(address,uint256)" "$SYNDICATE_MARKET_ADDRESS" "$COLL" \
  --private-key "$BORROWER_KEY" --rpc-url "$HEDERA_TESTNET_RPC"
cast send "$SYNDICATE_MARKET_ADDRESS" \
  "open((address,uint256,address,uint256,uint64,uint64,uint64,uint32,uint16,bytes32,bytes32))" \
  "($BOND,$COLL,$CASH_ADDRESS,$PRINCIPAL,$TERM,$WINDOW,$WINDOW,$RESERVE,$MINFILL,$DOC,0x0000000000000000000000000000000000000000000000000000000000000000)" \
  --gas-limit 1500000 --private-key "$BORROWER_KEY" --rpc-url "$HEDERA_TESTNET_RPC"
echo "requests now: $(cast call "$SYNDICATE_MARKET_ADDRESS" 'requests()(uint256)' --rpc-url "$HEDERA_TESTNET_RPC")"
