import { config as loadEnv } from "dotenv";
loadEnv({ path: new URL("../../.env", import.meta.url) });
loadEnv();
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { Client, PrivateKey, TopicCreateTransaction, TopicMessageSubmitTransaction } from "@hashgraph/sdk";
import { seedCommitment } from "../../gym/src/seed.js";

/**
 * Anchor Credit Gym seed commitments on HCS.
 *
 *   npx tsx scripts/post-gym-seeds.ts [--new] [--posthoc 1,2,3]
 *
 * --new draws a random 256-bit seed, appends it to ../.env as GYM_TESTNET_SEED (private,
 * gitignored) and posts only its commitment, `kind: "commitment"`: the run has NOT
 * happened yet, and the testnet batch refuses to run a seed whose commitment is not on HCS.
 * Seeds given to --posthoc are posted as `kind: "posthoc-anchor"`: their runs already
 * happened on 4 Dec (gym/results/), and the message says so rather than pretending
 * otherwise. The seed values themselves stay private until results are published.
 *
 * env: PRIVATE_KEY + HEDERA_ACCOUNT_ID (payer), optional GYM_SEED_TOPIC_ID (created if empty)
 * writes: gym/results/seed-commitments-hcs.json
 */

async function main() {
  const args = process.argv.slice(2);
  const ph = args.indexOf("--posthoc");
  const posthoc = ph >= 0 ? (args[ph + 1] ?? "").split(",").filter(Boolean) : [];
  const fresh: string[] = [];
  if (args.includes("--new")) {
    const seed = BigInt("0x" + randomBytes(32).toString("hex")).toString();
    appendFileSync("../.env", `
GYM_TESTNET_SEED=${seed}
`);
    fresh.push(seed);
  }
  if (fresh.length === 0 && posthoc.length === 0) throw new Error("usage: post-gym-seeds.ts [--new] [--posthoc 1,2,3]");

  const account = process.env.HEDERA_ACCOUNT_ID ?? process.env.OPERATOR_ACCOUNT_ID;
  const key = process.env.PRIVATE_KEY;
  if (!account || !key) throw new Error("HEDERA_ACCOUNT_ID and PRIVATE_KEY must be set");
  const client = Client.forTestnet().setOperator(account, PrivateKey.fromStringECDSA(key.replace(/^0x/, "")));

  let topic = process.env.GYM_SEED_TOPIC_ID ?? "";
  if (!topic) {
    const r = await (await new TopicCreateTransaction().setTopicMemo("Rialto Syndicate Credit Gym: seed commitments, posted before each run").execute(client)).getReceipt(client);
    topic = r.topicId!.toString();
    console.log(`GYM_SEED_TOPIC_ID=${topic}`);
  }

  const out = "../gym/results/seed-commitments-hcs.json";
  let record: { topic: string; messages: unknown[] } = { topic, messages: [] };
  try {
    record = JSON.parse(readFileSync(out, "utf8"));
    record.topic = topic;
  } catch {
    /* first run */
  }

  const post = async (seed: string, kind: "commitment" | "posthoc-anchor") => {
    const payload = {
      kind: `rialto-syndicate/gym-seed-${kind}@1`,
      seedLabel: kind === "posthoc-anchor" ? `seed ${seed}` : "testnet batch (seed private until results)",
      commitment: seedCommitment(BigInt(seed)),
      scheme: 'keccak256(abi.encodePacked("rialto-syndicate/gym-seed", uint256 seed))',
      note: kind === "commitment" ? "run not started; seed revealed with its results" : "run already happened on 4 Dec 2026 (gym/results); anchored after the fact",
    };
    const r = await (await new TopicMessageSubmitTransaction().setTopicId(topic).setMessage(JSON.stringify(payload)).execute(client)).getReceipt(client);
    const seq = r.topicSequenceNumber?.toString();
    console.log(`${kind} ${payload.seedLabel}: ${payload.commitment} -> ${topic} #${seq}`);
    record.messages.push({ ...payload, topic, sequence: seq, postedAt: new Date().toISOString() });
  };

  for (const s of posthoc) await post(s, "posthoc-anchor");
  for (const s of fresh) await post(s, "commitment");
  writeFileSync(out, JSON.stringify(record, null, 2) + "\n");
  console.log(`https://hashscan.io/testnet/topic/${topic}`);
  client.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
