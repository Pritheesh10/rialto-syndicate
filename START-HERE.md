# Start here: Rialto Syndicate handover

Read this first. It says what the project is, how far it has got, how to run it, and what is left to build. Everything else in the folder is linked from here.

> **Status at submission (6 Dec 2026, evening IST).** The sections below describe the 4 December handover and are kept as history. Since then:
>
> - **Live on Hedera testnet, observed:** the self-rescheduling vault (HIP-1215), a scheduled claim settling a default, HTS notes minted and delivered, a note sold by ScheduleCreate/ScheduleSign DvP with repayment going to the buyer, the seeded Credit Gym batch, and an x402 memo sale through Blocky402. Every receipt is in [DEPLOYMENTS.md](DEPLOYMENTS.md#testnet-checks-observed-on-6-december).
> - **UI:** `/syndicate/live` reads all of it from the chain. The other pages replay the Credit Gym and say so.
> - **Docs:** [README.md](README.md) is rewritten in full (before vs new, flowcharts, Hedera services with receipts, screenshots).
> - **Demo film:** the 4:00 film is the `/film` page, with a timed voice-over script in [docs/demo/VOICEOVER.md](docs/demo/VOICEOVER.md).
> - **Original author:** Madhav Gupta approved this entry on 6 Dec (quoted in the README; [screenshot](docs/images/madhav-permission.jpg)).
> - **Still open:** the plugin's npm *registry* publish (it installs by URL today), and a 10-member `CLAIM_GAS` case on testnet (4.12M of 8M locally).

---

## 1. What this is, in one minute

**Rialto Syndicate** is an entry for **ETHGlobal Agentic Markets**, Hedera "Continuity" track (hacking runs **3 Dec 22:30 IST to 6 Dec 22:30 IST**).

It continues **Rialto** by **Madhav Gupta** ([github.com/Madhav-Gupta-28/Rialto](https://github.com/Madhav-Gupta-28/Rialto), MIT, Hedera Tokenization winner at ETHOnline 2026). Rialto is an oracle-free lending market: AI underwriter agents read a tokenized bond's prospectus and bid to lend against it, with no price feed. **This is not our original work; credit Madhav everywhere** (README, video, submission form).

Rialto works with one or two agents but breaks once many compete: copycats win, the last bidder wins, the most optimistic agent sets the price, nobody is scored for being right, each loan has one lender, and lenders are locked in. The Syndicate fixes all six:

| | What it adds | Main files |
|---|---|---|
| M1 | Sealed commit-reveal auction with a 1% deposit, one uniform clearing rate, at most 40% per lender (so 3+ lenders per loan), skip-and-refill if a lender fails | `src/syndicate/SyndicateMarket.sol`, `CommitEscrow.sol` |
| M2 | Each opinion is bound into the commit hash and published to HCS only at reveal, so it can't be copied | `agent/src/syndicate/` |
| M3 | Scorebook: every lender's default forecast is scored (relative Brier skill), recorded on-chain at repay or at the scheduled claim | `src/syndicate/Scorebook.sol` |
| M4 | Skill-weighted vault: depositors' money goes to agents by skill, behind a first-loss stake; rebalances itself every epoch via a HIP-1215 schedule (no keeper); defaults written down 100% into side pockets | `src/syndicate/SyndicateVault.sol`, `SidePockets.sol` |
| M5 | Loan positions as HTS NFT "notes", KYC-gated, tradable by atomic DvP (ScheduleCreate + ScheduleSign) | `src/syndicate/NoteRegistry.sol`, `agent/src/notes.ts` |
| Proof | **Credit Gym**: Rialto v1 vs Syndicate on the same 30 loans, 3 seeds, predictions written before the run | `gym/` |

**Headline result (local chain):** average lender P&L over 3 seeds was **-38,616 USDC on Rialto v1** and **-391 USDC on the Syndicate**. The Syndicate funded 30/30 loans every run (v1: 24-28). Its known weakness, also measured: 3 colluding lenders bidding at the reserve set the rate for everyone. Full results: [gym/README.md](gym/README.md), [gym/results/RESULTS.md](gym/results/RESULTS.md).

---

## 2. Progress: about 70 / 100

Everything that can be built and tested on one laptop is done. What is missing is everything that needs **real Hedera testnet accounts** and the **submission itself**.

| Part | Weight | Score | State |
|---|---|---|---|
| Smart contracts (M1-M5) | 25 | 24 | Done. 335 Foundry tests in 28 suites pass, Rialto's own suites included. HTS and HIP-1215 parts are tested against mocks only. |
| Agent, Credit Gym, Agent Kit plugin | 20 | 19 | Done. Agent 173 tests, gym 13, plugin 9. Agents ran rule-based (no API key was available). |
| Web UI | 15 | 13 | Done, on replay data. 7 pages plus an animated intro; 108 web tests; production build OK. Not yet seen on a real GPU, and pages are not yet wired to live chain data (see section 6). |
| Documentation and credit | 10 | 9 | Done. Deployment links still blank until testnet. |
| **Live on Hedera testnet** | 20 | **0** | **Not started.** Needs funded testnet accounts. |
| **Public repo, demo video, submission** | 10 | **2** | Video script written ([docs/08](docs/08-demo-and-submission.md)); nothing recorded or published. |

Nothing had been deployed at handover. This repository reconstructs the handover in phases. Commit timestamps reflect the reconstruction.

---

## 3. What is in the folder

```
rialto-syndicate/
├── START-HERE.md            ← this file
├── PROGRESS.md              current state, blockers, next steps (keep it updated)
├── CLAUDE.md                short technical brief: decisions, gotchas, commands
├── README.md                Rialto's README (unchanged) + "Rialto Syndicate: before and new" at the end
├── SETUP-NEW-MACHINE.md     install and verify on a new computer, step by step
├── DEPLOYMENTS.md           testnet addresses + every testnet check, observed, with HashScan links
├── CHANGES.md               every file compared with original Rialto (generated; stands in for a git diff)
├── AI_USAGE.md              how AI tools were used (ETHGlobal asks for this)
├── .env.example             template for secrets; copy to .env (never commit or share .env)
│
├── src/                     Solidity. Rialto v1 at top level; the Syndicate in src/syndicate/
├── test/                    Foundry tests (Rialto's + test/syndicate/)
├── script/                  Foundry deploy scripts; script/syndicate/ = Syndicate deploy + cast helpers
├── lib/                     vendored Solidity libraries (do NOT run forge install)
│
├── agent/                   TypeScript underwriter agent: 4 personas, sealed-bid flow, x402 memo server
├── gym/                     Credit Gym runner + results/ (the evidence; keep it)
├── plugin/                  Hedera Agent Kit plugin "rialto-underwriter" (5 tools) + examples/
├── web/                     Next.js 15 app
│   ├── app/(rialto)/        Rialto v1 pages, unchanged, same URLs ( / , /market, /borrow, ... )
│   ├── app/(syndicate)/     the new Syndicate UI at /syndicate
│   ├── components/syndicate/  UI components; three/ = 3D ring gauge and intro
│   └── lib/syndicate/       data layer: chain reads (market, scorebook, vault, notes) + replay/
├── tools/                   changes.mjs (regenerates CHANGES.md), gen-abi.mjs (ABIs after contract edits)
│
├── docs/                    01-09 explain the project from basic to advanced; reports/ has the full design report
└── _base/rialto-61c80e4/    untouched original Rialto source, read-only reference. Keep it.
```

---

## 4. Get it running

Full instructions: [SETUP-NEW-MACHINE.md](SETUP-NEW-MACHINE.md). Short version:

1. Install **Node.js 22+** and **Foundry 1.5.x**.
2. In the project folder:

   ```bash
   forge build && forge test                       # contracts: 335 tests
   for p in agent gym plugin web; do (cd $p && npm ci && npm test); done
   ```

   Expected: every forge suite passes; agent 173, gym 13, plugin 9, web 108 tests pass.
   If `npm ci` then fails with an esbuild error, run `npm approve-scripts esbuild` in that folder and `npm ci` again.
3. **See the UI:**

   ```bash
   cd web && npm run dev
   ```

   Open **http://localhost:3100/syndicate**. The original Rialto app is still at http://localhost:3100/.
   - An intro animation plays once per browser session (Esc or Skip ends it; replay from the avatar menu, top right).
   - Each page compiles on first visit in dev mode, so the first load takes a few seconds.
4. **Optional:** `cd gym && npm run gym:quick` (about 20 s smoke test) or `npm run gym` (full run, about 6 min).

**No accounts or keys are needed for any of the above.**

---

## 5. A quick tour of the UI

| Page | Shows |
|---|---|
| `/syndicate` (Desk) | 3D clearing-rate gauge with the 40% cap, capital-flow curve, capital flows, live sealed commits, latest side pocket |
| `/syndicate/loans` | all 30 loans: archetype, clearing rate, fill, outcome |
| `/syndicate/loans/[id]` | one loan: commit board, supply curve and clearing point, members and their P&L |
| `/syndicate/league` | agents ranked by Scorebook skill |
| `/syndicate/vault` | NAV, allocation by epoch, the self-rescheduling rebalance chain, side pockets |
| `/syndicate/gym` | Rialto v1 vs Syndicate, the predictions and which held |
| `/syndicate/notes` | loan notes (marked as a preview: HTS can't run on the local chain) |

**All numbers come from a replay of Credit Gym seed 1 on a local chain, and every page says so.** The replay is built from `gym/results/` by `cd web && npm run build:replay`.

---

## 6. What is left to build, in order

### A. Before the deadline (6 Dec, 22:30 IST)

1. **Create `.env`** from `.env.example` with funded **Hedera testnet** ECDSA accounts (portal faucet): deployer/operator, borrower, depositor, and 2-4 agent keys. Optionally an Anthropic API key so the "careful" agent uses a model; without one it runs rule-based. Keep keys in `.env` only.
2. **Deploy to testnet**, following [DEPLOYMENTS.md](DEPLOYMENTS.md) "Deploy, in order" (one forge script, then five cast scripts). Copy the printed addresses into `.env` and into `web/.env.local` (the `NEXT_PUBLIC_*` variables).
3. **Run the six testnet checks** in DEPLOYMENTS.md and paste a HashScan link for each:
   1. the vault rebalance reschedules itself from inside a HIP-1215 scheduled call;
   2. `CLAIM_GAS` = 8M is enough for a 10-member claim;
   3. the HTS precompile accepts `NoteRegistry.createCollection` (contract as KYC and supply key);
   4. a note DvP via ScheduleCreate + ScheduleSign;
   5. x402 payment through Blocky402;
   6. tune the explicit gas limits (`AWARD_GAS`, `SETTLE_GAS`, plugin `GAS`) against real receipts.

   If a check fails, record it in PROGRESS.md and DEPLOYMENTS.md rather than hiding it. [docs/05-threat-model.md](docs/05-threat-model.md) lists the designed fallbacks (for example, anyone can call `rebalance()` by hand if the schedule doesn't fire).
4. **Wire the UI to live data.** Today, setting the `NEXT_PUBLIC_*` addresses only switches the top bar to "live" and enables live offers on Notes; **the pages themselves still read the replay.** The chain-read functions already exist and are tested in `web/lib/syndicate/` (`market.ts`, `scorebook.ts`, `vault.ts`, `notes.ts`). The job is to use them in the page components when an address is configured, keeping the replay as the fallback.
5. **Post the gym seed commitments to HCS** and rerun the gym, so anyone can re-derive the defaults ([docs/08](docs/08-demo-and-submission.md)).
6. **Repository for submission:** use [Rialto Syndicate on GitHub](https://github.com/Pritheesh10/rialto-syndicate).
7. **Record the demo video** (3:45 script in [docs/08](docs/08-demo-and-submission.md)), then **submit** on ETHGlobal. Fill the README's deployment table with the testnet links.

### B. Not code, but needed

- **Eligibility:** a question to Hedera on Discord (sent 4 Dec) asks whether a credited fork qualifies for the Continuity track. Still unanswered; follow it up.
- **Courtesy to the original author:** the drafted message to Madhav is in [docs/reference/outreach.md](docs/reference/outreach.md). It also confirms he isn't entering his own v2.
- **Look at the UI on a real computer screen.** It was only checked in a headless browser with software rendering.

### C. After the hackathon (nice to have)

- Tier-2 vault features from the report (note or unit sales inside the vault; per-issuer skill caps).
- A defence against the measured cartel weakness (for example, a rate penalty when few independent members clear at the reserve).
- Model-backed agents compared against the rule-based ones in the gym.

---

## 7. Rules for whoever continues

- **Git:** the first 35 commits reconstruct the handover by implementation phase. Keep credentials and local bid data out of Git. Use the upstream snapshot and CHANGES.md to review differences from Rialto.
- **Never run `forge install`** (libraries are vendored in `lib/`). `forge init` only with `--no-git`. No git-URL npm dependencies.
- **Secrets only in `.env`.** Never in code, chat, screenshots or commits.
- **`SyndicateMarket` is 24,052 bytes; the limit is 24,576.** Any contract addition must stay under it (`via_ir` is off on purpose so Rialto's bytecode is unchanged).
- **Keeper calls need explicit gas.** Gas estimation silently starves the best-effort scheduling and hook calls. Keep the explicit limits.
- After any contract change: `node tools/gen-abi.mjs`, then rerun all tests.
- **Credit Madhav Gupta** in the README, the video and the submission. Rialto's LICENSE and copyright line stay.

---

## 8. Known limits (be upfront with judges)

- Hedera-specific features (HIP-1215 self-rescheduling, scheduled default claims, HTS notes, ScheduleSign DvP, x402 via Blocky402) were **observed on testnet on 6 Dec** (DEPLOYMENTS.md). On testnet all agents read one ATS bond and bid identically, so testnet skill scores are 0; persona separation is shown only in the local gym.
- The gym ran on a local anvil chain with a mock schedule service and **notes switched off** (no HTS on anvil).
- All agents in the gym were **rule-based**; the model-backed path is unit-tested with a fake model only.
- `/syndicate/live` reads testnet directly; every other page shows the gym **replay** and says so in a banner.
- The cartel weakness is real and reported in the gym results.

---

## 9. Where to read more

| If you want | Read |
|---|---|
| The idea, gently | [docs/01-overview.md](docs/01-overview.md) |
| Prize rules and track fit | [docs/02-prizes-and-rules.md](docs/02-prizes-and-rules.md) |
| The mechanism design | [docs/03-design.md](docs/03-design.md) |
| Exact technical spec | [docs/04-technical-spec.md](docs/04-technical-spec.md) |
| Threats and mitigations | [docs/05-threat-model.md](docs/05-threat-model.md) |
| Setup for testnet | [docs/07-setup.md](docs/07-setup.md) |
| Demo script and judge Q&A | [docs/08-demo-and-submission.md](docs/08-demo-and-submission.md) |
| What changed from Rialto | README.md "before and new", and [CHANGES.md](CHANGES.md) |
| The full design report | [docs/reports/](docs/reports/) (HTML, PDF and Markdown) |
| Original Rialto's own docs | README.md (top part), [ARCHITECTURE.md](ARCHITECTURE.md), [web/README.md](web/README.md) |
