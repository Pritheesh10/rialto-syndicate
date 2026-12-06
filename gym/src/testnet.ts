import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, http, parseAbi, stringToHex, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bondOrder, seedCommitment } from "./seed.js";
import { defaults } from "./outcome.js";

/**
 * A Credit Gym batch on Hedera testnet (Syndicate arm).
 *
 * The local gym (runner.ts) is the main evidence: 3 seeds x 30 loans x 2 arms on anvil.
 * This batch runs the same default rule against the deployed SyndicateMarket, with
 * real HIP-1215 settlement and the real Scorebook:
 *
 *   - refuses to start unless keccak256(seed) is already on the HCS seed topic,
 *     so the seed was fixed before any loan in the batch existed
 *   - opens N short requests one after another against the testnet ATS bond; the
 *     underwriting agents (script/syndicate/run-agents.sh) commit, reveal and award
 *   - the borrower repays or walks away exactly as outcome.ts decides for bond i of
 *     the seed's order (archetype hidden PD); a walk-away is settled by the network's
 *     scheduled claim, and either way the Scorebook grades every lender
 *   - writes results/testnet-<label>.json and appends a table to results/TESTNET.md
 *
 * Limit, stated: testnet has one ATS bond, so every loan shows agents the same
 * prospectus; the archetype only sets the hidden PD the borrower follows.
 *
 *   env: .env at the repo root (BORROWER_KEY, BOND_ADDRESS, CASH_ADDRESS,
 *        SYNDICATE_MARKET_ADDRESS, SCOREBOOK_ADDRESS, GYM_SEED_TOPIC_ID, GYM_TESTNET_SEED)
 *   run: npx tsx src/testnet.ts [--loans 4] [--term 90] [--window 60] [--label batch1]
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const RESULTS = join(HERE, "..", "results");

function loadEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && m[2] !== "") env[m[1]!] = m[2]!;
  }
  return { ...env, ...Object.fromEntries(Object.entries(process.env).filter(([, v]) => v)) } as Record<string, string>;
}

function arg(name: string, dflt: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : dflt;
}

const marketAbi = parseAbi([
  "function open((address collateral,uint256 collateralAmount,address cash,uint256 principal,uint64 term,uint64 commitWindow,uint64 revealWindow,uint32 reserveRateBps,uint16 minFillBps,bytes32 docName,bytes32 fallbackDocHash) p) returns (uint256)",
  "function requests() view returns (uint256)",
  "function repay(uint256 id)",
  "function claim(uint256 id)",
  "function get(uint256 id) view returns ((address borrower,uint64 term,uint8 status,uint8 commits,uint8 members,address collateral,uint64 commitDeadline,bool docFromChain,address cash,uint64 revealDeadline,uint64 dueAt,uint32 reserveRateBps,uint32 clearingRateBps,uint16 minFillBps,uint256 collateralAmount,uint256 principal,uint256 funded,uint256 repayTotal,bytes32 docName,bytes32 docHash))",
]);
const erc20 = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function mint(address to, uint256 amount)",
  "function balanceOf(address) view returns (uint256)",
]);
const scorebookAbi = parseAbi([
  "function members() view returns (address[])",
  "function statsOf(address) view returns ((int256 skill,int256 pnl,uint256 loans,uint256 penalties,uint256 brierSum,uint256 weightSum))",
]);
const STATUS = ["Open", "Funded", "Repaid", "Defaulted", "Cancelled"];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

async function commitmentOnHcs(mirror: string, topic: string, commitment: Hex): Promise<{ seq: number; ts: string } | null> {
  let url: string | null = `${mirror}/topics/${topic}/messages?limit=100`;
  while (url) {
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = (await r.json()) as { messages: { message: string; sequence_number: number; consensus_timestamp: string }[]; links?: { next?: string | null } };
    for (const m of j.messages) {
      const text = Buffer.from(m.message, "base64").toString("utf8");
      if (text.includes(commitment) && text.includes("gym-seed-commitment")) return { seq: m.sequence_number, ts: m.consensus_timestamp };
    }
    url = j.links?.next ? `${mirror.replace(/\/api\/v1$/, "")}${j.links.next}` : null;
  }
  return null;
}

async function main() {
  const env = loadEnv();
  const need = (k: string) => {
    if (!env[k]) throw new Error(`${k} is not set in .env`);
    return env[k]!;
  };
  const rpc = env.HEDERA_TESTNET_RPC ?? "https://testnet.hashio.io/api";
  const mirror = env.MIRROR_NODE ?? "https://testnet.mirrornode.hedera.com/api/v1";
  const chain = defineChain({ id: 296, name: "Hedera Testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
  const market = need("SYNDICATE_MARKET_ADDRESS") as Address;
  const bond = need("BOND_ADDRESS") as Address;
  const cash = need("CASH_ADDRESS") as Address;
  const scorebook = need("SCOREBOOK_ADDRESS") as Address;
  const seed = BigInt(need("GYM_TESTNET_SEED"));
  const topic = need("GYM_SEED_TOPIC_ID");
  const loans = Number(arg("loans", "4"));
  const term = BigInt(arg("term", "90"));
  const window = BigInt(arg("window", "60"));
  const label = arg("label", `batch-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}`);
  const principal = BigInt(arg("principal", "10000000")); // 10 dUSD
  const collateral = BigInt(arg("collateral", "10000000000000000000")); // 10 bond units (18 decimals)
  const reserve = Number(arg("reserve", "157680313")); // the ceiling request #3 used: ~2.5% over a 50 s term

  const commitment = seedCommitment(seed);
  const anchored = await commitmentOnHcs(mirror, topic, commitment);
  if (!anchored) throw new Error(`commitment ${commitment} is not on HCS topic ${topic}; run agent/scripts/post-gym-seeds.ts --new first`);
  log(`seed commitment ${commitment} found on ${topic} #${anchored.seq} at ${anchored.ts}`);

  const borrower = privateKeyToAccount((need("BORROWER_KEY").startsWith("0x") ? need("BORROWER_KEY") : `0x${need("BORROWER_KEY")}`) as Hex);
  const pub = createPublicClient({ chain, transport: http() });
  const w = createWalletClient({ account: borrower, chain, transport: http() });
  const send = async (address: Address, abi: any, functionName: string, args: unknown[], gas = 1_500_000n) => {
    const hash = await w.writeContract({ address, abi, functionName, args, gas } as any);
    const rc = await pub.waitForTransactionReceipt({ hash });
    if (rc.status !== "success") throw new Error(`${functionName} reverted: ${hash}`);
    return hash;
  };

  // Hashio answers eth_call from the mirror node, a few seconds behind consensus:
  // a read straight after a write can revert or come back stale, so reads retry.
  const getReq = async (id: bigint): Promise<any> => {
    for (let k = 0; ; k++) {
      try {
        return await pub.readContract({ address: market, abi: marketAbi, functionName: "get", args: [id] });
      } catch (e) {
        if (k >= 12) throw e;
        await sleep(5_000);
      }
    }
  };
  // --existing 4,8,9 adopts requests this batch already opened (a restart after a crash) instead of opening duplicates
  const existingIds = arg("existing", "").split(",").filter(Boolean);
  const existingTx = arg("existing-tx", "").split(",");
  const existingRepay = arg("existing-repay", "").split(",");
  const existing = existingIds.length > 0;
  const retry = async <T>(f: () => Promise<T>): Promise<T> => {
    for (let k = 0; ; k++) {
      try {
        return await f();
      } catch (e) {
        if (k >= 12) throw e;
        await sleep(5_000);
      }
    }
  };

  const order = bondOrder(seed);
  const rows: Record<string, unknown>[] = [];
  if (!existing) await send(cash, erc20, "mint", [borrower.address, principal * BigInt(loans)]);

  for (let i = 0; i < loans; i++) {
    const arch = order[i]!;
    const willDefault = defaults(seed, i, arch.hiddenPdBps);
    let id: bigint;
    let openTx: string;
    if (i < existingIds.length) {
      id = BigInt(existingIds[i]!);
      openTx = existingTx[i] || "(opened before restart)";
    } else {
      await send(bond, erc20, "approve", [market, collateral]);
      const before = (await pub.readContract({ address: market, abi: marketAbi, functionName: "requests" })) as bigint;
      openTx = await send(market, marketAbi, "open", [
        {
          collateral: bond, collateralAmount: collateral, cash, principal, term, commitWindow: window, revealWindow: window,
          reserveRateBps: reserve, minFillBps: 10_000, docName: stringToHex("prospectus", { size: 32 }), fallbackDocHash: `0x${"0".repeat(64)}`,
        },
      ]);
      id = before;
    }
    log(`loan ${i} = request #${id} (${arch.key}, hidden PD ${arch.hiddenPdBps / 100}%, ${willDefault ? "borrower will default" : "borrower will repay"}) open ${openTx}`);

    // wait for the agents to commit, reveal and award
    let r = await getReq(id);
    const awardBy = Number(r.revealDeadline) + 240;
    while (r.status === 0 && Date.now() / 1000 < awardBy) {
      await sleep(10_000);
      r = await getReq(id);
    }
    log(`  #${id} ${STATUS[r.status]}: ${r.members} members, clearing ${r.clearingRateBps} bps, repay ${r.repayTotal}`);

    let repayTx: string | null = existingRepay[i] || null;
    if (r.status === 1 && !willDefault) {
      await send(cash, erc20, "approve", [market, r.repayTotal]);
      repayTx = await send(market, marketAbi, "repay", [id], 4_000_000n);
      log(`  repaid ${repayTx}`);
    } else if (r.status === 1) {
      // walk away; the HIP-1215 claim at dueAt + margin settles it
      while (r.status === 1 && Date.now() / 1000 < Number(r.dueAt) + 300) {
        await sleep(15_000);
        r = await getReq(id);
      }
      log(`  after due: ${STATUS[r.status]}${r.status === 1 ? " (schedule did not fire; agents will claim)" : " (settled by the network)"}`);
    }
    r = await getReq(id);
    rows.push({
      index: i, requestId: id.toString(), archetype: arch.key, hiddenPdBps: arch.hiddenPdBps, rule: willDefault ? "default" : "repay",
      status: STATUS[r.status], members: r.members, clearingRateBps: r.clearingRateBps, funded: r.funded.toString(),
      openTx, repayTx,
    });
  }

  const members = (await retry(() => pub.readContract({ address: scorebook, abi: scorebookAbi, functionName: "members" }))) as Address[];
  const league = [];
  for (const m of members) {
    const s = (await retry(() => pub.readContract({ address: scorebook, abi: scorebookAbi, functionName: "statsOf", args: [m] }))) as any;
    league.push({ member: m, skill: s.skill.toString(), pnl: s.pnl.toString(), loans: s.loans.toString(), penalties: s.penalties.toString() });
  }

  mkdirSync(RESULTS, { recursive: true });
  const result = { label, seedCommitment: commitment, hcs: { topic, sequence: anchored.seq, consensusTimestamp: anchored.ts }, market, bond, loans: rows, scorebook: league, finishedAt: new Date().toISOString(), seed: "private until published; reveal by adding it here" };
  writeFileSync(join(RESULTS, `testnet-${label}.json`), JSON.stringify(result, null, 2) + "\n");
  const md = [
    `\n## ${label}\n`,
    `Seed commitment \`${commitment}\` posted to HCS [${topic} #${anchored.seq}](https://hashscan.io/testnet/topic/${topic}) at ${anchored.ts}, before the first loan.\n`,
    "| # | request | archetype | rule | status | members | clearing (bps) | open | repay |",
    "|---|---|---|---|---|---|---|---|---|",
    ...rows.map((x: any) => `| ${x.index} | ${x.requestId} | ${x.archetype} | ${x.rule} | ${x.status} | ${x.members} | ${x.clearingRateBps} | [tx](https://hashscan.io/testnet/transaction/${x.openTx}) | ${x.repayTx ? `[tx](https://hashscan.io/testnet/transaction/${x.repayTx})` : "—"} |`),
    "",
    "Scorebook after the batch:",
    "",
    "| member | skill | P&L | loans | penalties |",
    "|---|---|---|---|---|",
    ...league.map((l) => `| ${l.member} | ${l.skill} | ${l.pnl} | ${l.loans} | ${l.penalties} |`),
    "",
  ].join("\n");
  const mdPath = join(RESULTS, "TESTNET.md");
  let prior = "";
  try {
    prior = readFileSync(mdPath, "utf8");
  } catch {
    prior = "# Credit Gym on Hedera testnet\n\nSyndicate arm only, against the deployed contracts. The local runs in RESULTS.md are the main evidence; these batches show the same rule settling on the real network. Testnet has one ATS bond, so agents see one prospectus; the archetype sets only the hidden PD the borrower bot follows.\n";
  }
  writeFileSync(mdPath, prior + md);
  log(`wrote results/testnet-${label}.json and results/TESTNET.md`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
