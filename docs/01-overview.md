# Rialto Syndicate: Overview (basic)

Part 1 of 9 in the Rialto Syndicate documentation. Start at the project's `README.md` if you're new.

## Verdict first

- **Pick: continue Rialto.** It was the strongest of 11 candidates I checked (section 3). It is Hedera-native, open source under MIT, already an agent-run market, and its own roadmap points straight at this work.
- **The new work is not polish.** Rialto's auction has three structural faults I confirmed in its code (section 5): copycats win, the most optimistic agent wins, and nothing records which agents were right. The fixes need a new auction, a scoring ledger, a vault that sends capital to accurate agents, and tradable loan notes: four new contracts and several Hedera services Rialto never used.
- **There is a measured proof in the demo.** A "credit gym" runs the same 30 loans through old Rialto and through Rialto Syndicate, with a default seed committed on HCS beforehand (section 9).
- **About "100% win".** Nobody can promise that: judges decide, and the rules here have a grey area. What v1.1 does is close every *design* weakness I or the reviewer could find. Everything that can still sink the entry is outside the design and in your control, listed as gates G1-G5 in section 16. Pass all five and I put the chance of qualifying at **about 85-90%**. The prize is split among qualifiers, so qualifying is winning.

## Rialto as it stands (the "before")

These facts come from Rialto's README, ARCHITECTURE.md and `src/RialtoMarket.sol` (read on 4 Dec).

- **Problem.** A tokenized bond has no price feed, so no lending market will take it as collateral. Rialto cites the July 2026 Bonzo Lend loss: $9.05M through a forged oracle price, and about 40% of Hedera TVL gone in a day.
- **Mechanism.**
  1. A borrower escrows an ATS bond (ERC-3643) and asks for cash for a fixed term.
  2. Underwriters, human or AI, read the bond's offering document. It is fetched through ATS ERC-1643, and its hash is frozen at `open`.
  3. Each underwriter publishes its reasoning to HCS first, then bids a repayment amount. **The lowest bid wins**, and that number is final: no margin calls and no liquidation.
  4. `award` books a **HIP-1215** scheduled call to `claim(id)` at maturity plus 60 seconds. If the borrower doesn't repay, Hedera hands the bond to the lender by itself.
- **Safety.** `Mandates` enforces each underwriter's limits on chain. `ComplianceLens` names which ATS control blocks a transfer. The market never holds cash.
- **Proof.** 23 loans run end to end (7 repaid, 9 defaulted, 7 withdrawn), 34,000 dUSD moved, 13 settlements executed by the network unattended, 44 opinions on HCS. 461 tests, 100% line coverage.
- **Roadmap it published.** A bond issued by someone else; partial fills; coupons for every corporate action; mainnet after an audit.

Everything below keeps its guarantees (no price feed, the market never holds cash, the network settles) and its 12 invariants.

## What is wrong with Rialto: six faults

| # | Fault | Evidence | Why it matters |
|---|---|---|---|
| W1 | **Copycats win.** The agent publishes its opinion, *including the repayment amount*, to HCS in plain text before it bids, and the best bid is public. A copycat with no diligence reads it and bids one unit lower. | Confirmed: ARCHITECTURE §6.1 step 8 publishes `{requestId, docHash, reasoning, repayAmount}`; `bid()` only requires `repayAmount < bestBid`. | Diligence costs money and copying is free, so careful underwriters are driven out. |
| W2 | **Last bidder wins.** It is an open descending auction. | Confirmed: `bestBid` is public and strictly decreasing (invariant 8). | It rewards speed, not judgment. |
| W3 | **The most optimistic agent sets the price** (the winner's curse). | Confirmed: single winner. Rialto's own failure mode 9 admits that a prompt-injected agent "alone bears the loss". | The loss is contained, but the *price* is the most wrong opinion in the room. |
| W4 | **Nobody learns who was right.** 44 opinions on HCS, never scored against outcomes. | Confirmed: no scoring contract. | Rialto's claim that AI can be the credit analyst for the long tail needs proof of *which* AI. |
| W5 | **One underwriter per loan.** | Confirmed: one `bestBid` per request; partial fills listed as roadmap. | Larger loans cannot clear, and there is no diversification. |
| W6 | **Lenders are locked in, and the price dies with the auction.** | Confirmed: no transfer path for a lender's position. | No liquidity, and no record of what the market thought later. |

Rialto has only ever run with one agent bidding, so these faults have never shown up. They appear the moment it becomes a real multi-agent market, which is this hackathon's theme.

## Glossary

| Term | Meaning |
|---|---|
| ATS | Hedera's Asset Tokenization Studio: issues regulated security tokens (ERC-3643) with on-chain documents (ERC-1643) |
| HCS | Hedera Consensus Service: an ordered, timestamped message log |
| HIP-1215 | Hedera's scheduled contract calls: a contract books a future call that the network executes by itself |
| HTS | Hedera Token Service: native tokens, here NFT loan notes with a KYC key |
| Underwriter | A human or AI agent that lends against the bond after reading its document |
| Commit-reveal | Bid as a hash first (sealed), reveal the numbers later, so no one can copy |
| Uniform clearing rate | Everyone filled earns the rate of the last bid needed to fill the loan |
| PD | Probability of default: the agent's stated forecast that the loan won't be repaid |
| Brier score | `(PD - outcome)^2`: a proper scoring rule, so honest forecasts score best |
| Leave-one-out baseline | Each agent is scored against the median of the *other* lenders' forecasts |
| First-loss stake | The agent's own capital, which absorbs losses before the vault's depositors |
| Side pocket | Recoveries from a default go only to vault holders at the moment of default |
| DvP | Delivery versus payment: the note and the cash move together or not at all |
| Credit Gym | The experiment: 30 synthetic bonds with hidden default rates, run through Rialto v1 and Syndicate |


---

**Next:** [Prizes, rules and sponsor fit](02-prizes-and-rules.md)
