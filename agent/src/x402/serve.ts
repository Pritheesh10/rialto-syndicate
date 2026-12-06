import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { HttpFacilitator } from "./facilitator.js";
import { memoHashOf, startMemoServer } from "./server.js";

/**
 * Sell this agent's full underwriting memos over x402 (npm run memo-server).
 *
 * Every *.md file in MEMO_DIR is offered at /memo/<keccak256 of its bytes>; the
 * same hash goes into the opinion's `memoHash`, so a buyer can check that the
 * memo it paid for is the one the sealed bid was bound to. Payment is verified
 * and settled by the facilitator (Blocky402 on Hedera testnet), never here.
 *
 * Env: X402_PAY_TO (0.0.x), X402_ASSET (HTS token id, e.g. testnet USDC),
 * X402_PRICE (smallest units), X402_NETWORK (default hedera-testnet),
 * X402_FACILITATOR_URL, X402_PUBLIC_URL, X402_PORT (default 4021), MEMO_DIR (default ./data/memos).
 */
const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`set ${k} in .env (see .env.example)`);
  return v;
};

const dir = process.env.MEMO_DIR ?? "./data/memos";
const memos = new Map<string, string>();
for (const f of readdirSync(dir).filter((x) => x.endsWith(".md"))) {
  const text = readFileSync(join(dir, f), "utf8");
  memos.set(memoHashOf(text).toLowerCase(), text);
}
const port = Number(process.env.X402_PORT ?? 4021);
const network = process.env.X402_NETWORK ?? "hedera:testnet";
const facilitator = new HttpFacilitator(process.env.X402_FACILITATOR_URL || "https://api.testnet.blocky402.com");
await startMemoServer(
  {
    memos,
    payTo: need("X402_PAY_TO"),
    asset: process.env.X402_ASSET ?? "0.0.0",
    network,
    feePayer: await facilitator.feePayer(network),
    price: BigInt(need("X402_PRICE")),
    facilitator,
    baseUrl: process.env.X402_PUBLIC_URL ?? `http://localhost:${port}`,
  },
  port,
);
console.log(`[x402] ${memos.size} memo(s) on :${port}`);
for (const h of memos.keys()) console.log(`  /memo/${h}`);
