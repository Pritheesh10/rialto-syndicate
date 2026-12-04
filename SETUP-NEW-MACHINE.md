# Moving Rialto Syndicate to another machine

This project has **no git history by design** (see CLAUDE.md, "Hard rule: no git"). You move it by copying the folder. This page lists what to copy, what to leave behind, and how to check that the copy works.

## 1. What to copy

Copy the whole `rialto-syndicate/` folder **except** these, which are rebuilt on the new machine:

| Leave out | Why |
|---|---|
| `**/node_modules/` | Holds native binaries for this OS (esbuild, for example). Reinstall with `npm ci`. |
| `out/`, `cache/` | Foundry build output. `forge build` recreates it. |
| `web/.next/` | Next.js build output. |
| `gym/results/quick/`, `gym/results-run.log` | Scratch output from smoke runs. |

Keep `_base/rialto-61c80e4/`. It is the untouched Rialto source that `tools/changes.mjs` compares against.

**Copy these privately** (USB stick or password manager, never chat or email). They contain keys or unrevealed bids:

| File | What it is | If lost |
|---|---|---|
| `.env` | All private keys and API keys | You need new keys and must fund them again |
| `web/.env.local` | Public addresses for the web app (no secrets) | Recreate it from DEPLOYMENTS.md |
| `agent/data/commits.json` | Salts of sealed bids not yet revealed | **Those bids can never be revealed.** Each one forfeits its 1% deposit and scores as a total miss. Reveal pending bids before you move, or copy this file. |
| `agent/data/memos/` | Full underwriting memos sold over x402 | Memos for bids already made can't be sold |

Stop the dev server (`npm run dev`) before zipping, or Windows may lock files in `web/.next/`. Keep `gym/results/` (the gym evidence and the UI's replay source).

On Windows, a zip that leaves out `node_modules` is the simplest way to move it. With WinRAR or 7-Zip, add the folders in the table above as exclusions. One way, from the parent folder in Git Bash:

```bash
tar --exclude=node_modules --exclude=out --exclude=cache --exclude=.next \
    -czf rialto-syndicate.tgz rialto-syndicate
```

## 2. Install the tools (once per machine)

| Tool | Version used | Check |
|---|---|---|
| Node.js | 24.x (22+ works) | `node --version` |
| npm | 11.x | `npm --version` |
| Foundry (forge, cast, anvil) | 1.5.1 | `forge --version` |

Install Foundry from its release archive or with `foundryup`. **Do not run `forge install` in this project:** libraries are vendored in `lib/`, and `forge install` would need git.

## 3. Rebuild and check (about 10 minutes)

```bash
cd rialto-syndicate

# contracts: 335 tests (Rialto's own suites and the Syndicate's)
forge build && forge test

# regenerate the ABI modules and the gym's artifacts after any contract change
node tools/gen-abi.mjs

# each TypeScript package: install exactly what the lockfile says, then test
for p in agent gym plugin web; do (cd $p && npm ci && npm test && npx tsc --noEmit); done

# the Credit Gym smoke test: both arms on a local anvil chain, about 20 seconds
cd gym && npm run gym:quick
```

Expected results:

- Every forge suite passes.
- The tests pass: agent 173, gym 13, plugin 9, web 108.
- `gym:quick` prints `checks ok` for both arms.

**If `npx tsx` or `vitest` fails with an esbuild error after `npm ci`:** npm 11 asks before running install scripts. Run `npm approve-scripts esbuild` in that package, then `npm ci` again.

## 4. Things that are machine-specific

- **Ports.** The web app runs on `:3100`, the x402 memo server on `:4021`, and the gym starts anvil on a random port between 8600 and 8900.
- **Paths.** Everything in the project is relative. There are no absolute paths to change.
- **Line endings.** `tools/changes.mjs` ignores CRLF/LF differences, so copying between Windows and macOS/Linux does not show false changes.

## 5. Accounts (only for testnet, not for local work)

Local work (forge tests, the gym, all npm tests) needs **no accounts and no keys**. For the testnet deployment and demo, see `docs/07-setup.md`. In short:

- Hedera testnet ECDSA accounts from the portal: deployer, borrower, depositor, an operator, 2 to 4 agent keys.
- Optionally, an Anthropic API key. Without one, the careful agent uses the rule-based reader.
- A Blocky402 facilitator URL for x402.

Put them in `.env` (template: `.env.example`) and nowhere else.

## 6. Git, later

When you decide to publish, start git on the new machine. Check `.gitignore` first: it already excludes `.env`, `agent/data/`, `node_modules/` and the build output. Then regenerate `CHANGES.md` with `node tools/changes.mjs`.
