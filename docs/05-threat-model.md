# Rialto Syndicate: Threat model, risks and honest limits

Part 5 of 9 in the Rialto Syndicate documentation. Start at the project's `README.md` if you're new.

## Threat model for the new design

| # | Attack | Fix |
|---|---|---|
| A1 | Commit, then back out after seeing others' reveals | 1% deposit forfeited to the borrower, plus B = 1 at 25% weight (F3) |
| A2 | Copy a revealed opinion for a later auction on the same bond | Only the summary is public; the full memo is hashed and sold; old opinions go stale |
| A3 | Sybils splitting to get around the 40% cap | Each underwriter must be on the bond's control list (a KYC'd identity); the vault caps exposure per identity |
| A4 | Collusion to raise the clearing rate | The reserve rate caps it; entry is open; the gym has a 2-agent cartel run. This is stated as a limit, not solved |
| A5 | Farm skill on easy loans | Baseline-relative scoring gives easy loans about zero |
| A6 | Insider farming: a borrower's own agent forecasts its own loans | Skill cap per borrower and per issuer; allocation at most 10x stake, which is lost first |
| A7 | Scheduled rebalance fails (no capacity) | Capacity is checked first; permissionless `rebalance()` as fallback |
| A8 | Note sold to an account that can't receive the bond | HTS KYC key, granted only through `ComplianceLens` |
| A9 | DvP leg mismatch | A scheduled transaction executes both legs or neither |
| A10 | Too much claim gas for a large syndicate | At most 10 members and 16 commits; gas measured with a 2x margin |
| A11 | A vault run | Withdrawals only at epoch end, from idle cash |
| A12 | A prompt-injected agent | The mandate bounds it; the share cap stops it setting the price; the Scorebook moves capital away from it |
| A13 | **Revoke the allowance after reveal to block the syndicate** | Skip, refill, forfeit, suspend (F4) |
| A14 | Free skill from bids that could never fill | Bids above the reserve, or above 1.5x the clearing rate, weigh 0; other unfilled bids weigh 25% (F1, F10) |
| A19 | Several lenders revoke their allowances in the same award | The refill loop handles each one in turn; refunds only after success; tested with 3 at once (F11) |
| A15 | Sybil bids at extreme PDs drag the median | Baseline uses funded lenders only, weighted by principal (F6) |
| A16 | Deposit after a write-down, then collect the recovery | Side pocket on a default snapshot (F5) |
| A17 | Overstate or understate a defaulted bond's value | No value is ever stated: 100% write-down and cash-only recovery (F2) |
| A18 | A borrower opens many requests to collect forfeited deposits | Forfeits only come from members who back out themselves; a borrower can't cause a forfeit |

**Rialto's invariants are all kept.** In particular, no function reads a price, `repayAmount` (now the clearing rate) is written once, status changes go one way, and the market holds no cash between transactions.

**New invariants:**

1. Note shares sum to the funded principal.
2. No fill exceeds `maxShareBps`.
3. `CommitEscrow` holds exactly the deposits of requests still Open.
4. Skill changes only inside `record`.
5. Vault NAV = idle cash + outstanding principal of live loans − nothing else. Defaulted collateral is never counted.
6. Each side pocket pays out at most what it received in cash.

---

**Next:** [Build plan](06-build-plan.md)
