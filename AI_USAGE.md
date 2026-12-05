# AI usage

I built Rialto with Claude (Anthropic) as a coding assistant, through Claude
Code. This file says plainly where it was used and where it was not, because a
vague answer is worse than an honest one.

## Where it was used

Most of the code in this repository was written with AI assistance. Rather than
list a handful of files and imply the rest is untouched, assume the whole tree
is AI-assisted:

- `src/` — the contracts: `RialtoMarket`, `Mandates`, `ComplianceLens`,
  `CouponPassThrough`, and the ATS / ERC-1643 / HSS interfaces
- `agent/src/` — the underwriting agent, including the HCS publisher and the
  coupon projection
- `web/` — the Next.js front end
- `test/`, `agent/test/`, `web/test/` — the test suites, including the Foundry
  fuzz and invariant tests
- `README.md`, `ARCHITECTURE.md`, `DEPLOYMENTS.md`

It was also used to diagnose failures: decoding revert selectors, reading
mirror-node receipts, and working out undocumented behaviour in Asset
Tokenization Studio and the Hedera Schedule Service.

## What was mine

**The idea and the financial model.** Rialto exists because a tokenized bond
posted as collateral keeps paying its coupon to whoever holds it on the record
date — which, while a loan is live, is the escrow and not the borrower who still
owns it. Repo settles that with a manufactured payment from the collateral taker
to the collateral giver, netted against the repurchase price rather than wired
separately. That mechanism, why it matters, and the decision to build the whole
project around it are mine. So is every product decision: what the agent is
allowed to do, what a mandate constrains, what the borrower sees, and what the
system refuses to do.

**All the testing that mattered.** Every transaction in `DEPLOYMENTS.md` was
sent from my own keys against Hedera testnet, and I clicked through the entire
flow by hand rather than trusting the suite. That is where the real bugs were:
a repayment that pulled `repaymentDue` while the app only ever approved the
principal; an approve control that lived in a panel the borrower no longer sees
by the time they need it; an agent reading the deployer's key instead of the one
holding the mandate, so every bid it placed would have been rejected; a
formatter that truncated to two decimal places and rendered a short loan's
entire fee as zero. None of those were reachable from a unit test. All of them
were found by using the thing.

**Judgement about what to keep.** The AI proposed plenty that is not in this
repo. Deciding what was actually true, what was worth building, and what to
throw away was the work.

## What the AI did not do

It has no keys and never had. It did not deploy anything, sign anything, or move
any value. Every contract on Hedera testnet was deployed by me, and every
transaction referenced in this repo was authorised by me.

---

## Rialto Syndicate (the continuation)

Everything above is Madhav Gupta's own statement about Rialto and is kept as he wrote it. This section covers the Syndicate work added on top for ETHGlobal Agentic Markets. Its team is separate from Rialto's.

### Where AI was used

The Syndicate's code and documents were written with **Claude (Anthropic) through Claude Code**. As above, assume every new or changed file listed in [CHANGES.md](CHANGES.md) is AI-assisted:

- `src/syndicate/`, `src/interfaces/ISyndicate.sol`, `src/interfaces/IHederaTokenService.sol` and the change to `src/Mandates.sol` (the contracts).
- `test/syndicate/` and `test/mocks/MockHTS.sol`, `BlockingERC20.sol` (unit, fuzz, invariant and grief tests).
- `agent/src/syndicate/`, `agent/src/personas/`, `agent/src/notes.ts`, `agent/src/x402/`, the change to `agent/src/hcs.ts`, and their tests.
- `gym/` (the Credit Gym, including the prospectus templates), `plugin/` (the Hedera Agent Kit plugin), `web/lib/syndicate/`.
- `script/syndicate/`, `tools/`, and the docs: `docs/`, this section, `SETUP-NEW-MACHINE.md`, `CHANGES.md` (generated) and the Syndicate parts of `README.md`.

The design went through three rounds of review before any code was written (`docs/09-changelog.md`, fixes F1-F15), and AI was used in those reviews too.

### What the team decided

- **The choices.** Which project to continue, and why, after checking eleven past winners. Which of Rialto's faults are worth fixing. Every design decision in `docs/03-design.md`: the sealed syndicated auction, relative-Brier scoring, the skill-weighted vault with first-loss stakes, the notes, and what was cut.
- **What counts as proof.** The Credit Gym's predictions were written before it ran (`gym/PREDICTIONS.md`), and the results are reported as they came out, misses included.
- **Constraints.** No git until the app was built, secrets only in `.env`, and the original author credited everywhere.

### Local development and testnet operation

The original Claude Code implementation and Credit Gym runs were local. During demo setup, OpenAI Codex used the team-authorized Hedera testnet configuration to deploy the ATS demo bond, attach its prospectus, provision demo lenders, run the auction and settlement, and verify the receipts in [DEPLOYMENTS.md](DEPLOYMENTS.md). Signing keys stayed in ignored local configuration files. The live demo lenders used the deterministic personas.

### Model use inside the product

The careful underwriting agent can read prospectuses with a model (Anthropic or Google, as in Rialto) when an API key is set. Without a key, all four personas, the gym included, use the deterministic rule-based reader. The gym results in `gym/results/` were produced that way, with no model in the loop.

### Trained credit model experiment

OpenAI Codex implemented the logistic regression trainer, the opt-in underwriting persona, and the synthetic held-out evaluation. Model coefficients were fitted from Credit Gym default outcomes. The simulator and the manually specified document features supply the assumptions. The resulting statistical model uses no generative model at inference.
