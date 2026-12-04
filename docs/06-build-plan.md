# Rialto Syndicate: Build plan

Part 6 of 9 in the Rialto Syndicate documentation. Start at the project's `README.md` if you're new.

## Build plan (72 hours, in strict tiers; F9)

| Tier | Hours | Work | Ship rule |
|---|---|---|---|
| 0 | 0-2 | Message the Rialto author and Hedera Discord; fork at the pinned commit; get the 461 tests green; spike HIP-1215 and the HTS precompile | Gates G1-G2 (section 16) |
| **1** | 2-14 | `SyndicateMarket` (commit/reveal/clear/award with skip-refill/repay/claim) and `CommitEscrow`; port Rialto's invariant suite and add the new ones; grief and fuzz tests | **Never cut** |
| **1** | 14-22 | `Scorebook` with weights, baseline and caps; agent changes (PD, commit, reveal); `verify-reasoning.sh` pointed at commits | **Never cut** |
| **1** | 22-30 | Credit Gym: issuer script, seed commitment, bots, 4 agent types; first seed in both arms | **Never cut** |
| **1** | 30-40 | `SyndicateVault` (ERC-20 snapshot shares, first-loss stake, write-down, side pockets, recurring HIP-1215); `Mandates` multi-agent change; gym seeds 2-3 overnight | **Never cut** |
| 2 | 40-52 | `NoteRegistry` (HTS NFT plus KYC key), ScheduleSign DvP, switch to HTS USDC | Only if tier 1 is green at hour 40 |
| 3 | 52-60 | Agent Kit plugin on npm; league page; HTS vault shares | If time allows |
| 4 | 60-64 | HCS-14 profiles; x402 memos | Optional |
| Close | 64-72 | README before/new plus compare link, DEPLOYMENTS update, AI_USAGE.md, video | **Never cut** |

## Day-1 task checklist

- [ ] Check the Discord thread for Hedera's answer; screenshot it into `docs/reference/`
- [ ] Fork Rialto, pin `rialto-base` at `61c80e4`, run `forge test`: all 243 contract tests green
- [ ] Testnet accounts from portal.hedera.com for every role in doc 7, each funded separately
- [ ] Spike: `hasScheduleCapacity` plus a self-rescheduling call; an HTS NFT created from a contract with a KYC key; HTS USDC `transferFrom` from a contract
- [ ] Contracts lead: SyndicateMarket commit/reveal/clear with CommitEscrow; first invariant tests
- [ ] Gym lead: bond issuer script plus seed commitment posted to HCS
- [ ] Demo lead: README "Before / New" skeleton with the compare link
- [ ] End of day 1: one syndicated loan (3 lenders) awarded on testnet with HashScan links


---

**Next:** [Setup, stack and accounts](07-setup.md)
