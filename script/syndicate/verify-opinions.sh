#!/usr/bin/env bash
# Syndicate counterpart of script/verify-reasoning.sh (which stays as Rialto wrote it, for v1 bids).
# For each revealed commitment on a request, finds the HCS message whose bytes hash to the
# opinionHash bound into its commit. Exit 1 if any revealed opinion is missing.
#
#   script/syndicate/verify-opinions.sh 12
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; [ -f .env ] && source .env; set +a
cd agent && npx tsx src/syndicate/verify.ts "${1:?usage: verify-opinions.sh <requestId>}"
