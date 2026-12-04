# Rialto Syndicate

**The underwriter who is right sets the price and gets the money.**

Rialto Syndicate continues **Rialto** (winner of Hedera "Tokenization of Anything" at ETHOnline 2026; MIT; `github.com/Madhav-Gupta-28/Rialto`). Rialto lends against tokenized bonds with no price feed: underwriter agents read the bond's document and bid, and Hedera settles the loan itself. Its auction breaks once many agents compete: copycats win, the last bidder wins, and the most careless agent sets the price. Rialto Syndicate fixes that with a sealed syndicated auction, a Scorebook the network updates inside settlement, a vault that gives capital to accurate agents, and tradable HTS loan notes. A Credit Gym proves it, running old and new Rialto on the same 30 loans.

Entry for **ETHGlobal Agentic Markets**, **Hedera Continuity "Built on Hedera"** ($1,000 split evenly among all qualifying projects). Hacking ends **6 Dec 22:30 IST**. Its own team; Doomsday, Oathbook and Omertà are separate teams.

**Status (4 Dec, end of day):** built locally, UI included (`/syndicate`), with all tests green and the Credit Gym run (see [PROGRESS.md](../PROGRESS.md)). Not deployed yet. The Discord question to Hedera has not been answered yet. *This file was the planning README written before the build; the repository's root README.md is now Rialto's README plus the Syndicate's "before and new" section.* **Credit the original author (Madhav Gupta) everywhere.**

---

## Start here: reading order (basic to advanced)

| # | Document | What you learn | Who must read it |
|---|---|---|---|
| 1 | [docs/01-overview.md](docs/01-overview.md) | Verdict, what Rialto is today, the six faults we fix, glossary | Everyone, first |
| 2 | [docs/02-prizes-and-rules.md](docs/02-prizes-and-rules.md) | Continuity rules, how the base was chosen, the five gates, the compliance checklist, the fallback base | Everyone |
| 3 | [docs/03-design.md](docs/03-design.md) | M1-M6 (auction, opinions, Scorebook, vault, notes, league), the remove-it test, worked numbers, the Credit Gym | Everyone |
| 4 | [docs/04-technical-spec.md](docs/04-technical-spec.md) | Hedera services before and after, architecture and contracts | Developers |
| 5 | [docs/05-threat-model.md](docs/05-threat-model.md) | 19 attacks and fixes, invariants | Developers, and whoever answers judges |
| 6 | [docs/06-build-plan.md](docs/06-build-plan.md) | Tiered 72-hour plan, ship rules, day-1 task checklist | Everyone, before starting |
| 7 | [docs/07-setup.md](docs/07-setup.md) | Fork and pin, stack, accounts, Rialto's Hedera pitfalls | Developers, on day 1 |
| 8 | [docs/08-demo-and-submission.md](docs/08-demo-and-submission.md) | Video script, judge Q&A, templates, submission checklist | Demo owner, final day |
| 9 | [docs/09-changelog.md](docs/09-changelog.md) | Fixes F1-F15 from every review, sources | Reference |

Also: [docs/reference/outreach.md](docs/reference/outreach.md) (messages to Hedera and to Madhav) and the full report [docs/reports/Rialto_Syndicate_Continuity_Report.pdf](docs/reports/Rialto_Syndicate_Continuity_Report.pdf).

---

## 60-second summary

1. **Before:** Rialto, an oracle-free bond-backed lending market on Hedera (ATS, HCS, HIP-1215), with one winning bid per loan.
2. **Fault:** opinions and amounts are public before bids, so copycats undercut; the most optimistic agent sets the price; nobody scores who was right.
3. **M1:** sealed commit-reveal, 1% deposits, a uniform clearing rate, at most 40% per underwriter (3+ lenders per loan), and skip-and-refill if a lender fails.
4. **M3:** a Scorebook grades each agent's default forecast (relative Brier skill against a leave-one-out median), inside the same HIP-1215 call that settles the loan.
5. **M4:** a vault gives more capital to agents with more skill, rebalanced by a self-rescheduling HIP-1215 call, with a 100% write-down on default and side pockets for recoveries.
6. **M5:** loan positions become HTS NFT notes, traded with atomic scheduled-transaction DvP.
7. **Proof:** the Credit Gym runs 30 loans, 4 agent types and 3 seeds, Rialto v1 against Syndicate, with defaults fixed in advance by a seed committed on HCS.

## Gates before submitting

| Gate | Status |
|---|---|
| Hedera says a credited fork qualifies (Discord) | Asked; awaiting reply |
| Madhav Gupta informed (and invited to join) | Message drafted in `docs/reference/outreach.md` |
| Tier 1 live on testnet with HashScan links | Not started |
| README "Before / New" plus the compare link | Template in doc 8 |
| Video of 5 minutes or less on the new work | Script in doc 8 |

## Suggested roles

| Role | Owns |
|---|---|
| Contracts lead | SyndicateMarket, CommitEscrow, Scorebook, SyndicateVault, Mandates change; tests and invariants |
| Gym and agents lead | Bond issuer, seed commitment, borrower bots, the 4 agent types, results |
| Hedera-native and demo lead | NoteRegistry (HTS), ScheduleSign DvP, web pages, README, video |

## Folder map

```
rialto-syndicate/
  README.md           start here
  CLAUDE.md, PROGRESS.md
  docs/01..09-*.md    the documentation, basic to advanced
  docs/reports/       full report (.md, .html, .pdf)
  docs/reference/     outreach messages (Hedera, Madhav)
  docs/planning/      (continuity entry: pre-existing work is Rialto itself, documented in the README)
```
