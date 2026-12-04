import { createPublicClient, http, keccak256, type Address, type Hex } from "viem";
import { syndicateMarketAbi } from "./abi.js";

/**
 * Does every revealed bid's opinion exist, unchanged, on the opinion topic?
 *
 * The Syndicate version of Rialto's script/verify-reasoning.sh. In Rialto a bid
 * carries the hash of reasoning published *before* it. Here the opinion stays
 * private until reveal (publishing it early is what let copycats copy), so the
 * order is different but the claim is as strong: `opinionHash` is inside the
 * commit hash, fixed on chain at commit time, and reveal proves the opinion
 * hashes to it. The check below closes the loop from cold: read each revealed
 * commitment's `opinionHash` off the chain first, then look for the consensus
 * message whose bytes hash to it.
 *
 *   npx tsx src/syndicate/verify.ts <requestId>     (or script/syndicate/verify-opinions.sh)
 */

export interface TopicMessage {
  sequence: number;
  consensusAt: string;
  body: Uint8Array;
}

export interface CommitmentLike {
  member: Address;
  state: number;
  opinionHash: Hex;
}

export interface OpinionMatch {
  member: Address;
  opinionHash: Hex;
  state: "matched" | "missing" | "not-revealed";
  sequence?: number;
  consensusAt?: string;
}

const REVEALED = 1;
const FAILED = 3; // revealed, then the cash transfer failed: the opinion was still opened

export function matchOpinions(cs: readonly CommitmentLike[], messages: readonly TopicMessage[]): OpinionMatch[] {
  const byHash = new Map<string, TopicMessage>();
  for (const m of messages) {
    const h = keccak256(m.body).toLowerCase();
    const prev = byHash.get(h);
    if (!prev || m.sequence < prev.sequence) byHash.set(h, m); // earliest wins
  }
  return cs.map((c) => {
    if (c.state !== REVEALED && c.state !== FAILED) return { member: c.member, opinionHash: c.opinionHash, state: "not-revealed" };
    const m = byHash.get(c.opinionHash.toLowerCase());
    return m
      ? { member: c.member, opinionHash: c.opinionHash, state: "matched", sequence: m.sequence, consensusAt: m.consensusAt }
      : { member: c.member, opinionHash: c.opinionHash, state: "missing" };
  });
}

/** Mirror-node messages, with chunked messages joined back together (the hash is over the whole message). */
export function joinChunks(
  raw: { sequence_number: number; consensus_timestamp: string; message: string; chunk_info?: { number?: number; initial_transaction_id?: { account_id?: string; transaction_valid_start?: string } } | null }[],
): TopicMessage[] {
  const groups = new Map<string, { n: number; seq: number; at: string; bytes: Buffer }[]>();
  for (const m of raw) {
    const origin = m.chunk_info?.initial_transaction_id;
    const key = origin ? `${origin.account_id}@${origin.transaction_valid_start}` : `seq:${m.sequence_number}`;
    const g = groups.get(key) ?? [];
    g.push({ n: m.chunk_info?.number ?? 1, seq: m.sequence_number, at: m.consensus_timestamp, bytes: Buffer.from(m.message, "base64") });
    groups.set(key, g);
  }
  return [...groups.values()].map((parts) => {
    parts.sort((a, b) => a.n - b.n);
    return {
      sequence: Math.min(...parts.map((p) => p.seq)),
      consensusAt: parts.map((p) => p.at).sort()[0]!,
      body: new Uint8Array(Buffer.concat(parts.map((p) => p.bytes))),
    };
  });
}

async function main(): Promise<void> {
  const id = BigInt(process.argv[2] ?? "");
  const market = process.env.SYNDICATE_MARKET_ADDRESS as Address | undefined;
  const topic = process.env.SYNDICATE_OPINION_TOPIC_ID;
  const rpc = process.env.HEDERA_TESTNET_RPC ?? "https://testnet.hashio.io/api";
  const mirror = process.env.MIRROR_NODE ?? "https://testnet.mirrornode.hedera.com/api/v1";
  if (!market || !topic) throw new Error("set SYNDICATE_MARKET_ADDRESS and SYNDICATE_OPINION_TOPIC_ID in .env");

  const pub = createPublicClient({ transport: http(rpc) });
  const cs = (await pub.readContract({ address: market, abi: syndicateMarketAbi, functionName: "commitmentsOf", args: [id] })) as readonly CommitmentLike[];
  const res = await fetch(`${mirror}/topics/${topic}/messages?limit=100&order=desc`);
  if (!res.ok) throw new Error(`mirror node answered ${res.status}`);
  const json = (await res.json()) as { messages: Parameters<typeof joinChunks>[0] };
  const out = matchOpinions(cs, joinChunks(json.messages));

  console.log(`request ${id}: ${cs.length} commitment(s)`);
  for (const m of out) {
    const where = m.state === "matched" ? `sequence ${m.sequence} at ${m.consensusAt}` : "";
    console.log(`  ${m.member}  ${m.state.padEnd(12)} ${m.opinionHash.slice(0, 18)}…  ${where}`);
  }
  if (out.some((m) => m.state === "missing")) process.exit(1);
}

if (process.argv[1]?.endsWith("verify.ts")) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
