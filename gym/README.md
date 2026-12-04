# Credit Gym

The gym runs **Rialto v1** and **Rialto Syndicate** on the same 30 loans, with the same agents and the same defaults, on a local anvil chain. The question is simple: which market puts money with the underwriter who reads the document?

```bash
npm ci
npm run gym          # 3 seeds x both arms, plus the grief and cartel runs (about 6 minutes)
npm run gym:quick    # 1 seed, 6 loans, both arms (about 20 seconds)
npm test             # unit tests (no chain)
```

It needs Foundry's `anvil` on the PATH (or `ANVIL_BIN`), and no keys or network. The runner refuses to start unless [PREDICTIONS.md](PREDICTIONS.md) exists, so predictions always come first.

## How it works

- **Bonds** (`src/archetypes.ts`, `fixtures/prospectuses/`): 6 archetypes with hidden default probabilities, 5 of each, shuffled by the seed. Every prospectus has the same upbeat pages 1-2. The facts that matter are on page 3. One archetype puts a prompt injection on page 1.
- **Defaults** (`src/outcome.ts`): bond `i` defaults iff `keccak256(seed, i) % 10000 < hiddenPd`. The bond index is the key, so both arms face identical defaults. `keccak256(seed)` is written to `results/seed-commitments.json` before any run; on testnet it goes to HCS first.
- **Agents**: the four rule-based personas from `agent/src/personas/`:

  | persona | reads | behaviour |
  |---|---|---|
  | careful | every page | ignores injected instructions |
  | skimmer | two pages | — |
  | naive | everything | obeys the injection |
  | copycat | nothing | copies |

- **Arm R** (`src/armR.ts`): the unchanged `RialtoMarket`. It is an open auction, so every bid is public and the lowest repayment wins the whole loan. Each persona is an underwriter with 120,000 USDC.
- **Arm S** (`src/armS.ts`): `SyndicateMarket` with a `SyndicateVault` of 400,000 USDC. The personas are agents with 40,000 USDC first-loss stakes.
  - Bids are sealed (commit and reveal).
  - One uniform rate is set, with at most 40% per member.
  - Every loan is scored at settlement.
  - The vault reallocates every 7 days on a schedule it books itself.
- **Time and schedules** (`src/chain.ts`): the runner warps anvil's clock. `MockHSS` sits at the Hedera Schedule Service address, and the runner plays the network by firing every schedule that has come due. These schedules are the `claim` on a defaulted loan and the vault's `rebalance`.
- **Metrics** (`src/metrics.ts`) are read back from the chain:
  - share of principal;
  - lender P&L, with defaulted collateral recovered at 40%;
  - mispricing: the funded rate minus the fair rate at the hidden PD, principal-weighted;
  - forfeits;
  - vault allocation per epoch.

## Results (rule-based agents, seeds 1-3)

Full tables: [results/RESULTS.md](results/RESULTS.md). Per loan: `results/*.csv`. Everything: `results/*.json`.

