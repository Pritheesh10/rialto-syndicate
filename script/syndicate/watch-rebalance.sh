#!/usr/bin/env bash
# Watch a vault's HIP-1215 clock: print each epoch as it advances, with the schedule
# that ran it and the next one it booked. A run of epochs advancing with nobody
# calling rebalance() is the proof that the schedule recurses from inside a scheduled call.
#   usage: watch-rebalance.sh [vault] [epochs to watch, default 3]
set -euo pipefail
cd "$(dirname "$0")/../.."
source .env
RPC="$HEDERA_TESTNET_RPC"
V="${1:-${FAST_VAULT_ADDRESS:?set FAST_VAULT_ADDRESS or pass the vault}}"
WANT="${2:-3}"
MIRROR="${MIRROR_NODE:-https://testnet.mirrornode.hedera.com/api/v1}"
start=$(cast call "$V" 'epoch()(uint256)' --rpc-url "$RPC" | cut -d' ' -f1)
last=$start
echo "vault $V, epoch $start; waiting for $WANT network-run epochs"
while [ $((last - start)) -lt "$WANT" ]; do
  sleep 20
  e=$(cast call "$V" 'epoch()(uint256)' --rpc-url "$RPC" | cut -d' ' -f1)
  if [ "$e" != "$last" ]; then
    s=$(cast call "$V" 'nextSchedule()(address)' --rpc-url "$RPC")
    n=$(cast call "$V" 'nextEpoch()(uint64)' --rpc-url "$RPC" | cut -d' ' -f1)
    sid=$(python -c "print('0.0.%d' % int('$s',16))")
    echo "$(date -u +%FT%TZ) epoch $last -> $e; booked next: schedule $sid at $n (https://hashscan.io/testnet/schedule/$sid)"
    last=$e
  fi
done
echo "== recent Rebalanced / RebalanceScheduled contract results"
curl -s "$MIRROR/contracts/$V/results?order=desc&limit=10" | python -c "
import sys,json
for r in json.load(sys.stdin).get('results',[]):
    print(r['timestamp'], r.get('from'), r.get('result'), 'https://hashscan.io/testnet/transaction/'+r['timestamp'])"
