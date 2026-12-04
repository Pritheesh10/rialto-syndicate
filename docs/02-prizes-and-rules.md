# Rialto Syndicate: Prizes, rules and sponsor fit

Part 2 of 9 in the Rialto Syndicate documentation. Start at the project's `README.md` if you're new.

## What the continuity track requires, and what "winning" means here

### 2.1 Rules (from our 4 Dec research notes; confirm on the event page)

| Rule | Source | How this entry meets it |
|---|---|---|
| Build on an existing codebase and document the pre-existing work | ETHGlobal continuity rules | Fork pinned at Rialto's last commit; README has "Before" and "New at Agentic Markets" sections plus a GitHub compare link |
| Project was "built for a previous hackathon, or already exists on Hedera" | Hedera Continuity prize text | Rialto was built at ETHOnline 2026 and is live on Hedera testnet |
| Substantive new work; bug fixes and polish do not count | Hedera | Four new contracts, a new auction design, a scoring ledger, a vault and a measured experiment (sections 6-9) |
| Video of 5 minutes or less about the new work | Hedera | 3:45 video, which also fits ETHGlobal's 2-4 minute rule |
| Extra credit for new Hedera services, traction and a roadmap | Hedera | HTS NFT notes with a KYC key, a recurring HIP-1215 clock, scheduled-transaction DvP, an Agent Kit plugin; an open underwriter league for traction (section 11) |
| AI_USAGE.md | ETHGlobal | Rialto already has one; we extend it |

### 2.2 Three facts to be blunt about

1. **Ownership.** Continuity tracks are designed for teams continuing *their own* project. Hedera's wording ("or already exist on Hedera") is looser, but a fork of another team's winner can still be ruled out or seen as poor form. The fix: **invite the Rialto author to join the team** (best), or at least get written permission. MIT allows the fork legally; judges also look at the spirit.
2. **Collision.** The Rialto author may enter their own Rialto v2 for this track. Ask first, and step aside if so (fallback in section 18).
3. **It cannot win the whole hackathon by itself.** Projects started before kickoff lose finalist and non-continuity partner eligibility. Winning the event overall is the job of the from-scratch entries (Doomsday, Oathbook, Omertà).
4. **Prize format confirmed (event page, 4 Dec):** the prize is "Built on Hedera", $1,000, "only available to Continuity Track participants" and "split evenly between all qualifying projects". **Qualifying is winning:** there is no head-to-head against other continuity entries. (ETHOnline 2026 used one winner; Agentic Markets does not.) The open question is only whether a fork counts as *your* continuity project. Hedera's earlier wording asks teams "to return to something they already built", which makes **Madhav joining the team** the strongest form of G1; written permission alone is weaker (treat that row in section 16 as 40-55%).

## How the base was chosen

| Candidate (event, prize) | Fit to Agentic Markets | Open code and licence | Room for new Hedera work | Verdict |
|---|---|---|---|---|
| **Rialto** (ETHOnline 2026, Hedera Tokenization) | Agents underwrite loans by auction: an agentic credit market | Yes, MIT, 461 tests | Large: no HTS, no scoring, one winner per loan; its roadmap lists partial fills | **Chosen** |
| Facture (ETHOnline 2026, Hedera Tokenization) | Invoice pricing market | No public repo found | Unknown | No code to build on |
| NameGate (ETHOnline 2026, Hedera Tokenization) | Bond with ENS-based KYC; weakly agentic | No public repo found | Medium | No code |
| Carpool (ETHOnline 2026, Hedera x402) | Agents buy finished research | No public repo found | Medium | No code |
| Turnstile (ETHOnline 2026, Hedera x402) | Pay-per-call analysis | Only an unrelated repo with the same name found | Medium | Unclear code |
| OnchainRouter (ETHOnline 2026 finalist) | x402 tool catalogue | Yes, AGPL-3.0 | Low: already uses x402 and HBAR | Hard to show substantively new work |
| AutoVoyage (ETHOnline 2026, Hedera x402) | Travel agent paying per query | Not checked | Low: a consumer app, not a market | Weak fit |
| Forfait (ETHOnline 2026) | Invoice financing; not agentic | Yes, MIT | Medium | No prize won and not agentic |
| Aivy Quorum, YourTurn 2.0 (previous Hedera Continuity winners) | Insurance / bookings | n/a | n/a | Already continuity winners; avoid |
| Hanvil, Scenario Engine (Hedera Open Source) | Tooling, not markets | Yes | Low fit | Wrong theme |
| Uniswap winners (TARE, Otter, ClosingBell) | Uniswap continuity only | Mixed | Not Hedera | Rialto never touched Uniswap, so a Uniswap Continuity claim would not be credible |

## Odds, and the five gates that decide them

The design side is closed as far as two attack passes and one outside review could find. What remains are five gates, all in your hands:

