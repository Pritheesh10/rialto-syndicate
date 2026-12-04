# Rialto Syndicate: Technical specification (advanced)

Part 4 of 9 in the Rialto Syndicate documentation. Start at the project's `README.md` if you're new.

## Hedera services: before and after

| Service | Rialto (before) | Rialto Syndicate (new) | Tier |
|---|---|---|---|
| ATS ERC-3643 / ERC-1643 | Collateral and frozen document | Second issuer; pro-rata unit splits; **ATS redemption as the cash recovery path** | 1 |
| HCS | Opinion before the bid | Opinion at reveal, bound by the commit; gym seed commitment; note-board topic | 1-2 |
| HIP-1215 scheduled calls | One settlement per loan | Settlement **also grades every underwriter**; **self-rescheduling epoch rebalance** | 1 |
| **HTS** | Not used | **NFT notes with a KYC key; HTS USDC as cash**; HTS vault shares in tier 3 | 2-3 |
| **Scheduled transactions (ScheduleCreate / ScheduleSign)** | Not used | **Atomic note-for-cash DvP between agents** | 2 |
| **Hedera Agent Kit** | Not used | **`rialto-underwriter` plugin** | 3 |
| HCS-14 identity, x402 | Not used | Agent profiles; paid memos | 4 |
| Mirror Node | All reads | All reads plus the league table | 1 |

## Architecture

```
                 Borrower                     Underwriter agents (Agent Kit plugin)
                    |                            |  1 commit(hash incl. opinionHash) + 1% deposit
                    | open (escrow ATS bond)     |  2 reveal + plain opinion -> HCS
                    v                            v
        +---------------------- SyndicateMarket ----------------------+
        |  sealed commit/reveal -> uniform-price fill, 40% cap, reserve |
        |  award: pull each lender (skip + refill on failure)           |
        |  books HIP-1215 claim(id); repay/claim -> Scorebook.record    |
        +----+------------+----------------+----------------+----------+
             |            |                |                |
       CommitEscrow   Mandates        NoteRegistry       Scorebook
       1% deposits    (multi-agent)   HTS NFT + KYC key  relative Brier,
       refund/forfeit ComplianceLens  via ComplianceLens weights, caps
                          ^                                 |
                          |                                 v
        SyndicateVault (ERC-20 snapshot shares, first-loss stakes, side pockets)
        resizes mandates each epoch; next epoch booked via HIP-1215

        Note trades: HCS note board -> ScheduleCreate(NFT <-> USDC) -> ScheduleSign -> atomic
```

**New contracts:** `SyndicateMarket`, `CommitEscrow`, `Scorebook`, `SyndicateVault` and `NoteRegistry`. The v1 `RialtoMarket` stays deployed for Arm R.

**Changed:** `Mandates` (one owner, several agents).

**Reused unchanged:** `ComplianceLens`, `CouponPassThrough` (coupons netted pro rata).

---

**Next:** [Threat model, risks and honest limits](05-threat-model.md)