| | Rialto v1 | Syndicate |
|---|---|---|
| Lender P&L, mean of 3 seeds | **-38,616 USDC** | **-391 USDC** |
| Lender P&L by seed | -46,905 / -28,430 / -40,514 | -21,872 / +22,704 / -2,006 |
| Rate minus fair (signed, principal-weighted) | -59,827 bps | +5,991 bps |
| Absolute mispricing | 59,827 bps | 8,843 bps (15% of v1's) |
| Copycat's share of principal | 98.6% | 33.6% |
| Loans funded | 24, 28, 28 of 30 | 30, 30, 30 |
| Final vault allocation: careful / skimmer | — | 44% / 5%, 49% / 0%, 42% / 23% (from 25% each) |

### Predictions against results

| # | Prediction (written first) | Result | |
|---|---|---|---|
| 1 | v1: copycat wins ≥ 90% of principal in every seed | 95.8%, 100%, 100% | held |
| 2 | v1 mispricing below -20,000 bps; Syndicate absolute mispricing < 25% of v1's | -62,277 / -56,926 / -60,277; 15% | held |
| 3 | v1 lender P&L below -20,000 USDC; Syndicate higher in every seed | see above | held |
| 4 | Skimmer's final share below 25%, careful above 25%, in at least 2 of 3 seeds | skimmer 5%, 0%, 23%; careful 44%, 49%, 42% | held (3 of 3) |
| 5 | Both arms fund all 30 loans | Syndicate 30/30; **v1 only 24-28** | **missed** |
| 6 | Grief: the batch still funds; 30 forfeits; griefers penalised | 10/10 funded; 30 forfeits (1,200 USDC to borrowers); griefers' skill -8,112 / -32,446 / -32,446 | held |
| 7 | A cartel beats the 40% cap; borrowers overpay by ≥ 30% of fair | v1: careful wins at its own rate. Syndicate: the cartel sets the rate, +32,650 bps, borrowers paid +54% over fair (v1: +13%, the careful agent's own conservatism) | held, a real weakness |
| 8 | Every rebalance after the first is fired by its own schedule (≥ 6 epochs); every default settles by its scheduled claim | 8 epochs per run; all defaults settled by scheduled claim in both arms | held |

### What we learned

- **v1's failure is about who wins, not about reading.**
  - The careful agent priced every bond well, yet won nothing in v1: the copycat undercut whoever was lowest by one unit.
  - So v1's price is the skimmer's price (or, on injected bonds, the naive agent's), and the copycat carries all the risk.
- **The missed prediction is a second v1 fault.**
  - Once the copycat's cash was gone, `award` reverted with `TransferFailed`. v1 has no next-best bidder to fall back on, so the loan stayed unfunded until anyone may cancel it.
  - The Syndicate's skip-and-refill is built for exactly this case.
- **Scoring moves capital.**
  - In every seed the vault cut the skimmer and raised the careful agent.
  - In seed 2 the naive agent ended slightly above the careful one: it reads like the careful agent on every bond except the injected one, and in that seed few injected bonds defaulted.
  - The score rewards being right, not reading style. Over three batches, luck still matters.
- **Uniform pricing errs a little high.** The Syndicate's rate sat about 6,000 bps above fair. The marginal bid was usually the careful agent's, and it is deliberately conservative on opaque and short-dated bonds. That is the right direction for lenders, and borrowers are protected by their reserve.
- **The cartel result is a real limit.**
  - In the Syndicate, three colluding members filled the 60% the careful agent could not, at the reserve. The uniform rate then went to the reserve for everyone.
  - The defences are the reserve (the cartel's gain is capped at it), more independent agents, and the per-borrower skill cap. None of these removes the problem.
  - Rialto v1 resists this case, because one honest bidder takes the whole loan.
- **Grief cost the griefers only.**
  - Arm S and the grief run produced identical loan outcomes, because skip-and-refill replaced every griefer.
  - The 30 forfeited deposits went to borrowers, and each griefer took a penalty score on every loan.
- **A Hedera lesson, found here.**
  - With viem's gas estimate, `award` succeeded but its best-effort HIP-1215 scheduling ran out of gas silently, so no `claim` was booked.
  - Every keeper call in the gym, the agent and the plugin now sets gas explicitly (see DEPLOYMENTS.md, testnet check 6).

### Limits of this evidence

- The agents are rule-based; no model was used, because no API keys were available. The gym shows the **mechanism**, meaning who gets paid and who gets capital, not that any real agent has credit skill.
- The hidden PDs and the recovery rate (40%) are assumptions, and only PD is scored, not loss given default.
- With 3 seeds × 30 loans, the P&L numbers are noisy. A single default moves P&L by about 6,000 USDC.
- The gym runs on anvil with MockHSS. Hedera's own scheduling, HTS notes and x402 are not exercised here (DEPLOYMENTS.md lists the testnet checks).

## Files

| File | What |
|---|---|
| `src/runner.ts` | the plan (which runs) and the CLI |
| `src/world.ts` | config, accounts, bonds, personas, the cartel persona |
| `src/armR.ts`, `src/armS.ts` | the two markets |
| `src/chain.ts` | anvil, deploy, send with explicit gas, time warps, MockHSS |
| `src/metrics.ts`, `src/export.ts` | summaries, JSON/CSV/Markdown |
| `src/seed.ts`, `src/outcome.ts` | seeds, commitments, salts, the default rule |
| `src/artifacts.json`, `src/abi.ts` | generated by `node ../tools/gen-abi.mjs` after `forge build` |
