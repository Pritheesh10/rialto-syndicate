#!/usr/bin/env bash
# Start one Syndicate underwriting agent per persona, each with its own key, Hedera
# account and sealed-bid store, all publishing opinions to the Syndicate HCS topic.
#
#   usage: run-agents.sh [persona ...]        (default: careful skimmer naive)
#   keys:  <PERSONA>_AGENT_KEY and <PERSONA>_ACCOUNT_ID in .env, e.g. CAREFUL_AGENT_KEY, CAREFUL_ACCOUNT_ID
#   logs:  agent/data/<persona>[TAG].log   (TAG=-notes MARKET=0x... runs them on a second market)        stop: kill the printed PIDs (or close the shell)
set -euo pipefail
cd "$(dirname "$0")/../.."
source .env
PERSONAS=("$@"); [ ${#PERSONAS[@]} -eq 0 ] && PERSONAS=(careful skimmer naive)
mkdir -p agent/data
for p in "${PERSONAS[@]}"; do
  P=$(echo "$p" | tr a-z A-Z)
  key_var="${P}_AGENT_KEY"; acct_var="${P}_ACCOUNT_ID"
  key="${!key_var:-}"; acct="${!acct_var:-}"
  [ -n "$key" ] || { echo "skip $p: $key_var is empty"; continue; }
  (cd agent && SYNDICATE_MARKET_ADDRESS="${MARKET:-$SYNDICATE_MARKET_ADDRESS}" PERSONA="$p" AGENT_KEY="$key" AGENT_ACCOUNT_ID="$acct" \
     HCS_TOPIC_ID="${SYNDICATE_OPINION_TOPIC_ID:-}" COMMIT_STORE="./data/commits-$p${TAG:-}.json" \
     AGENT_AMOUNT="${AGENT_AMOUNT:-4000000}" \
     nohup npm run --silent start:syndicate > "data/$p${TAG:-}.log" 2>&1 &
   echo "started $p (pid $!) -> agent/data/$p${TAG:-}.log")
done
