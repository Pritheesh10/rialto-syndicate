# Rialto Syndicate: progress

Handover summary for a new reader: [START-HERE.md](START-HERE.md).

## Current state (4 Dec 2026, local build complete, UI included)

**Everything is built and passing locally, the UI included.** No git was used, there is no `.git` folder, and nothing has been deployed. The UI shows the Credit Gym replay (seed 1, local anvil) and says so on every page, until testnet addresses are set.

| Part | State | Check |
|---|---|---|
| Rialto base | ZIP of commit `61c80e4` in `_base/rialto-61c80e4/` (read-only) and in the working copy | `CHANGES.md`: 11 Rialto files changed, 7 moved into Next.js route groups (same URLs), none removed |
| Contracts M1-M5 + Mandates change | `src/syndicate/*`, `src/Mandates.sol` (agent limits) | `forge test`: 335 tests in 28 suites, all green, Rialto's own suites included (fuzz, invariants, grief with 2/3/4 simultaneous revocations) |
| Agent | sealed commit/reveal flow, 4 personas (rule-based; the model-backed careful agent falls back to rules), atomic salt store, note DvP, x402 memo sales, opinion verifier | 173 tests, `tsc` clean |
| Credit Gym | both arms on local anvil, 3 seeds, plus the grief and cartel runs; results exported | 13 tests; `gym/results/RESULTS.md`, scorecard in `gym/README.md` |
| Agent Kit plugin | `plugin/`: 5 tools on hedera-agent-kit 3.8.2, plus `examples/minimal-agent.ts` | 9 tests, `tsc` clean |
| Deploy scripts | `script/syndicate/DeploySyndicate.s.sol` + 5 cast scripts + `verify-opinions.sh` | deploy test in forge |
| Web data layer | `web/lib/syndicate/` (market, scorebook, vault, notes, gym) | see the UI row |
| Docs | CHANGES.md (generated), SETUP-NEW-MACHINE.md, .env.example, AI_USAGE.md, DEPLOYMENTS.md template, README credit plus "before and new" | |
| **UI pages** | `web/app/(syndicate)/syndicate/`: Desk, loans, loans/[id], league, vault, gym, notes; copper glass design from the user's image; 3D ring gauge (three.js, lazy-loaded) with an SVG fallback; "combination-lock unseal" intro (once per session, Esc/Skip, skipped for reduced motion or no WebGL, replay from the avatar menu). Rialto v1 pages unchanged in `web/app/(rialto)/`. Data: `web/lib/syndicate/replay/` built by `npm run build:replay` | 108 web tests, `tsc` clean, `next build` 45 routes (desk first load 182 kB); every route checked headless at 1440 px and 390 px |

## Credit Gym: headline (predictions written first, in gym/PREDICTIONS.md)

- Lender P&L over 3 seeds: Rialto v1 **-38,616 USDC** on average; Syndicate **-391**.
- Mispricing (rate minus fair): v1 -59,827 bps; Syndicate +5,991 bps (absolute 8,843).
- In v1 the copycat took 98.6% of principal. In the Syndicate the vault moved allocation to the careful agent (42-49% by the end, from 25%), and the skimmer fell to 0-23%.
- 7 of 8 predictions held. **Missed:** "both arms fund all 30 loans". v1 funded only 24-28: once the copycat's cash ran out, `award` reverted and v1 has no fallback bidder. The Syndicate funded 30/30 in every run.
- **Expected weakness, confirmed:** a 3-member cartel bidding at the reserve sets the uniform rate (borrowers paid 54% above the fair rate, against 13% in v1; see gym/README.md). Rialto v1 resists this, because one honest bidder takes the whole loan.

## Blockers and open items (nothing here stops local work)

1. **Testnet behaviour: observed on 6 Dec** (DEPLOYMENTS.md, "Testnet checks, observed on 6 December", has every HashScan link):
   - HIP-1215 rebalance rescheduling itself from inside scheduled calls (fast vault v2, epochs 1→16 and on);
   - a default settled by the market's scheduled `claim` (request #10);
   - HTS notes minted at award and delivered, then sold by ScheduleCreate/ScheduleSign DvP, with repayment going to the buyer;
   - the Credit Gym seeded batch (#4, #8, #9, #10) settling as committed on HCS;
   - x402 memo sales settled by Blocky402.

   Still open: a 10-member `CLAIM_GAS` case on testnet (locally 4.12M of 8M); and on testnet every agent read the one ATS bond identically, so testnet skill is 0 for all (persona separation is shown only in the local gym).
2. **No API keys in this environment.** The careful persona ran rule-based in all gym runs; the model path is unit-tested with a fake model only.
3. **Gas on keeper calls (found by the gym).** viem's gas estimate starves the best-effort scheduling and hook calls without a revert, so explicit limits are set. On Hedera at least 80% of the gas limit is charged, so the limits (agent `AWARD_GAS` 6M, `SETTLE_GAS` 4M; plugin `GAS`) should be tuned against real receipts on testnet.
4. **Eligibility.** Madhav Gupta, Rialto's author, approved this entry on 6 Dec (quoted in README.md; screenshot `docs/images/madhav-permission.jpg`). The Discord question to Hedera about credited forks (sent 4 Dec) got no reply.
5. **UI checked in headless Chrome (6 Dec)**: every page captured and readable; the film's three.js scene rendered on the laptop's NVIDIA GPU; a reduced-motion blur bug was found and fixed. `/syndicate/live` reads the testnet contracts directly; the other pages show the gym replay and carry a "Simulation replay" banner saying so.
6. **npm.** The Agent Kit plugin is packed and installs by URL (`plugin/README.md`); the npm registry publish needs the maintainer's login.

## Next

1. Look at the UI on a real GPU browser (`cd web && npm run dev`, then http://localhost:3100/syndicate). It was only checked headless with SwiftShader, so bloom strength and frame rate on real hardware are unverified.
2. Deploy to testnet (DEPLOYMENTS.md, in order) and work through the six testnet checks, recording each transaction.
3. Wire the UI pages to live chain reads (`web/lib/syndicate/` market, scorebook, vault, notes) when `NEXT_PUBLIC_*` addresses are set, keeping the replay as fallback. Today only the top bar and the Notes live offers react to the addresses.
4. Post the gym seed commitments to HCS, rerun the gym, and record the video (docs/08).

## History

- 4 Dec: base chosen after checking 11 past winners (Rialto: Hedera Tokenization, ETHOnline 2026; MIT; 461 tests). Six faults confirmed (W1-W6). Design M1-M6 plus the Credit Gym in the report.
- v1.1 to v1.3 (4 Dec): three review rounds, fixes F1-F15, leave-one-out baseline; spec frozen.
- 4 Dec: user decision, no git or GitHub until the app is built. Build order in `docs/10-build-order.md`, structure in `docs/11-structure.md`.
- 4 Dec: local build done, as above.
- 4 Dec: UI built from the user's copper glass design: route groups `(rialto)` / `(syndicate)`, 3D gauge, unseal intro, seven syndicate pages on the gym replay; `tools/changes.mjs` now reports route-group moves.
