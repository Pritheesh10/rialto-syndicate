#!/usr/bin/env bash
# Create and fund the testnet actors for the phase scripts, from the deployer account.
#
# For each of BORROWER, CAREFUL, SKIMMER, NAIVE whose key is empty in .env:
#   - draw a fresh ECDSA key straight into .env (never printed)
#   - create the Hedera account by sending HBAR to its EVM alias (fund-account.mjs)
#   - record its 0.0.x id from the mirror node
# Then: the deployer (bond admin) grants itself the ATS issuer role and issues bond
# units to the borrower, and DemoCash is minted to every actor (its mint is open).
# The testnet bond is in blacklist mode with internal KYC off, so new accounts are
# eligible holders without being admitted (ComplianceLens.standingOf = Ok).
#
#   usage: setup-actors.sh            env: PRIVATE_KEY, OPERATOR_ACCOUNT_ID, BOND_ADDRESS, CASH_ADDRESS
set -euo pipefail
cd "$(dirname "$0")/../.."
source .env
RPC="$HEDERA_TESTNET_RPC"
MIRROR="${MIRROR_NODE:-https://testnet.mirrornode.hedera.com/api/v1}"
ISSUER_ROLE=0x5eeaf5602c75bf26e73b5206d0bd6ee82f621166255e5fd73cc06bc7bd84a95f

setenv () { python - "$1" "$2" <<'EOF'
import sys, re
k, v = sys.argv[1], sys.argv[2]
s = open('.env', encoding='utf8').read()
if re.search(rf'^{k}=.*$', s, re.M): s = re.sub(rf'^{k}=.*$', f'{k}={v}', s, count=1, flags=re.M)
else: s += f'\n{k}={v}\n'
open('.env', 'w', encoding='utf8').write(s)
EOF
}

declare -A KEYVAR=( [BORROWER]=BORROWER_KEY [CAREFUL]=CAREFUL_AGENT_KEY [SKIMMER]=SKIMMER_AGENT_KEY [NAIVE]=NAIVE_AGENT_KEY )
declare -A IDVAR=( [BORROWER]=BORROWER_ACCOUNT_ID [CAREFUL]=CAREFUL_ACCOUNT_ID [SKIMMER]=SKIMMER_ACCOUNT_ID [NAIVE]=NAIVE_ACCOUNT_ID )
A=${AGENT_HBAR:-60}; declare -A HBAR=( [BORROWER]=60 [CAREFUL]=$A [SKIMMER]=$A [NAIVE]=$A )

for role in BORROWER CAREFUL SKIMMER NAIVE; do
  kv=${KEYVAR[$role]}; iv=${IDVAR[$role]}
  key=$(grep -E "^$kv=" .env | tail -1 | cut -d= -f2- || true)
  if [ -z "$key" ]; then
    key=$(cast wallet new --json | python -c "import sys,json; print(json.load(sys.stdin)[0]['private_key'])")
    setenv "$kv" "$key"
  fi
  addr=$(cast wallet address --private-key "$key")
  [ "$role" = BORROWER ] && setenv BORROWER_ADDRESS "$addr"
  id=$(curl -s "$MIRROR/accounts/$addr" | python -c "import sys,json; print(json.load(sys.stdin).get('account') or '')" 2>/dev/null || true)
  if [ -z "$id" ]; then
    echo "== $role $addr: creating with ${HBAR[$role]} HBAR"
    (cd agent && OPERATOR_ACCOUNT_ID="$OPERATOR_ACCOUNT_ID" PRIVATE_KEY="${PRIVATE_KEY#0x}" node scripts/fund-account.mjs "$addr" "${HBAR[$role]}")
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      sleep 4
      id=$(curl -s "$MIRROR/accounts/$addr" | python -c "import sys,json; print(json.load(sys.stdin).get('account') or '')" 2>/dev/null || true)
      [ -n "$id" ] && break
    done
  fi
  setenv "$iv" "$id"
  echo "$role $addr $id"
done
source .env

D=$(cast wallet address --private-key "$PRIVATE_KEY")
if [ "$(cast call "$BOND_ADDRESS" 'hasRole(bytes32,address)(bool)' $ISSUER_ROLE "$D" --rpc-url "$RPC")" != "true" ]; then
  echo "== grant ATS issuer role to the deployer"
  cast send "$BOND_ADDRESS" "grantRole(bytes32,address)" $ISSUER_ROLE "$D" --gas-limit 800000 --private-key "$PRIVATE_KEY" --rpc-url "$RPC" >/dev/null
fi
UNITS="${BOND_UNITS:-200000000000000000000}"   # 200 units, enough for 20 loans of 10
echo "== issue $UNITS bond units to the borrower $BORROWER_ADDRESS"
cast send "$BOND_ADDRESS" "issue(address,uint256,bytes)" "$BORROWER_ADDRESS" "$UNITS" 0x --gas-limit 2000000 --private-key "$PRIVATE_KEY" --rpc-url "$RPC" >/dev/null
echo "   borrower bond balance: $(cast call "$BOND_ADDRESS" 'balanceOf(address)(uint256)' "$BORROWER_ADDRESS" --rpc-url "$RPC")"

for kv in BORROWER_KEY CAREFUL_AGENT_KEY SKIMMER_AGENT_KEY NAIVE_AGENT_KEY; do
  a=$(cast wallet address --private-key "$(grep -E "^$kv=" .env | tail -1 | cut -d= -f2-)")
  cast send "$CASH_ADDRESS" "mint(address,uint256)" "$a" 1000000000 --private-key "$PRIVATE_KEY" --rpc-url "$RPC" >/dev/null
  echo "   minted 1,000 dUSD to $a"
done
echo "done"