| Gate | What | If it fails |
|---|---|---|
| G1 | Recommended, not required by the written rules: tell the Rialto author, ideally invite them to join, and check they aren't entering their own v2 | If they are entering their own v2, switch to the fallback base (section 18) |
| G2 | A Hedera Discord moderator confirms in writing that this qualifies (screenshot in `docs/`) | Don't submit to this track |
| G3 | Tier 1 is live on testnet with HashScan links in DEPLOYMENTS.md | The entry looks like slides; qualifying odds fall sharply |
| G4 | README "Before / New" plus the compare link, and Rialto's numbers labelled as pre-existing | Judges can't see the new work; risk of being read as polish |
| G5 | Video of 5 minutes or less, about the new work, in our own voice; AI_USAGE.md | Fails the submission rules |

| Scenario | Chance to qualify |
|---|---|
| Hedera confirms on Discord that a credited fork qualifies; G3-G5 pass (author informed or joined) | **85-90%** |
| No Discord answer; credited fork; G3-G5 pass | 60-70%: every written requirement is met, and only the intro line ("a project you have already built") argues against it |
| Hedera says a fork does not qualify | Don't submit; use your own earlier Hedera project instead |


**Rule check against the event page (4 Dec).** The four qualification requirements are: built for a previous hackathon or already exists on Hedera; substantive new work; a README separating before from new; a video of 5 minutes or less. None of them requires the original owner as a contributor, and none says the project must be your own. A credited fork meets all four as written. The only signal the other way is the intro line "Bringing back a project you have already built on Hedera?", so the judges' reading of that line is the one real risk, and a Discord answer removes it.
The remaining 10-15% even in the best case is judging discretion that no design can remove. "100%" isn't honest. This is as close as it gets.

**Prize format:** confirmed as split evenly among all qualifying projects, so these odds are the odds of winning a share.

## Compliance checklist

1. The fork keeps the MIT `LICENSE` and the original copyright line, and the README credits the Rialto author on the first screen.
2. The README has "Before (Rialto, ETHOnline 2026, commit `<hash>`)" and "New at Agentic Markets", plus `github.com/<fork>/compare/<base>...main`.
3. Rialto's numbers (23 loans, 461 tests) are labelled as pre-existing and never claimed as new.
4. Every commit after kickoff (3 Dec 22:30 IST) is timestamped in git.
5. Permission (or the author joining) is saved in `docs/permission.md`, and the Hedera confirmation is screenshotted into `docs/`.
6. AI_USAGE.md is extended for the new work.
7. The video is 3:45, in our own voice, and covers only the new work after the 25-second credit.
8. Only Hedera Continuity is selected as the prize.

## Fallback base, if Rialto is unavailable

**Message to send first:** "We loved Rialto. We'd like to continue it at ETHGlobal Agentic Markets (Hedera Continuity): a sealed syndicated auction, a network-graded scoring ledger and an accuracy-weighted vault. Would you like to join us, or are you OK with us building on it with full credit? If you plan your own v2, we'll step aside."

If the answer is no, or the author is entering:

1. **Forfait** (MIT, Hedera, ATS-based invoice bonds). Apply M1, M3 and M4 to invoice funding, with agents as funders. Its README lists "atomic DvP" as missing, which M5 provides.
2. **OnchainRouter** (AGPL, finalist). The scored-agent idea applied to tool sellers: a Scorebook on answer accuracy, and an x402 price that follows the score.


## ETHGlobal event rules that apply to every entry

| Rule | What it means for the team |
|---|---|
| **Timeline** | Hacking 3 Dec 22:30 IST to **6 Dec 22:30 IST** (no late entries). Finalist live judging Mon 7 Dec: 4-minute demo plus 3-minute Q&A. Closing 10 Dec. |
| **One project per team, one team per person** | This team builds only this project. Don't share members with the other three teams. |
| **Continuity Track** | This entry continues an existing codebase (Rialto). Document what existed before and what is new; only work done during the event is judged. A continuity entry can't take the finalist slot or non-continuity partner prizes. |
| **Version control** | Commit often, with small commits. A huge single commit or a missing history can disqualify. |
| **AI use** | Keep `AI_USAGE.md`: which files and assets AI generated or assisted. Commit spec files, prompts and plans. AI must assist, not build the whole thing; without meaningful human work, the entry can lose partner and finalist eligibility. |
| **Partner prizes** | Pick at most 3 partners at submission. Several tracks from one partner count as one pick. |
| **Video** | 2-4 minutes (rejected otherwise), at least 720p, your own voice. No text-to-speech or AI voice, no speed-up, no phone recording, no music with captions instead of talking. Intro under 20 seconds, at most 4 bullets per slide. |
| **Judging** | Technicality, Originality, Practicality ("could the target audience use it today?"), Usability (UI/UX/DX), WOW. Round 1 is an async read of the video, README and showcase text; roughly the top 20% go to live judging. Partners judge separately. |

---

**Next:** [Design and mechanism](03-design.md)
