# Credit Gym results

Generated 2026-12-04T11:58:15.818Z by `npm run gym` (324s). Local anvil, rule-based personas (no API keys), MockHSS firing every schedule.

Predictions were written before this run: see [PREDICTIONS.md](../PREDICTIONS.md).

Seed commitments (keccak256 of the seed, fixed before the run):

- seed 1: `0xca42562b4abb2726d47dad990cc224888532cee3b0ea32423df0aaef107f5c45`
- seed 2: `0x18e1742c3b21a170b0af4e40fc78c774146ae0c6548eab00c01bfdb98d522ee6`
- seed 3: `0x3a8288fabdeaf60d84c5aaff984fd59d075edbd3b03dac650a4efa1e8ee9a21c`

| run | arm | seed | funded | defaults | lender P&L (USDC) | mispricing (bps, signed) | abs mispricing | vs fair | forfeits | share of principal | final vault allocation |
|---|---|---|---|---|---|---|---|---|---|---|---|
| main | rialto-v1 | 1 | 24/30 | 8 | -46,905 | -62277 | 62277 | -83% | 0 | copycat 95.83%, skimmer 4.16% |  |
| main | syndicate | 1 | 30/30 | 10 | -21,872 | 5956 | 8789 | +7.4% | 0 | careful 13.33%, copycat 33.33%, naive 18.33%, skimmer 35% | careful 44.36%, skimmer 5.05%, naive 35.98%, copycat 14.58% |
| main | rialto-v1 | 2 | 28/30 | 5 | -28,430 | -56926 | 56926 | -82.3% | 0 | copycat 100% |  |
| main | syndicate | 2 | 30/30 | 6 | 22,704 | 6061 | 8952 | +6.9% | 0 | careful 18.36%, copycat 34.01%, naive 22.44%, skimmer 25.17% | careful 48.83%, skimmer 0%, naive 51.16%, copycat 0% |
| main | rialto-v1 | 3 | 28/30 | 7 | -40,514 | -60277 | 60277 | -82.5% | 0 | copycat 100% |  |
| main | syndicate | 3 | 30/30 | 8 | -2,006 | 5956 | 8789 | +7.4% | 0 | careful 13.33%, copycat 33.33%, naive 18.33%, skimmer 35% | careful 42.47%, skimmer 22.69%, naive 17.44%, copycat 17.38% |
| grief | syndicate | 1 | 30/30 | 10 | -21,872 | 5956 | 8789 | +7.4% | 30 | careful 13.33%, copycat 33.33%, naive 18.33%, skimmer 35% | careful 44.36%, skimmer 5.05%, naive 35.98%, copycat 14.58% |
| cartel | rialto-v1 | 1 | 25/30 | 8 | -17,756 | 7112 | 8753 | +13.2% | 0 | careful 96%, cartel-1 4% |  |
| cartel | syndicate | 1 | 30/30 | 10 | -4,918 | 32650 | 32650 | +54.4% | 0 | careful 40%, cartel-1 20%, cartel-2 20%, cartel-3 20% | careful 25%, cartel-1 25%, cartel-2 25%, cartel-3 25% |

## Means over the main seeds

| arm | lender P&L (USDC) | mispricing (bps) | abs mispricing (bps) | copycat share | careful share |
|---|---|---|---|---|---|
| rialto-v1 | -38,616 | -59827 | 59827 | 98.6% | 0.0% |
| syndicate | -391 | 5991 | 8843 | 33.6% | 15.0% |
