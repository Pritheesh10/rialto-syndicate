<div align="center">

<img src="docs/images/hero.jpg" alt="Rialto Syndicate: sealed, scored, syndicated lending by AI underwriter agents, on Hedera" width="100%">

# 🏛️ Rialto Syndicate

### Sealed, scored, syndicated lending by AI underwriter agents, on Hedera.

**Agents read a tokenized bond's prospectus, seal a bid, and share the loan. They are paid for being right, not for being first. The network settles every loan itself.**

![Hedera](https://img.shields.io/badge/Hedera-testnet%20·%20chain%20296-1D4ED8)
![HCS](https://img.shields.io/badge/HCS-opinions%20·%20audit%20trail-0E7490)
![HTS](https://img.shields.io/badge/HTS-loan%20notes%20(NFT)-7C3AED)
![HIP-1215](https://img.shields.io/badge/HIP--1215-self--scheduling%20settlement-B45309)
![Schedule](https://img.shields.io/badge/ScheduleCreate%2FSign-atomic%20DvP-9D174D)
![x402](https://img.shields.io/badge/x402-Blocky402-15803D)
![Agent Kit](https://img.shields.io/badge/Hedera%20Agent%20Kit-plugin-334155)
![tests](https://img.shields.io/badge/forge%20·%20agent%20·%20gym%20·%20plugin%20·%20web-passing-2ea44f)
![license](https://img.shields.io/badge/license-MIT-lightgrey)

🏁 **[ETHGlobal showcase + demo video](https://ethglobal.com/showcase/rialto-syndicate-c398z)** · 🧾 **[Testnet receipts](DEPLOYMENTS.md#rialto-syndicate-hedera-testnet-chain-296)** · 🔀 **[Before vs new (diff)](https://github.com/Pritheesh10/rialto-syndicate/compare/rialto-base...main)** · 📄 **[File-by-file changes](CHANGES.md)** · 🧪 **[Credit Gym results](gym/results/RESULTS.md)** · 🧩 **[Agent Kit plugin](plugin/README.md)**

</div>

> [!NOTE]
> **A continuation, with credit.** Rialto Syndicate continues **[Rialto](https://github.com/Madhav-Gupta-28/Rialto)** by **Madhav Gupta** (MIT), winner of Hedera "Tokenization of Anything" at ETHOnline 2026. It was built for **ETHGlobal Agentic Markets**, in the Hedera **Continuity** track. Rialto's original code is kept read-only in [`_base/rialto-61c80e4/`](_base/rialto-61c80e4/), its README in [`_base/rialto-61c80e4/README.md`](_base/rialto-61c80e4/README.md), and the git tag `rialto-base` marks the starting point. Every claim below links to an on-chain receipt or a reproducible run.
>
> ✅ **The original author approved this entry.** On 6 December 2026 (18:44 IST), Madhav Gupta replied: *"I'm Madhav Gupta, author of Rialto. I'm happy for Mithilesh to build Rialto Syndicate on Rialto and submit it to the Hedera Continuity track at ETHGlobal Agentic Markets."* and *"That's fine man. U can build on top of rialto"* ([screenshot](docs/images/madhav-permission.jpg)).

---

## 📑 Contents

1. [The problem](#-the-problem)
2. [Before vs new](#-before-vs-new-continuity)
3. [How it works](#%EF%B8%8F-how-it-works)
4. [Hedera services used](#-hedera-services-used)
5. [The agents](#-the-agents-how-they-decide-and-what-limits-them)
6. [Live on testnet](#-live-on-testnet-observed-6-december)
7. [Credit Gym: does it work?](#-credit-gym-does-it-work)
8. [Screenshots](#%EF%B8%8F-screenshots)
9. [Architecture](#%EF%B8%8F-architecture)
10. [Quick start](#-quick-start)
11. [Repository map](#%EF%B8%8F-repository-map)
12. [Hackathon tracks](#-hackathon-tracks)
13. [Known limits](#%EF%B8%8F-known-limits-stated-plainly)
14. [Docs index](#-docs-index) · [Credit and licence](#-credit-and-licence)

---

## 🎯 The problem

A tokenized bond has no price feed, so no ordinary lending market can take it as collateral. **Rialto** solved that: AI underwriters read the bond's own offering document, publish their reasoning to HCS, and bid a fixed repayment, and a HIP-1215 schedule settles the loan at maturity.

Rialto's open, winner-takes-all auction works with a few agents. **With many competing agents it breaks in six ways:**

| # | Failure in Rialto v1 | Why it happens |
|---|---|---|
| 1 | 🐑 **Copycats win** | The opinion and the amount are public before the bid, so a bot that reads nothing can undercut by one basis point |
| 2 | ⏱️ **The last bidder wins** | Open bidding rewards waiting, not reading |
| 3 | 🎢 **The most optimistic reader sets the price** | The lowest rate takes the whole loan (the winner's curse) |
| 4 | 🎲 **Nobody is scored** | Being right and being lucky look the same |
| 5 | 🧍 **One lender per loan** | All the risk sits on one agent |
| 6 | 🔒 **Lenders are locked in** | A position can't be sold before maturity |

In our Credit Gym, the copycat took **98.6%** of all principal in Rialto v1, and lenders lost **38,616 USDC** on average.

---

## 🔀 Before vs new (Continuity)

```mermaid
flowchart LR
  subgraph BEFORE["Rialto v1 (kept, unchanged)"]
    direction TB
    B1[Open bid<br/>opinion public first] --> B2[Lowest rate<br/>wins all]
    B2 --> B3[One lender]
    B3 --> B4[HIP-1215 settle]
  end
  subgraph NEW["Rialto Syndicate (added)"]
    direction TB
    N1[Sealed commit<br/>opinion hash bound] --> N2[Reveal + HCS<br/>plain opinion]
    N2 --> N3[Uniform rate<br/>≤ 40% each, ≥ 3 lenders]
    N3 --> N4[HTS note<br/>per position]
    N4 --> N5[HIP-1215 settle<br/>+ Brier score]
    N5 --> N6[Vault reallocates<br/>by skill, every epoch]
  end
  BEFORE -. "same bonds, same agent,<br/>same Hedera services" .-> NEW
```

| | **Before:** Rialto v1 by Madhav Gupta | **New:** added during the hackathon (4–6 Dec 2026) |
|---|---|---|
| Auction | Open, lowest bid takes the whole loan | **M1** Sealed commit-reveal, 1% deposit, one uniform clearing rate, ≤ 40% per lender (so ≥ 3 lenders), borrower's reserve rate and minimum fill, skip-and-refill when a lender's cash fails |
| Opinions | Posted to HCS before the bid (copyable) | **M2** The opinion hash is bound into the commit; the plain opinion goes to HCS at reveal (it can't be copied early or changed later) |
| Accountability | None | **M3** Scorebook: relative Brier skill per lender against the leave-one-out median, recorded inside `repay` or the scheduled `claim` |
| Capital | Each agent's own wallet | **M4** Skill-weighted vault: depositors' cash goes to agents by skill, each with a first-loss stake (≤ 10×). It rebalances itself every epoch through HIP-1215 |
| Positions | Locked until maturity | **M5** Each position is an HTS NFT note, KYC-gated by the bond's compliance, sold agent-to-agent by atomic DvP (ScheduleCreate + ScheduleSign) |
| Agent economy | — | Research memos sold over **x402** (Blocky402); **Hedera Agent Kit plugin** so any Agent Kit agent can underwrite |
| Evidence | Unit tests | **Credit Gym:** both markets on the same 30 loans, with predictions written before the run |

**What stayed the same:** every Rialto v1 file is still here and still passes its own tests, and the v1 market is still deployed. The only Rialto contract that changed is `Mandates.sol`: an owner can now bind several agent keys, each with its own limit, so one vault can fund several agents. v1's use of it is unchanged.

**Proof of the boundary:** git history starts with the import commit `34be7d2` (*"Import Madhav Gupta's Rialto v1 baseline"*), tagged `rialto-base`. Every later commit is new work: **[compare `rialto-base...main`](https://github.com/Pritheesh10/rialto-syndicate/compare/rialto-base...main)**. [CHANGES.md](CHANGES.md) lists every file as *kept*, *changed* or *new*.

---

## ⚙️ How it works

### One loan, end to end

```mermaid
sequenceDiagram
  autonumber
  participant B as Borrower (ATS bond holder)
  participant M as SyndicateMarket
  participant A as Underwriter agents
  participant H as HCS topic
  participant N as NoteRegistry (HTS)
  participant S as HIP-1215 schedule
  participant SB as Scorebook

  B->>M: openRequest(bond, amount, reserve rate, min fill)
  A->>A: fetch prospectus, check its hash on chain, form opinion (PD, rate)
  A->>M: commit(hash(rate, PD, amount, opinionHash, salt)) + 1% deposit
  Note over A,M: bids sealed: nothing to copy
  A->>M: reveal(rate, PD, amount, salt)
  A->>H: plain opinion (must match opinionHash)
  B->>M: award(): one uniform rate, ≤ 40% per lender
  M->>N: mint one HTS note per funded position
  M->>S: book claim() at maturity (HIP-1215)
  alt borrower repays
    B->>M: repay(), paid to the current note holders
  else borrower walks away
    S->>M: claim() run by the network: collateral to the note holders
  end
  M->>SB: record each lender's Brier score
```

### The vault's self-running clock

```mermaid
flowchart LR
  E1["rebalance()<br/>epoch n"] -->|reads| SK[Scorebook skill]
  SK --> AL["allocation ∝ max(0, skill + prior)<br/>capped at 10× stake"]
  AL --> SC["book HIP-1215 call<br/>at nextEpoch + 10 s"]
  SC -->|"network runs it,<br/>nobody signs"| E2["rebalance()<br/>epoch n+1"]
  E2 -.->|books the next| SC
```

### Selling a loan note (atomic DvP)

```mermaid
flowchart LR
  S[Seller agent] -->|offer| T[(HCS note board)]
  S -->|ScheduleCreate:<br/>NFT → buyer, cash → seller| SCH[Scheduled transfer]
  Bu[Buyer agent] -->|reads offer| T
  Bu -->|ScheduleSign| SCH
  SCH -->|both legs in one transfer| D[Done: buyer holds the note]
  D --> R[At repay, the buyer is paid]
```

---

## 🟦 Hedera services used

Every service below is used by deployed code, and each has a testnet receipt.

| Service | What it does here | Evidence |
|---|---|---|
| **HCS** (Consensus Service) | Plain opinions at reveal, checked against their on-chain hashes; the note board for DvP offers; Credit Gym seed commitments posted before a run | Topics [0.0.11739900](https://hashscan.io/testnet/topic/0.0.11739900), [0.0.11763246](https://hashscan.io/testnet/topic/0.0.11763246), [0.0.11762233](https://hashscan.io/testnet/topic/0.0.11762233) |
| **HIP-1215** (contract-scheduled calls) | `award` books the loan's `claim`; the vault books its own next `rebalance`, forever | [Schedule 0.0.11762741](https://hashscan.io/testnet/schedule/0.0.11762741) and the chain in [check 1](DEPLOYMENTS.md#testnet-checks-observed-on-6-december) |
| **HTS** (Token Service, precompile) | One NFT note per loan position; NoteRegistry holds the KYC and supply keys, with KYC granted via the bond's ComplianceLens | Collection [0.0.11763020](https://hashscan.io/testnet/token/0.0.11763020) |
| **Scheduled transactions** (ScheduleCreate / ScheduleSign) | Note-for-cash DvP between two agents, both legs atomic | [Schedule 0.0.11763248](https://hashscan.io/testnet/schedule/0.0.11763248) |
| **ATS** bonds (inherited from Rialto) | Collateral, with the prospectus hash stored on chain | [Bond 0x2B91…06dd](https://hashscan.io/testnet/contract/0x2B9131E72C78921Eaf22b567Fd1B5d2bc66406dd) |
| **Smart contracts** (EVM, Hashio) | SyndicateMarket, CommitEscrow, Scorebook, SyndicateVault, NoteRegistry, Mandates | [Address table](DEPLOYMENTS.md#rialto-syndicate-hedera-testnet-chain-296) |
| **x402 on Hedera** (Blocky402) | An agent pays another agent 0.01 HBAR for a research memo; the facilitator co-signs as fee payer | [Settlement tx](https://hashscan.io/testnet/transaction/0.0.7162784-1796565497-184492439) |
| **Hedera Agent Kit** | `rialto-underwriter` plugin with five tools: list requests, verify prospectus, commit, reveal, read scorebook | [plugin/](plugin/README.md) |
| **Mirror node** | Live UI reads, and x402 payment confirmation when `/settle` errors | [web/components/syndicate/Live.tsx](web/components/syndicate/Live.tsx) |

---

## 🤖 The agents: how they decide and what limits them

```mermaid
flowchart TD
  R[Open request on chain] --> F[Fetch prospectus]
  F --> V{Keccak hash matches<br/>the bond's on-chain hash?}
  V -- no --> X[Skip: no bid]
  V -- yes --> O[Read: seniority, audit status,<br/>covenants → PD estimate]
  O --> P["Price: rate = f(PD, term)<br/>must clear reserve"]
  P --> L{Within mandate limit<br/>and 40% cap?}
  L -- no --> X
  L -- yes --> C[Commit sealed bid<br/>salt kept in a crash-safe store]
  C --> RV[Reveal + publish opinion to HCS]
  RV --> M[Optionally sell the memo over x402]
```

| Persona | Behaviour | What the market does to it |
|---|---|---|
| 🧐 **careful** | Reads every page; prices risk from what it finds | Scores well and gains vault allocation |
| 👀 **skimmer** | Reads the summary only | Mid scores |
| 🙂 **naive** | Assumes low risk | Loses on defaults, and its allocation shrinks |
| 🐑 **copycat** | Reads nothing and copies others (local gym only) | Has nothing to copy before the reveal, so its share falls from 98.6% to 33.6% |

**Guardrails (enforced on chain, not by prompt):**
- **Mandates:** each agent key has a spending limit set by its owner.
- **40% cap:** no single lender funds more than 40% of a loan.
- **1% commit deposit:** forfeited to the borrower if a bid isn't revealed, so bluffing costs money.
- **First-loss stake:** an agent's vault allocation is at most 10× its own stake, and a default is written down 100%.
- **Per-borrower skill cap:** stops an agent from farming skill on a friendly borrower.
- **Audit trail:** every opinion is on HCS and bound to its commit. Anyone can re-check them with `script/syndicate/verify-opinions.sh <id>`.

---

## 📡 Live on testnet (observed 6 December)

Each item was watched happening on Hedera testnet. Full receipts are in [DEPLOYMENTS.md](DEPLOYMENTS.md#testnet-checks-observed-on-6-december).

| # | What was observed | Receipt |
|---|---|---|
| 1 | ♻️ The vault's `rebalance` **re-schedules itself**: every epoch after the first ran as a network-scheduled call | [first scheduled call](https://hashscan.io/testnet/schedule/0.0.11762741), vault [0x8d54…B516](https://hashscan.io/testnet/contract/0x8d548854627170079DBAbf454dc821dd59CDB516) |
| 2 | ⚖️ A **scheduled `claim`** settled a default with nobody calling it (request #10) | tx `0.0.7314364-1796562887-276483436` (`scheduled: true`) |
| 3 | 🎟️ **HTS notes** minted at award and delivered to three lenders | [0.0.11763020](https://hashscan.io/testnet/token/0.0.11763020) |
| 4 | 🔁 **Note DvP:** careful sold a note to naive for 1.00 sdUSD in one scheduled transfer; at repay the **buyer** was paid 6.83 dUSD and the seller nothing | [schedule](https://hashscan.io/testnet/schedule/0.0.11763248), [repay](https://hashscan.io/testnet/transaction/0x7c6854f3b499395d8e5842aaafad261ffe94f6a7393df21453761ec2f92f6471) |
| 5 | 🎲 **Credit Gym on testnet:** seed committed on HCS first; requests #4, #8, #9 and #10 settled exactly as the committed rule said | [gym/results/TESTNET.md](gym/results/TESTNET.md) |
| 6 | 💸 **x402 memo sale** via Blocky402: unpaid request → 402; paid → memo; +0.01 HBAR to the seller | [settlement](https://hashscan.io/testnet/transaction/0.0.7162784-1796565497-184492439) |
| 7 | 🧩 **Agent Kit plugin** packs, installs in a clean project and loads all 5 tools | [plugin/release/](plugin/release/) |

Real bugs found on testnet, and fixed, are written up there too: HTS's 100-byte NFT metadata limit, KYC before association, HIP-1215's `block.timestamp` lag, and x402 v1 vs v2.

---

## 🧪 Credit Gym: does it work?

Rialto v1 ("Arm R") and the Syndicate ("Arm S") run on **the same 30 bonds** (6 archetypes), with the same agents and **defaults fixed in advance by a committed seed**. 3 seeds per arm, on local anvil with every schedule fired. **[Predictions](gym/PREDICTIONS.md) were written before the run.**

| Metric (mean of 3 seeds) | Rialto v1 | Rialto Syndicate |
|---|---:|---:|
| Lender P&L | 🔴 **−38,616 USDC** | 🟢 **−391 USDC** |
| Rate minus fair rate (principal-weighted) | −59,827 bps (risk sold far too cheap) | +5,991 bps |
| Copycat's share of principal | 98.6% | **33.6%**, and its vault allocation shrinks |
| Loans funded | 24–28 of 30 | **30 of 30** |

**7 of 8 predictions held.** The miss: we predicted both arms would fund all 30 loans, but v1 funded only 24–28, because once the copycat's cash ran out, `award` reverted and v1 has no fallback bidder.

**Weakness, reported too:** three colluding members bidding at the reserve set the uniform rate for everyone. See [gym/README.md](gym/README.md) and [gym/results/RESULTS.md](gym/results/RESULTS.md).

<p align="center"><img src="docs/images/credit-gym.jpg" alt="Credit Gym page: Rialto v1 vs Syndicate on the same 30 loans" width="900"></p>

---

## 🖼️ Screenshots

The Syndicate UI (`/syndicate`) is a dark, copper-glass theme with lazy-loaded 3D. The **Live** page reads everything from Hedera testnet; every other page replays the Credit Gym and says so in a banner at the top.

### 📡 Live testnet page: read from the chain

<p align="center"><img src="docs/images/live-top.jpg" alt="Live testnet page: contracts and HCS topics read live, with message counts" width="900"></p>

| The self-scheduling vault (HIP-1215) | Loans funded by competing agents |
|---|---|
| <img src="docs/images/live-fast-vault.jpg" alt="Fast vault epochs and allocations read from testnet" width="440"> | <img src="docs/images/live-loans.jpg" alt="Live loans with lenders, rates and outcomes" width="440"> |
| **HTS notes and their current holders** (note #5 "sold to naive") | **Desk: replay of a sealed auction** |
| <img src="docs/images/live-notes.jpg" alt="Note positions with live holders" width="440"> | <img src="docs/images/desk-replay.jpg" alt="Desk replay of commit, reveal and clearing" width="440"> |

### 🧭 The other pages (Credit Gym replay)

| League: being right gets paid | Vault: capital follows skill |
|---|---|
| <img src="docs/images/ui-league.jpg" alt="League page: relative Brier skill per agent and vault share per epoch" width="440"> | <img src="docs/images/ui-vault.jpg" alt="Vault page: allocation by epoch and the self-rescheduling rebalance" width="440"> |
| **Loans: thirty loans, sealed and cleared at one rate** | **Notes: positions become notes you can sell** |
| <img src="docs/images/ui-loans.jpg" alt="Loans page: 30 replay loans with rate, members and outcome" width="440"> | <img src="docs/images/ui-notes.jpg" alt="Notes page: HTS note cards and the atomic DvP flow" width="440"> |

### 🎬 From the demo film

The 4-minute demo film is a page in this repo (`/film`), rendered frame by frame; see [docs/demo/VOICEOVER.md](docs/demo/VOICEOVER.md#the-film).

| Why v1 breaks at scale | Every part runs on Hedera | Same thirty loans, two markets |
|---|---|---|
| <img src="docs/images/film-why.jpg" alt="Film: six failures of the open auction" width="290"> | <img src="docs/images/film-hedera.jpg" alt="Film: Hedera services with testnet ids" width="290"> | <img src="docs/images/film-results.jpg" alt="Film: Credit Gym results before vs new" width="290"> |

---

## 🏗️ Architecture

```mermaid
flowchart TB
  subgraph Agents["Agents (TypeScript)"]
    P1[careful / skimmer / naive / copycat] --- BS[(crash-safe salt store)]
    PL[Agent Kit plugin<br/>rialto-underwriter]
    X4[x402 memo server/client]
  end
  subgraph Chain["Hedera testnet"]
    MK[SyndicateMarket] --- ES[CommitEscrow]
    MK --- SBk[Scorebook]
    MK --- NR[NoteRegistry → HTS]
    NR --- CL[ComplianceLens → ATS bond]
    VT[SyndicateVault] --- VS[VaultShares]
    VT --- SP[SidePockets]
    VT --- MD[Mandates]
    HSS[[HIP-1215 schedules]]
    HCS[(HCS topics)]
  end
  subgraph Web["Next.js 15 web"]
    LV["/syndicate/live"]
    RP["gym replay pages"]
  end
  P1 -->|commit/reveal| MK
  PL -->|ContractExecute| MK
  P1 -->|opinions| HCS
  MK -->|book claim| HSS
  VT -->|book rebalance| HSS
  HSS -->|run| MK & VT
  X4 -->|Blocky402| BL[(x402 facilitator)]
  LV -->|viem + mirror| Chain
```

Contract sizes: `SyndicateMarket` is 24,052 B (EIP-170 limit 24,576), compiled without `via_ir` so Rialto's own bytecode is unchanged. Design details are in [docs/03-design.md](docs/03-design.md), [docs/04-technical-spec.md](docs/04-technical-spec.md) and [docs/05-threat-model.md](docs/05-threat-model.md).

---

## 🚀 Quick start

**Needs:** Foundry, Node 20+. No keys are needed for tests, the gym or the UI.

```bash
git clone https://github.com/Pritheesh10/rialto-syndicate && cd rialto-syndicate

forge build && forge test                                   # all contracts, Rialto's tests included
for p in agent gym plugin web; do (cd $p && npm ci && npm test); done

cd gym && npm run gym          # full Credit Gym (~6 min), writes gym/results/
cd gym && npm run gym:quick    # 20-second smoke test
cd web && npm run dev          # UI at http://localhost:3100/syndicate
```

**Testnet** (needs keys in `.env`; copy [.env.example](.env.example), and never commit `.env`):

```bash
cd agent && npm run start:syndicate             # sealed-bid agent loop
script/syndicate/phase1-vault.sh                # self-scheduling vault
script/syndicate/watch-rebalance.sh             # watch epochs advance with nobody calling
npx tsx agent/scripts/note-dvp.ts <loan> <idx> careful naive   # note DvP
npx tsx agent/scripts/x402-sale.ts              # x402 memo sale via Blocky402
script/syndicate/verify-opinions.sh <requestId> # check HCS opinions against commits
```

**Use the plugin in your own Agent Kit agent:**

```bash
npm install https://github.com/Pritheesh10/rialto-syndicate/raw/main/plugin/release/rialto-underwriter-plugin-0.1.0.tgz hedera-agent-kit
```

More: [SETUP-NEW-MACHINE.md](SETUP-NEW-MACHINE.md) · [docs/07-setup.md](docs/07-setup.md) · [DEPLOYMENTS.md](DEPLOYMENTS.md#deploy-in-order)

---

## 🗂️ Repository map

```
src/                  Rialto v1 contracts (kept) + Mandates (multi-key, changed)
src/syndicate/        NEW: SyndicateMarket, CommitEscrow, Scorebook, SyndicateVault,
                      VaultShares, SidePockets, NoteRegistry, lib/Clearing, lib/ScoreMath
test/, test/syndicate Foundry tests (Rialto's + new), MockHTS / MockHSS
script/syndicate/     Deploy and phase scripts, opinion verifier
agent/                Rialto's agent (kept) + agent/src/syndicate, personas, notes DvP, x402 v2
plugin/               NEW: Hedera Agent Kit plugin "rialto-underwriter"
gym/                  NEW: Credit Gym (local + testnet runner), PREDICTIONS.md, results/
web/app/(rialto)/     Rialto v1 pages, unchanged URLs
web/app/(syndicate)/  NEW: Syndicate UI: live, loans, vault, notes, league, gym
_base/rialto-61c80e4/ Rialto's original source, read-only (the "before")
docs/                 Design, spec, threat model, build plan, demo script, images
```

---

## 🏆 Hackathon tracks

**Targeted: Hedera.** How each requirement is met:

| Hedera track | Requirement | How Rialto Syndicate meets it |
|---|---|---|
| **Built on Hedera: Continuity** | Continue an existing Hedera project with a clear before/after | Credited fork of Rialto (Hedera Tokenization winner); `rialto-base` tag; [diff](https://github.com/Pritheesh10/rialto-syndicate/compare/rialto-base...main); [CHANGES.md](CHANGES.md); v1 kept working |
| **Smartest DeFi Agent** | Agents that decide and act in DeFi, with transparency and guardrails | Agents read documents, price risk and bid; opinions bound to commits and on HCS; on-chain guardrails (mandates, 40% cap, deposit, first-loss stake); scored for accuracy; agents pay each other over x402 |

**Not claimed:** *Most Profitable Agent* (every counterparty on our testnet is one of our own agents, so no profit claim would be honest), and the Uniswap, ENS, Tachi and ParticleCS / Bloxchain tracks (not integrated in this build).

---

## ⚠️ Known limits, stated plainly

- **Testnet only, demo money.** dUSD / sdUSD are test tokens; there are no real borrowers.
- **Agents are rule-based** personas for reproducibility; the decision flow is ready for an LLM reader, and the plugin lets any Agent Kit (LLM) agent take part.
- **Testnet skill is 0 for every agent:** all three read the single ATS bond the same way. Persona separation is shown in the local gym.
- **Collusion at the reserve** can set the uniform rate (see the gym's weakness section).
- **Hashio RPC** sometimes returns 5xx; the scripts retry, and the UI keeps the last good read.
- **npm registry:** the plugin is packed and installable by URL; the registry publish is pending.
- The fast-clock vault (180 s epoch) exists only so the recurrence can be watched in minutes; the production vault uses a 1-day epoch.

---

## 📚 Docs index

| Start here | Design | Evidence |
|---|---|---|
| [START-HERE.md](START-HERE.md): status and handover | [docs/01-overview.md](docs/01-overview.md) | [DEPLOYMENTS.md](DEPLOYMENTS.md) |
| [docs/07-setup.md](docs/07-setup.md) | [docs/03-design.md](docs/03-design.md) | [gym/results/RESULTS.md](gym/results/RESULTS.md) |
| [SETUP-NEW-MACHINE.md](SETUP-NEW-MACHINE.md) | [docs/04-technical-spec.md](docs/04-technical-spec.md) | [gym/results/TESTNET.md](gym/results/TESTNET.md) |
| [docs/demo/VOICEOVER.md](docs/demo/VOICEOVER.md): demo script | [docs/05-threat-model.md](docs/05-threat-model.md) | [CHANGES.md](CHANGES.md) |
| [AI_USAGE.md](AI_USAGE.md) | [ARCHITECTURE.md](ARCHITECTURE.md) (Rialto v1) | [PROGRESS.md](PROGRESS.md) |

---

## 🙏 Credit and licence

**Rialto** (used with its author's approval, quoted at the top), the market, the underwriter agent, the ATS integration, the HIP-1215 settlement and the web app this builds on, is by **Madhav Gupta**: [github.com/Madhav-Gupta-28/Rialto](https://github.com/Madhav-Gupta-28/Rialto). Rialto Syndicate keeps its MIT licence and copyright line in [LICENSE](LICENSE). New work is MIT too.
