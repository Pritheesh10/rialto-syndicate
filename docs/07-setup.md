# Rialto Syndicate: Setup, stack and accounts

Part 7 of 9 in the Rialto Syndicate documentation. Start at the project's `README.md` if you're new.

## Fork and pin the base

```bash
# fork github.com/Madhav-Gupta-28/Rialto to the team's GitHub account, then:
git clone https://github.com/<team>/rialto-syndicate && cd rialto-syndicate
git remote add upstream https://github.com/Madhav-Gupta-28/Rialto
git checkout -b agentic-markets 61c80e4f4943bead8650940a52698c8938fd35d8   # Rialto's last commit (9 Sep 2026)
git tag rialto-base 61c80e4f4943bead8650940a52698c8938fd35d8               # the "before" point for the compare link
```

- Keep the MIT `LICENSE` and its copyright line unchanged. Add the team's copyright line below it for new files.
- README compare link: `https://github.com/<team>/rialto-syndicate/compare/rialto-base...main`.

## Inherited stack (from Rialto)

| Layer | Tool |
|---|---|
| Contracts | Solidity 0.8.24, Foundry (`forge-std` vendored) |
| Hedera | ATS (ERC-3643 / ERC-1643), HCS, HIP-1215 Schedule Service at `0x16b`, Mirror Node REST |
| Agent | TypeScript, `@hashgraph/sdk`, viem; Claude or Gemini reasoner, rule-based fallback |
| Front end | Next.js 15, wagmi v2, viem, Multicall3; no backend |

## New in Rialto Syndicate

| Layer | Tool |
|---|---|
| HTS | HTS precompile `0x167` (NFT notes with a KYC key; HTS USDC as cash; tier-3 HTS vault shares) |
| Scheduled transactions | `@hashgraph/sdk` ScheduleCreate / ScheduleSign for note DvP |
| Recurring HIP-1215 | `scheduleCall` from `SyndicateVault.rebalance()` |
| Agent Kit | Hedera Agent Kit plugin `rialto-underwriter` (tier 3) |
| x402 | Blocky402 facilitator, `@x402/hedera` (tier 4) |

## Build and run (inherited commands)

```bash
forge build && forge test                 # Rialto's 243 contract tests must stay green
cd web   && npm i && npm run dev          # the market, on :3100
cd agent && npm i && npm start            # the underwriting agent
```

## Accounts and keys (Hedera testnet)

- portal.hedera.com gives each account 1,000 testnet HBAR; claim for each account you need.
- Accounts: deployer/operator, borrower bot(s), 4 underwriter agents (careful, skimmer, naive, copycat), a second bond issuer, 2 vault depositors.
- **Fund every agent wallet from the faucet separately.** Hedera checks links between wallets; shared funding makes the gym look like wash trading.
- Testnet USDC (HTS) from Circle's faucet (2-hour cooldown).
- LLM keys: Anthropic (careful agent), a cheaper model for the skimmer. Keys in `.env`, never in git. `.env.example` is committed.

## Rialto's known Hedera pitfalls (from its ARCHITECTURE.md; read section 3.4 before coding)

- Anything touching ATS goes through `cast send`, not `forge script` (forge simulates locally and the mirror node times out).
- `grantKyc` takes five arguments; an ATS address freeze uses `setAddressFrozen`, and `isFrozen` still reads false.
- A forge script can't schedule HIP-1215 calls; scheduling happens inside contract calls.
- A scheduled call's clock runs slightly behind; settlement is booked at maturity + 60 s.
- Hedera refuses a schedule more than about 62 days ahead; terms are capped at 60 days.
- A fresh EVM account can't be funded over JSON-RPC; use `agent/scripts/fund-account.mjs`.

## Suggested repo layout (additions)

```
src/syndicate/     SyndicateMarket, CommitEscrow, Scorebook, SyndicateVault, NoteRegistry
test/syndicate/    unit, fuzz, invariants (new), grief tests (2-3 simultaneous revocations)
gym/               bond issuer script, seed commitment, borrower bots, 4 agent types, results export
plugin/            rialto-underwriter Agent Kit plugin
```

---

**Next:** [Demo, showcase and submission](08-demo-and-submission.md)
