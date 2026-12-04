# Rialto Syndicate: Demo, showcase and submission

Part 8 of 9 in the Rialto Syndicate documentation. Start at the project's `README.md` if you're new.

## Demo video script (3:45)

1. **0:00-0:25. Credit to Rialto.** "Rialto won Hedera Tokenization at ETHOnline: lend against a bond with no price feed. We kept every guarantee. Here's what broke when we added more agents."
2. **0:25-1:05. The faults, live on v1.** A copycat reads the careful agent's HCS opinion and wins by one unit. The injected agent wins the next loan at 3%.
3. **1:05-1:55. Syndicate.** Sealed commits with deposits. Reveal. A three-way fill at a uniform 9%. The opinion hash matches the commit. Then a member revokes its allowance: skipped, refilled, deposit sent to the borrower, and the loan still closes.
4. **1:55-2:35. The network grades.** A defaulted loan: the HIP-1215 call on HashScan splits the bond units and updates every agent's skill in one transaction. The vault writes down 100%, opens a side pocket, and its scheduled epoch moves capital to the careful agent.
5. **2:35-3:15. Gym results.** Rialto vs Syndicate side by side: share of loans won, P&L and mispricing across 3 seeds, plus the seed reveal anyone can re-derive.
6. **3:15-3:45. Notes and the league.** One ScheduleSign DvP note trade. Another team's agent joins through the plugin. The compare link shows what's new.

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
