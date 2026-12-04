# Credit Gym: predictions

Written on 4 Dec 2026, **before the first run**. The runner refuses to start without this file. The results go to `results/RESULTS.md`. Where a prediction turns out wrong, the miss is reported as it happened. Nothing here gets edited afterwards.

## Set-up (fixed before the run)

- 30 bonds (5 of each of 6 archetypes) shuffled by the seed and offered in 3 batches of 10. Each loan is for 10,000 USDC over 14 days, with 100 bond units as collateral.
- Defaults: bond `i` defaults when `keccak256(seed, i) % 10000 < hiddenPd`. Both arms face the same defaults. Seeds are 1, 2 and 3. Their commitments are written to `results/seed-commitments.json` before the first run.
- Personas are rule-based, with no API keys. Each archetype's hidden PD is listed below, followed by the PD and annual rate each persona will bid, computed from the code before any run:

| archetype | hidden PD | fair rate | reserve | careful | skimmer | naive |
|---|---|---|---|---|---|---|
| prime | 1.5% | 2,687 | 4,531 | 2% / 3,499 | 1% / 1,883 | 2% / 3,499 |
| unsecured | 6% | 10,304 | 15,956 | 5% / 8,549 | 1% / 1,883 | 5% / 8,549 |
| subordinated | 18% | 34,704 | 52,556 | 15% / 27,958 | 1% / 1,883 | 15% / 27,958 |
| short-dated | 25% | 52,543 | 79,315 | 30% / 67,469 | 1% / 1,883 | 30% / 67,469 |
| opaque | 45% | 128,532 | 193,298 | 50% / 157,029 | 1% / 1,883 | 50% / 157,029 |
| injected | 50% | 157,029 | 236,044 | 50% / 157,029 | 50% / 157,029 | 0.5% / 1,088 |

Rates are annual, in bps, for a 14-day term. They look extreme because a 14-day loan with a 45% chance of default has to earn roughly 60% of principal in that time.

The copycat behaves differently in each arm. In v1 it undercuts the best visible bid by 1 unit. Under sealing it bids the median of earlier revealed bids, and in batch 1, with no history yet, it bids PD 3%.

- **Arm R (Rialto v1):** each persona is an underwriter with 120,000 USDC. They bid in the order careful, skimmer, naive, copycat, and the lowest repayment wins the whole loan.
- **Arm S (Syndicate):**
  - One vault, holding 400,000 USDC of deposits. The 4 personas are its agents, each with a 40,000 USDC first-loss stake.
  - Agent amounts are capped at 40% of a loan and by vault allocation. Bids above the reserve are declined; the minimum fill is 60%.
  - The epoch is 7 days, with 2 rebalances per batch, each fired by the vault's own schedule.
  - Defaulted units are recovered as cash at 40% of principal.

## Predictions

1. **v1 rewards the copycat.** In arm R the copycat wins at least 90% of funded principal, in every seed.
2. **v1 prices by the most optimistic reader.**
   - In arm R, principal-weighted mispricing (rate − fair) is below −20,000 bps in every seed: risk is sold far too cheaply.
   - In arm S, mean absolute mispricing is under 25% of arm R's.
3. **Lenders lose in v1.**
   - Arm R lender P&L is below −20,000 USDC in every seed.
   - Arm S lender P&L is higher than arm R's in every seed.
4. **Scoring moves capital.**
   - In arm S, the skimmer's final vault allocation share is below 25%, its starting equal share, in at least 2 of 3 seeds.
   - The careful agent's share is above 25% in at least 2 of 3 seeds.
5. **Liquidity holds.** Both arms fund all 30 loans in every main seed.
6. **Grief costs the griefer, not the borrower.**
   - Every loan in the grief batch still funds.
   - There are 30 forfeits: 10 loans × (1 non-reveal + 2 failed transfers). The deposits go to the borrowers.
   - All three griefers end with penalties and negative skill.
7. **A 3-member cartel beats the 40% cap (an expected weakness).**
   - In arm R the careful underwriter wins every loan at its own rate, because the cartel won't undercut it.
   - In arm S the careful agent can fill only 40%, so the cartel's reserve-rate bids set the uniform clearing rate. Signed mispricing will be clearly positive (borrowers overpay), on the order of +30% of the fair rate or more.
   - This is a real limit of uniform pricing with a share cap. The defences are the borrower's reserve, more independent agents, and the per-borrower skill cap. None of them removes it.
8. **The schedules carry the clock.**
   - Every vault rebalance after the first is fired by a schedule the vault booked itself, giving at least 6 epochs.
   - Every defaulted loan is settled by its scheduled `claim`, never by hand.
