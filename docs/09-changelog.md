# Rialto Syndicate: Changelog and review history

Part 9 of 9 in the Rialto Syndicate documentation. Start at the project's `README.md` if you're new.

## What changed in v1.1

| # | Hole | Source | Fix (section) |
|---|---|---|---|
| F1 | The stated PD was decoupled from capital at risk: bid an absurd rate, never lend, and still farm skill | Review | Skill weight counts only bids that could have filled (at or under the reserve); unfilled bids weigh 25% (M3) |
| F2 | Defaulted bonds have no price, so vault accounting needed one | Review | 100% write-down at default; recoveries are cash only; first-loss stake is slashed first (M4) |
| F3 | Not revealing was a cheap free option | Review | 1% commit deposit in a separate escrow, forfeited to the borrower (M1) |
| F4 | **One syndicate member could block the whole loan** by revoking its cash allowance after reveal, which makes `award` revert | Second attack pass (missed by the review) | Award skips the failing member, forfeits its deposit and refills from the next bid in line; its mandate is suspended for one epoch (M1) |
| F5 | Late depositors could buy cheap shares just after a write-down, then collect the recovery | Second attack pass | Side pocket: each recovery goes only to shareholders as of the default snapshot (M4) |
| F6 | Sybil bids at extreme PDs could drag the scoring median and hand skill to an attacker's main agent | Second attack pass | Baseline = principal-weighted median PD of the **funded** lenders only, so moving it means lending real money at the clearing rate (M3) |
| F7 | The encrypted opinion couldn't be checked by the contract (bad ciphertext was only catchable off chain) | Second attack pass | Dropped encryption. The commit carries `opinionHash`; the plaintext goes to HCS at reveal and must hash to it. Simpler, and checkable by anyone with Rialto's existing script (M2) |
| F8 | Gym runtime of about 12 hours of live testnet time was a schedule trap | Review | 3-minute loans in staggered batches: about 25 minutes per arm (section 9) |
| F9 | Too much surface for 72 hours | Review | Build in strict tiers. Tier 1 is the whole story; x402, HCS-14 and HTS vault shares move to tier 3-4 (section 14) |
| F10 | Reserve-hugging: an unfilled bid at exactly the reserve still earned 25% weight | Review 2 | Unfilled weight is 25% only if the bid's rate is at most 1.5x the clearing rate, otherwise 0. Farming is now capital-gated, discounted and close to the money; we claim no more than that (M3) |
| F12 | An agent's own forecast moved the yardstick it was graded against (it was part of the funded-lender median) | Review 3 | **Leave-one-out baseline:** each agent is scored against the principal-weighted median PD of the *other* funded lenders. With fewer than 2 others, use the median of all other revealed bids at or under the reserve (M3) |
| F13 | Accurate PD doesn't mean good pricing: rate also depends on recovery (LGD), which no oracle-free system can score | Review 3 | Scorebook scores PD only; realised P&L is shown beside it. The claim is narrowed: "sealing changed the bids, and observed outcomes changed capital allocation, under disclosed scenarios", not "it finds the best real-world underwriter" (sections 9, 15) |
| F14 | 30 synthetic loans are weak evidence about real credit skill | Review 3 | Stated plainly: the gym proves the mechanism responds as designed, not that an agent is a good real-world lender (section 9) |
| F15 | Separate teams | Review 3 | Each of the 4 projects is a separate team (ETHGlobal: one project per team, one team per person). Rialto Syndicate's team must not include members of the other three teams |
| F11 | Several lenders failing in the same `award` call | Review 2 | Skip-and-refill loops until the loan is filled or falls below the minimum fill; a deposit is refunded only after that lender's own transfer succeeds; tested with 3 simultaneous revocations (M1) |

## Sources

- Rialto repo, README, ARCHITECTURE.md, `src/RialtoMarket.sol`, `src/Mandates.sol`: `github.com/Madhav-Gupta-28/Rialto` (read 4 Dec 2026).
- Rialto showcase: `ethglobal.com/showcase/rialto-psod2`.
- Forfait repo: `github.com/firhanaf/forfait`. OnchainRouter repo: `github.com/web3xDev/onchainrouter`.
- Past winners list: `D:\Projects\3-Ideas-and-Research\agentic-markets\Past_Winners_Agentic_Markets_2026-11-27.md`.
- Continuity rules: `D:\Projects\3-Ideas-and-Research\agentic-markets\Continuity_Pick_SkyProof_Cover_2026-12-04.md`.
- Brier score and proper scoring rules: Brier (1950); Gneiting and Raftery (2007). Side-pocket accounting: standard hedge-fund practice for illiquid assets.
