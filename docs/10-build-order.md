# Rialto Syndicate: Build order (full app, no git)

Part 10. Replaces the git-based steps in docs 06 and 07. Rule: no git or GitHub anywhere in this project (see `CLAUDE.md`).

Each phase ends with a "done when" check. Don't start the next phase until that check passes, apart from the web UI, which can grow alongside.

## Phase 0: Base and setup
1. Download Rialto commit `61c80e4` as a ZIP (plain HTTP, no clone). Extract a read-only copy to `_base/rialto-61c80e4/` and a working copy to the project root.
2. Check that `lib/` (forge-std etc.) is vendored. If anything is missing, download its release archive. Never use `forge install`.
3. Run `forge build && forge test` (Rialto's contract tests must pass), then `npm i` in `agent/` and `web/`.
4. Write `.env.example`. Real keys go only in `.env`.
5. **You:** testnet accounts from portal.hedera.com, each funded separately: operator, bond issuer, borrower, 4 agents (careful, skimmer, naive, copycat), 2 vault depositors. Also HTS testnet USDC, an Anthropic key, and a key for a cheaper model.
6. Spikes on testnet: HIP-1215 call that reschedules itself (with `hasScheduleCapacity`); HTS NFT with a KYC key created from a contract; HTS USDC `transferFrom` from a contract.

Done when: base tests pass and all three spikes work on testnet.

## Phase 1: Sealed syndicated auction (M1 + M2), core
1. `CommitEscrow`: lock 1% deposit (min 1 USDC), refund, forfeit to borrower.
2. `SyndicateMarket.open`: collateral escrow, reserve rate, minimum fill, 40% share cap, 16-commit cap.
3. `commit`: hash of (id, underwriter, amount, rateBps, pdBps, opinionHash, salt); reserve mandate exposure; take deposit.
4. `reveal`: check the hash; non-reveal leads to forfeit.
5. Clearing: drop bids above the reserve, sort by rate, fill with the 40% cap, uniform clearing rate, pro-rata ties, cancel below the minimum fill.
6. `award`: low-level pull per lender; skip-and-refill **loop**; refund a deposit only after that lender's transfer succeeds; suspend failing members; book the HIP-1215 `claim`.
7. `repay` and `claim` (pro-rata bond units, dust to the largest share; at most 10 members; gas measured with a 2x margin).
8. Tests: unit, fuzz, Rialto's invariants ported, new invariants 1-3, grief tests with 1, 2 and 3 simultaneous revocations.

Done when: tests pass and one 3-lender loan is awarded on testnet (HashScan links in `DEPLOYMENTS.md`).

## Phase 2: Scorebook (M3) + agent changes, core
1. `Scorebook.record`: Brier score, leave-one-out principal-weighted median baseline (with fallback), weights (funded + 0.25 x unfilled, gated by the reserve and the 1.5x clearing-rate limit), penalties (B = 1), per-borrower and per-issuer caps.
2. Called inside `repay` and inside the HIP-1215 `claim`.
3. Agent: output a PD, commit and reveal flow, plain opinion to HCS at reveal.
4. `verify-reasoning` script checks opinions against commits.
5. Tests: reproduce the worked example in doc 03 exactly.

Done when: a defaulted testnet loan updates every agent's skill in the scheduled claim.

## Phase 3: Credit Gym, core
1. `gym/issuer`: 30 ATS bonds in 6 archetypes from a separate issuer account.
2. Seed commitment posted to HCS; default rule `keccak(seed, loanId) mod 10000 < PD`.
3. Borrower bots; the 4 agent types.
4. Runner for Arm R (Rialto v1, unchanged) and Arm S (Syndicate): 3-minute loans in 3 batches.
5. Metrics export (loans won, P&L, mispricing, vault share, forfeits). `gym/PREDICTIONS.md` is written **before** the first run.
6. Grief batch (one revocation, plus three at once) and a 2-agent cartel run.

Done when: seed 1 is done in both arms with results exported.

## Phase 4: Syndicate Vault (M4), core
1. `Mandates` change: one owner, several agent keys.
2. `SyndicateVault`: ERC-20 snapshot shares, deposits, withdrawals at epoch end only, first-loss stake (10x cap), 2% probation, allocation by `max(0, skill + prior)`, 10% performance fee.
3. `rebalance()` that schedules itself via HIP-1215, with a manual fallback.
4. Default: 100% write-down, stake absorbs first, side pocket tied to a snapshot, cash-only recoveries in the order set in doc 03.
5. Tests: invariants 5-6, side-pocket and late-depositor cases.
6. Gym seeds 2 and 3 with the vault on.

Done when: on testnet, a scheduled epoch moves capital toward the careful agent.

## Phase 5: Loan notes (M5)
1. `NoteRegistry`: one HTS NFT collection per bond; market is the KYC key; KYC only through `ComplianceLens`.
2. `repay` and `claim` pay the note's current holder.
3. Switch the cash token to HTS USDC.
4. DvP script: note board on HCS, then ScheduleCreate (NFT one way, USDC the other), then ScheduleSign.

Done when: one atomic note trade is on testnet.

## Phase 6: Web app (grows alongside from phase 1)
Pages: open a request, live auction (commit, reveal, clearing), loan detail, Scorebook / league table (mirror node), vault (deposit, allocations, side pockets), Gym results (Rialto v1 vs Syndicate), note board.

## Phase 7: Agent Kit plugin and league (M6, tier 3)
1. `plugin/rialto-underwriter` with tools `list_open_requests`, `fetch_and_verify_document`, `commit_bid`, `reveal_bid` and `my_scorebook`; an example agent of about 20 lines.
2. HTS vault shares (optional upgrade).

## Phase 8: HCS-14 profiles and x402 memos (tier 4)

## Phase 9: Docs and demo material
1. `CHANGES.md` (before/new without git): produced by a script that compares `_base/` with the working tree and lists new, changed and unchanged files.
2. README "Before / New", with credit to Madhav Gupta on the first screen; `DEPLOYMENTS.md`; `AI_USAGE.md`; video script.
