# Rialto Syndicate

Continuity entry for ETHGlobal Agentic Markets (Hedera Continuity track; hacking 3 Dec 22:30 IST to 6 Dec 22:30 IST). It continues **Rialto** (`github.com/Madhav-Gupta-28/Rialto`, MIT, Hedera Tokenization winner at ETHOnline 2026), an oracle-free lending market where underwriter agents bid against ATS bonds. This is not the user's own project: credit the original author everywhere. The written Hedera requirements don't demand the owner's involvement; a Discord question about credited forks was sent on 4 Dec (awaiting an answer). Telling Madhav is a courtesy and checks he isn't entering his own v2.

- Docs: handover in `START-HERE.md`; start at `README.md`; `docs/01-09` run from basic to advanced; full report (v1.3) in `docs/reports/`; outreach messages in `docs/reference/outreach.md`.
- Stack (inherited): Solidity 0.8.24, Foundry, TypeScript agent (`@hashgraph/sdk`, viem), Next.js 15 web. New: HTS precompile, HIP-1215 recurring schedule, ScheduleCreate/ScheduleSign DvP, Hedera Agent Kit plugin, x402 (Blocky402).

## Hard rule: no git (user's decision, 4 Dec)
- No `git init`, clone, commit, push or any GitHub action in this project, and no `.git` folder. The user decides about git/GitHub after the app is built.
- Rialto's source comes in as a downloaded ZIP of commit `61c80e4`, kept read-only in `_base/` as the "before" reference.
- Avoid tools that use git under the hood: `forge init` only with `--no-git`, never `forge install` (vendor libraries from release archives instead), no git-URL npm dependencies.

## Key decisions
- Rialto's faults fixed: copycats win (opinion and amount public before the bid), the last bidder wins, the most optimistic agent sets the price, no scoring, a single lender per loan, lenders locked in.
- M1: sealed commit-reveal, uniform-price syndicate, at most 40% per underwriter (so at least 3 are needed), up to 10 members, borrower sets a reserve rate and a minimum fill.
- M1 v1.1: 1% commit deposit in CommitEscrow (forfeited to the borrower on non-reveal or a failed award transfer); award skips a failing member and refills from the next bid.
- M2 v1.1: no encryption; the commit binds opinionHash; plain opinion to HCS at reveal.
- M3: Scorebook relative Brier, recorded inside repay or the HIP-1215 claim. Baseline = leave-one-out principal-weighted median PD of the other funded lenders (v1.3); weight = funded + 0.25 x unfilled, 0 above the reserve; non-reveal or failed transfer scores B = 1.
- M4: SyndicateVault (ERC-20 snapshot shares in tier 1) with a 100% write-down at default, cash-only recovery into side pockets, and a first-loss stake (allocation at most 10x the stake); a self-rescheduling HIP-1215 rebalance; per-borrower skill cap (stops insider farming).
- M5: HTS NFT notes per bond collection, with NoteRegistry (not the market) as KYC and supply key, KYC gated by ComplianceLens; atomic DvP via a scheduled transaction.
- Credit Gym: 30 bonds in 6 archetypes, seed committed on HCS, 4 agent types, Rialto v1 vs Syndicate, 3 seeds, predictions stated before the run.
- Never cut M1, M3, the gym or the recurring rebalance.

## Implementation decisions (as built, 4 Dec)
- Both review-2 notes are implemented: award() loops skip-and-refill (pulls into the market in the same tx, then on to the borrower), and unfilled weight is 25% only within 1.5x the clearing rate.
- The commit hash is bound to the market address (`hashOf`). The amount is public at commit. The 40% cap is per member (agent key), so a vault can fund several members.
- Skill cap `pairCap` is per (member, borrower) and per (member, collateral), not per issuer (one issuer in the gym). Coupons are not handled by SyndicateMarket. The vault recovers only by `recover()` cash; there are no note or unit sales inside the vault.
- SyndicateMarket is 24,052 B (limit 24,576), with `via_ir` off so Rialto's bytecode is unchanged. Any addition must stay under the limit.
- **Keeper calls need explicit gas.** Estimation starves the best-effort HSS scheduling and funder hooks (63/64 rule) without reverting. The gym and agent set gas explicitly (agent `AWARD_GAS`/`SETTLE_GAS`; plugin `GAS`).
- Gym: one fresh anvil per run, MockHSS etched at 0x16b (`setCapacity(true)` by hand), notes off (no HTS on anvil), default rule keyed by bond index, so both arms face the same defaults. `gym/PREDICTIONS.md` must exist before the runner will start.
- Plugin: Agent Kit 3.8.2 types. Writes are ContractExecute transactions through `handleTransaction` (AUTONOMOUS or RETURN_BYTES). `@hashgraph/sdk` is pinned to 2.80.0 to match the kit.

## UI (as built, 4 Dec)
- Route groups: `web/app/(rialto)/` holds Rialto's v1 pages unchanged (same URLs); `web/app/(syndicate)/` has its own root layout and `syndicate.css`, so the two never share CSS (moving between them is a full page load).
- Design: dark copper glass from the user's image. Components in `web/components/syndicate/`; 3D in `three/` (lazy-loaded; `geometry.ts` holds pure helpers so tests and the main bundle never import three).
- React is pinned to 19.2.8 (R3F 9 / drei 10 peer range). Do not use drei `<Html>` (unmount error); draw labels in the DOM. Lighting is drei Lightformers only, no HDR downloads.
- Bloom renders on a transparent canvas, so each canvas wrapper has a radial CSS mask (`FEATHER`) to hide the square edge.
- Intro ("combination-lock unseal") hands its canvas to the gauge by FLIP into `[data-gauge-slot]`; the gauge's RingScene mounts with `startAtValue` and `active={done}`. Session flag `rs-intro-seen`; Esc/Skip; skipped for reduced motion or no WebGL.
- framer-motion on any element that has `backdrop-filter` underneath: end with `transitionEnd: {filter: "none", clipPath: "none"}`, or the blur stops working.
- Data is the gym replay and every page says so. Setting `NEXT_PUBLIC_*` only switches the top bar and Notes live offers; the pages still need wiring to the tested reads in `web/lib/syndicate/`.

## Commands
- Contracts: `forge build && forge test` (after a contract change: `node tools/gen-abi.mjs` regenerates every ABI module and `gym/src/artifacts.json`).
- Each of `agent gym plugin web`: `npm ci && npm test && npx tsc --noEmit`.
- Gym: `cd gym && npm run gym` (about 6 min, writes `gym/results/`); `npm run gym:quick` (about 20 s smoke test).
- Agent: `npm start` (Rialto v1), `npm run start:syndicate` (sealed bids), `npm run memo-server` (x402).
- Web: `cd web && npm run dev` (:3100), Syndicate UI at `/syndicate`. `npm run build:replay` rebuilds `web/lib/syndicate/replay/data.json` from `gym/results/` (seed 1).
- `node tools/changes.mjs` regenerates CHANGES.md. `script/syndicate/verify-opinions.sh <id>` checks opinions against HCS.
