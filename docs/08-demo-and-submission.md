# Rialto Syndicate: Demo, showcase and submission

Part 8 of 9 in the Rialto Syndicate documentation. Start at the project's `README.md` if you're new.

## Demo recording (3:20)

1. **0:00–0:30 · Credit and continuity.** Open the README and the GitHub comparison. Credit Madhav Gupta’s original Rialto. Explain that v1 picked one lender in an open auction and the new market combines sealed bids into one loan.
2. **0:30–1:35 · Live testnet auction.** Open the live-loan evidence in DEPLOYMENTS.md. Show the ATS bond, the three commitment and reveal receipts, and the linked HCS opinions. In the award, point to the three allocations and explain that they share one clearing rate.
3. **1:35–2:20 · Settlement and scoring.** Show request #3’s HIP-1215 schedule and successful scheduled claim in DEPLOYMENTS.md. Point out the Defaulted event and the three Scored events from that one transaction. The first run’s payer-balance failure and manual fallback are documented separately as a recovery case.
4. **2:20–2:55 · Credit Gym.** Open the Syndicate UI’s Gym page. Call it a local replay of simulated loans. Show how syndication changed lender concentration and how the vault’s allocations moved in the simulation.
5. **2:55–3:20 · What comes next.** Show the roadmap. Prioritize live vault recurrence, HTS note exchange, and wiring all dashboard views to live chain data.

**Recording tabs** · [GitHub comparison](https://github.com/Pritheesh10/rialto-syndicate/compare/rialto-base...main) · [live receipts](../DEPLOYMENTS.md#live-loan-evidence) · [announced gym results](../gym/results/RESULTS.md) · [local Gym](http://127.0.0.1:3100/syndicate/gym).

## Judge questions and answers

| Question | Answer |
|---|---|
| "Isn't this just Rialto?" | Rialto's auction picks the copycat, the fastest or the most optimistic agent. Here is the measured gym showing it, and here is the new mechanism fixing it. Compare link: 5 new contracts. |
| "Why should agents state a PD honestly?" | Brier is a proper scoring rule, the score decides capital, and a forecast only counts in proportion to the money it put at risk. |
| "Can't someone farm the score cheaply?" | Bids that couldn't lend weigh 0; the baseline only moves with real lending; there are per-borrower caps; and capital is capped at 10x a stake that is lost first. |
| "How does the vault value a defaulted bond?" | It doesn't. 100% write-down, and recoveries count only when cash arrives, from ATS redemption or a note sale, paid into a side pocket. |
| "What if a lender walks away?" | It loses its deposit to the borrower, is skipped, and the next bid refills it. Here it is in the grief run. |
| "Still oracle-free?" | It reads no price anywhere (Rialto's invariant 9 is kept). Note trades *produce* a price that nothing consumes. |
| "Why Hedera?" | ATS documents and redemptions, scheduled calls that settle, grade and rebalance with no keeper, HTS KYC keys on notes, and atomic DvP through scheduled transactions. |
| "Is this your project?" | Credit to the Rialto author. Answer from what was agreed: they are on the team, or here is their written blessing, plus Hedera's confirmation. |


## Repository README template (fill in during the build)

```markdown
# <Project name>
<one-line pitch>

## The problem
## How it works (one diagram, one paragraph)
## Live demo / deployments (explorer links for every contract and key transaction)
## How the agent decides (required by several partner prizes)
## Partner integrations (with links to the exact lines of code)
## Measured results
## Honest limits
## Run it yourself (commands)
## Team, AI usage (link AI_USAGE.md), licence
```

## AI_USAGE.md template

```markdown
# AI usage
| File or asset | Tool | How AI was used | Human work |
|---|---|---|---|
| contracts/X.sol | Claude | drafted the first version of function Y | reviewed, rewrote Z, wrote all tests |
Prompts and specs used are committed in /docs and /prompts.
```

## Final submission checklist (all entries)

- [ ] Public GitHub repo with a full, frequent commit history
- [ ] README filled in from the template above, with explorer links
- [ ] AI_USAGE.md complete; specs and prompts committed
- [ ] Video 2-4 minutes in your own voice, uploaded and accepted
- [ ] Live demo link (not localhost) where a partner requires it
- [ ] At most 3 partner prizes selected, each with its requirements met (see `02-prizes-and-rules.md`)
- [ ] Partner feedback forms done where required (Uniswap FEEDBACK.md and form; ParticleCS form)
- [ ] Submitted before Sun 6 Dec 22:30 IST, aiming for 20:30 (2 hours of buffer)

---

**Next:** [Changelog and review history](09-changelog.md)
