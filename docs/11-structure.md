# Rialto Syndicate: Project structure

Part 11. Based on Rialto's real file tree at commit `61c80e4` (239 files, checked 4 Dec). Markers:
**KEEP** = Rialto file, unchanged. **CHANGE** = Rialto file, edited. **NEW** = ours.

`forge-std` is vendored inside Rialto's `lib/` (not a git submodule), so the ZIP download builds without git.

```
rialto-syndicate/
├─ _base/rialto-61c80e4/        KEEP   read-only copy of Rialto, the "before" reference (never edited)
│
├─ src/                                Solidity contracts
│  ├─ RialtoMarket.sol          KEEP   v1 market, used for Arm R of the gym
│  ├─ RialtoTypes.sol           KEEP
│  ├─ Mandates.sol              CHANGE one owner (the vault) -> several agent keys; must stay compatible with v1
│  ├─ ComplianceLens.sol        KEEP   also gates note KYC
│  ├─ CouponPassThrough.sol     KEEP   coupons split pro rata
│  ├─ demo/                     KEEP   DemoCash, HtsProbe, Isin, TimeProbe
│  ├─ interfaces/
│  │  ├─ IATS, IERC1643, IERC20, IHederaScheduleService   KEEP
│  │  └─ IHederaTokenService.sol           NEW   HTS precompile 0x167 (NFT notes, KYC, USDC)
│  └─ syndicate/                NEW
│     ├─ SyndicateTypes.sol            structs, enums, errors, events
│     ├─ SyndicateMarket.sol           open, commit, reveal, award (skip + refill), repay, claim   [M1, M2]
│     ├─ CommitEscrow.sol              1% deposits: lock, refund, forfeit                           [M1]
│     ├─ lib/Clearing.sol              sort by rate, 40% cap, uniform clearing rate, pro-rata ties  [M1]
│     ├─ Scorebook.sol                 record(), skill, caps per borrower/issuer                     [M3]
│     ├─ lib/ScoreMath.sol             Brier, leave-one-out weighted median, weights                 [M3]
│     ├─ SyndicateVault.sol            deposits, stakes, allocation, self-scheduling rebalance       [M4]
│     ├─ VaultShares.sol               ERC-20 with snapshots                                         [M4]
│     ├─ SidePockets.sol               write-down pockets, cash-only recoveries                      [M4]
│     └─ NoteRegistry.sol              HTS NFT note per position, KYC key, pay current holder        [M5]
│
├─ test/
│  ├─ *.t.sol, fork/, invariant/   KEEP   Rialto's tests (must stay green)
│  ├─ mocks/MockHSS.sol, Tokens.sol KEEP  fake schedule service and tokens
│  ├─ mocks/MockHTS.sol            NEW    fake HTS precompile for local tests
│  └─ syndicate/                   NEW
│     ├─ SyndicateBase.t.sol              shared setup (bond, borrower, 4 underwriters)
│     ├─ CommitReveal.t.sol, Clearing.t.sol, Award.t.sol
│     ├─ Grief.t.sol                      1, 2 and 3 simultaneous revocations
│     ├─ Scorebook.t.sol                  reproduces doc 03's worked example exactly
│     ├─ Vault.t.sol, SidePockets.t.sol, Notes.t.sol
│     └─ invariant/SyndicateHandler.sol, SyndicateInvariants.t.sol   new invariants 1-6
│
├─ script/
│  ├─ *.s.sol, *.sh             KEEP   (verify-reasoning.sh CHANGE: also checks commits)
│  └─ syndicate/                NEW    DeploySyndicate, OpenSyndicateRequest, SeedVault scripts
│
├─ agent/                              TypeScript underwriter agent
│  ├─ src/ (abi, chain, claude, gemini, config, document, reason, refusals, coupons)   KEEP / small CHANGE
│  ├─ src/strategy.ts           CHANGE  outputs amount, rate and PD instead of one repay amount
│  ├─ src/hcs.ts                CHANGE  publish opinion at reveal, not before the bid
│  ├─ src/syndicate.ts          NEW     commit -> wait -> reveal flow
│  ├─ src/commitStore.ts        NEW     saves salts to disk (lose a salt = can't reveal = lose deposit)
│  ├─ src/personas/             NEW     careful, skimmer, naive, copycat
│  ├─ src/notes.ts              NEW     note board on HCS + ScheduleCreate/ScheduleSign DvP   [M5]
│  └─ src/x402/                 NEW     paid full memos (Blocky402)                            [M6, tier 4]
│
├─ gym/                         NEW     Credit Gym (TypeScript package)
│  ├─ src/archetypes.ts                6 bond types with hidden PD
│  ├─ src/issuer.ts                    issues 30 ATS bonds from a separate issuer
│  ├─ src/seed.ts, outcome.ts          seed commitment on HCS; default rule keccak(seed, loanId)
│  ├─ src/borrower.ts                  borrower bots that follow the rule
│  ├─ src/runner.ts                    Arm R (v1) and Arm S (Syndicate), 3 batches of 10
│  ├─ src/metrics.ts, export.ts        loans won, P&L, mispricing, vault share, forfeits
│  ├─ fixtures/prospectuses/           document templates (one has the injection line)
│  ├─ PREDICTIONS.md                   written before the first run
│  └─ results/                         JSON and CSV per seed and arm
│
├─ plugin/                      NEW     Hedera Agent Kit plugin "rialto-underwriter"   [M6, tier 3]
│  ├─ src/tools/                       list_open_requests, fetch_and_verify_document, commit_bid, reveal_bid, my_scorebook
│  └─ examples/minimal-agent.ts        about 20 lines
│
├─ web/                                Next.js 15 app (:3100)
│  ├─ app/ (borrow, market, mandate, request/[id], how)   KEEP   v1 pages
│  ├─ app/syndicate/, app/syndicate/[id]/   NEW   requests; live commit / reveal / clearing view
│  ├─ app/league/               NEW     Scorebook league table (mirror node)
│  ├─ app/vault/                NEW     deposit, allocations per agent, side pockets
│  ├─ app/gym/                  NEW     Rialto v1 vs Syndicate results
│  ├─ app/notes/                NEW     note board and trades
│  ├─ components/syndicate/     NEW     CommitBoard, ClearingChart, SkillTable, PocketList
│  └─ lib/ (syndicate, scorebook, vault, notes).ts   NEW; abi.ts CHANGE
│
├─ tools/changes.mjs            NEW     compares _base/ with the project, writes CHANGES.md
├─ docs/                               our docs 01-11 (+ Rialto's prospectus.txt KEEP)
├─ README.md                    CHANGE  credit + "Before / New" at the end
├─ ARCHITECTURE.md              KEEP    (+ new syndicate section)
├─ CHANGES.md                   NEW     generated: new / changed / unchanged files (replaces the git compare link)
├─ DEPLOYMENTS.md               CHANGE  new testnet addresses and HashScan links
├─ AI_USAGE.md                  CHANGE  extended for the new work
├─ SETUP-NEW-MACHINE.md         NEW     how to move the project to another laptop
├─ LICENSE                      KEEP    MIT, original copyright line kept
├─ .env.example                 CHANGE  all new keys and addresses
├─ CLAUDE.md, PROGRESS.md              ours
└─ foundry.toml, remappings.txt KEEP
```

## How the pieces talk to each other

1. **Borrower** (web or gym bot) calls `SyndicateMarket.open`, and the bond goes into escrow.
2. **Agents** (`agent/` or the plugin) commit with a deposit in `CommitEscrow`, then reveal and post the opinion to HCS.
3. `SyndicateMarket.award` uses `Clearing`, pulls cash from each lender (skip + refill), mints notes through `NoteRegistry`, and books the HIP-1215 `claim`.
4. `repay` or the scheduled `claim` pays note holders and calls `Scorebook.record`.
5. `SyndicateVault.rebalance` (scheduled every epoch) reads skill from `Scorebook` and resizes agent limits in `Mandates`.
6. `web/` and `gym/metrics` only read: chain reads plus the mirror node.

## Local first, testnet later
- Local: Foundry tests with `MockHSS` (schedule service), new `MockHTS` (tokens) and Rialto's mock tokens; agents and gym against `anvil`.
- Testnet: the same code with real Hedera addresses from `.env`. Only then are HIP-1215, HTS and ATS behaviour confirmed.
