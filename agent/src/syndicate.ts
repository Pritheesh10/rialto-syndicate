import "dotenv/config";
import { createPublicClient, createWalletClient, http, type Hex, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { config, hederaTestnet } from "./config.js";
import { fetchAndVerify } from "./document.js";
import { readDocument, type Chain } from "./chain.js";
import { HcsPublisher, LocalPublisher, type Publisher } from "./hcs.js";
import { ClaudeReasoner } from "./claude.js";
import { GeminiReasoner } from "./gemini.js";
import { LocalReasoner } from "./local-reasoner.js";
import { personaByName, type Persona } from "./personas/index.js";
import { ModelCarefulPersona } from "./personas/llm.js";
import { CommitStore } from "./syndicate/commitStore.js";
import {
  award,
  claim,
  commitBid,
  phaseOf,
  readSyndicateRequest,
  requestCount,
  revealBid,
  sealBid,
  type SynClient,
} from "./syndicate/flow.js";

/**
 * The Rialto Syndicate underwriting agent (`npm run start:syndicate`).
 *
 * Polls SyndicateMarket and, for each request:
 *   commit phase  -> read and verify the document, assess it, commit a sealed bid
 *   reveal phase  -> open every sealed bid it holds, publish the opinion to HCS
 *   after reveal  -> call the permissionless `award` if nobody has
 *   past due      -> call `claim` if the network's scheduled call has not run
 *
 * Environment (see .env.example): AGENT_KEY or PRIVATE_KEY, SYNDICATE_MARKET_ADDRESS,
 * PERSONA (careful | skimmer | naive | copycat), AGENT_AMOUNT (cash units per bid),
 * COMMIT_STORE (path; default ./data/commits.json), HCS settings as in Rialto.
 */

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

function client(): SynClient {
  const market = process.env.SYNDICATE_MARKET_ADDRESS as Hex | undefined;
  if (!market) throw new Error("SYNDICATE_MARKET_ADDRESS is not set");
  const account = privateKeyToAccount(config.privateKey);
  return {
    pub: createPublicClient({ chain: hederaTestnet, transport: http(config.rpcUrl) }) as PublicClient,
    wallet: createWalletClient({ account, chain: hederaTestnet, transport: http(config.rpcUrl) }),
    chainId: hederaTestnet.id,
    market,
  };
}

function persona(): Persona {
  const name = process.env.PERSONA ?? "careful";
  if (name === "careful" && config.localModelUrl) {
    log("persona: careful, reading with local model", config.localModel);
    return new ModelCarefulPersona(
      new LocalReasoner(config.localModelUrl, config.localModel, config.reasonerTimeoutMs),
      config.localModel,
    );
  }
  if (name === "careful" && config.anthropicApiKey) {
    log("persona: careful, reading with Claude", config.model);
    return new ModelCarefulPersona(new ClaudeReasoner({ apiKey: config.anthropicApiKey, model: config.model, timeoutMs: config.reasonerTimeoutMs }), config.model);
  }
  if (name === "careful" && config.googleApiKey) {
    log("persona: careful, reading with Gemini", config.googleModel);
    return new ModelCarefulPersona(
      new GeminiReasoner({ apiKey: config.googleApiKey, model: config.googleModel, timeoutMs: config.reasonerTimeoutMs, maxTokens: config.googleMaxTokens }),
      config.googleModel,
    );
  }
  if (name === "trained") log("persona: trained, using the synthetic Credit Gym model");
  else log(`persona: ${name} (rule-based reader; set ANTHROPIC_API_KEY for a model)`);
  return personaByName(name);
}

function publisher(): Publisher {
  if (config.hcsTopicId && config.hederaAccountId) {
    return new HcsPublisher(config.hederaAccountId, config.privateKey, config.hcsTopicId);
  }
  log("! no HCS topic configured: opinions are hashed into commits but not timestamped by consensus");
  return new LocalPublisher();
}

export async function tick(c: SynClient, store: CommitStore, p: Persona, pub: Publisher, amount: bigint): Promise<void> {
  const n = await requestCount(c);
  const now = (await c.pub.getBlock()).timestamp;
  const me = c.wallet.account.address;
  const history: { rateBps: number; pdBps: number }[] = [];

  for (let id = 0n; id < n; id++) {
    const r = await readSyndicateRequest(c, id);
    const phase = phaseOf(r, now);
    const mine = store.get(c.chainId, c.market, id, me);

    if (phase === "commit" && !mine) {
      const doc = await readDocument({ pub: c.pub } as unknown as Chain, r.collateral, r.docName);
      if (!doc) continue;
      const fetched = await fetchAndVerify({ ...doc, hash: r.docHash });
      if (!fetched.ok) {
        log(`#${id} skip: document ${fetched.reason}`);
        continue;
      }
      const ctx = {
        requestId: id,
        principal: r.principal,
        termSeconds: Number(r.term),
        loanEndsAt: Number(r.revealDeadline + r.term),
        amount: amount < r.principal ? amount : r.principal,
      };
      const a = await p.assess(fetched.text, ctx, { history });
      if (!a) continue;
      if (p.name === "careful" && config.localModelUrl && !a.model) {
        log(`#${id} skip: local model did not produce a usable forecast`);
        continue;
      }
      if (a.rateBps > r.reserveRateBps) {
        log(`#${id} skip: my rate ${a.rateBps}bps is above the borrower's reserve ${r.reserveRateBps}bps`);
        continue;
      }
      const sealed = sealBid(c, me, r, a, p.name);
      try {
        await commitBid(c, store, sealed, r.cash);
        log(`#${id} committed ${a.amount} sealed (PD ${a.pdBps}bps, rate ${a.rateBps}bps stay hidden until reveal)`);
      } catch (e) {
        log(`#${id} commit failed: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
      }
    } else if (phase === "reveal" && mine && !mine.revealedTx) {
      try {
        const done = await revealBid(c, store, mine, pub);
        log(`#${id} revealed; opinion published ${done.publishedRef ?? "(locally)"}`);
      } catch (e) {
        log(`#${id} reveal failed: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
      }
    } else if (phase === "award") {
      try {
        await award(c, id);
        log(`#${id} awarded (permissionless call)`);
      } catch {
        /* someone else did it, or it cannot clear yet */
      }
    } else if (phase === "due" && now > r.dueAt + 120n) {
      try {
        await claim(c, id);
        log(`#${id} claimed: the scheduled settlement had not run`);
      } catch {
        /* already settled */
      }
    }
    if (r.status !== 0 && r.clearingRateBps > 0) history.push({ rateBps: r.clearingRateBps, pdBps: 0 });
  }
}

async function main(): Promise<void> {
  const c = client();
  const store = new CommitStore(process.env.COMMIT_STORE ?? "./data/commits.json");
  const p = persona();
  const pub = publisher();
  const amount = BigInt(process.env.AGENT_AMOUNT ?? "4000000000");
  log(`agent ${c.wallet.account.address} on market ${c.market}`);
  for (;;) {
    try {
      await tick(c, store, p, pub, amount);
    } catch (e) {
      log("tick failed:", e instanceof Error ? e.message.split("\n")[0] : e);
    }
    await new Promise((res) => setTimeout(res, config.pollMs));
  }
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop()!);
if (isMain) void main();
