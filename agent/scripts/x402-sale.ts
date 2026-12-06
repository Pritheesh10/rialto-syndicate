/**
 * One x402 memo sale on Hedera testnet, settled by the Blocky402 facilitator.
 *
 *   seller (payTo): the careful agent, which serves the memo over HTTP 402
 *   buyer: the naive agent, which signs a TransferTransaction whose payer account is
 *          the facilitator's fee payer; Blocky402 verifies, co-signs and submits it
 *
 *   usage: npx tsx scripts/x402-sale.ts [priceTinybars]      (default 1,000,000 = 0.01 HBAR)
 *   keys:  CAREFUL_ACCOUNT_ID, NAIVE_ACCOUNT_ID, NAIVE_AGENT_KEY in the root .env
 */
import { config as loadEnv } from "dotenv";
loadEnv({ path: new URL("../../.env", import.meta.url) });
loadEnv();
import type { AddressInfo } from "node:net";
import { buyMemo, hederaPayer } from "../src/x402/client.js";
import { HttpFacilitator } from "../src/x402/facilitator.js";
import { memoHashOf, startMemoServer } from "../src/x402/server.js";

const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is not set`);
  return v;
};
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);
const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";

const network = "hedera:testnet";
const facilitatorUrl = process.env.X402_FACILITATOR_URL || "https://api.testnet.blocky402.com";
const price = BigInt(process.argv[2] ?? "1000000");
const seller = need("CAREFUL_ACCOUNT_ID");
const buyer = need("NAIVE_ACCOUNT_ID");

// The memo restates the careful agent's published opinion (HCS 0.0.11739900 #24) for
// notes-market request #1. That bid was committed with memoHash 0, so this memo is not
// hash-bound to it; the sale demonstrates the payment rail, and the buyer still checks
// the bytes against the hash in the URL.
const memo = [
  "# Underwriting memo: notes-market request #1",
  "",
  "Market 0x96268Ff47D9E82B7F27e973f34a94AECA88512a8, member 0x1Aff272CCB09003218b2262922A8F0A134944b51 (careful).",
  "Document hash 0xbcef65bcc05930a40437ef62f4df6ef7f31e30be53fcc1ced62f653ba54050dc (the ATS bond's prospectus).",
  "",
  "Rationale as published on HCS 0.0.11739900 #24: Read all pages. senior secured, accounts not stated as audited. PD 4%.",
  "",
  "This memo was not hash-bound to the bid (its opinion carries memoHash 0).",
  "",
].join("\n");
const hash = memoHashOf(memo).toLowerCase();

const facilitator = new HttpFacilitator(facilitatorUrl);
const feePayer = await facilitator.feePayer(network);
log(`facilitator ${facilitatorUrl}, fee payer ${feePayer} for ${network}`);

const before = async (acct: string) => {
  const j = (await (await fetch(`${MIRROR}/accounts/${acct}`)).json()) as { balance: { balance: number } };
  return BigInt(j.balance.balance);
};
const sellerBefore = await before(seller);
const buyerBefore = await before(buyer);

const server = await startMemoServer(
  { memos: new Map([[hash, memo]]), payTo: seller, asset: "0.0.0", network, feePayer, price, facilitator, baseUrl: "http://127.0.0.1" },
  0,
);
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/memo/${hash}`;
log(`memo server ${url}, price ${price} tinybars to ${seller}`);

try {
  const first = await fetch(url);
  log(`unpaid request answered ${first.status}`);
  const out = await buyMemo(url, hederaPayer(buyer, need("NAIVE_AGENT_KEY")), price);
  log("memo received; bytes match its keccak256:", memoHashOf(out.memo).toLowerCase() === hash);
  log("X-PAYMENT-RESPONSE:", JSON.stringify(out.receipt));
  const txId = (out.receipt as { transaction?: string } | undefined)?.transaction;
  if (txId) {
    const [acct, ts] = txId.split("@");
    const mirrorId = `${acct}-${ts!.replace(".", "-")}`;
    for (let k = 0; k < 10; k++) {
      await new Promise((r) => setTimeout(r, 4000));
      const r = await fetch(`${MIRROR}/transactions/${mirrorId}`);
      if (!r.ok) continue;
      const t = ((await r.json()) as { transactions: { result: string; transfers: { account: string; amount: number }[] }[] }).transactions[0]!;
      log(`mirror: ${t.result}; https://hashscan.io/testnet/transaction/${mirrorId}`);
      for (const x of t.transfers.filter((x) => [seller, buyer, feePayer].includes(x.account))) log(`  ${x.account} ${x.amount} tinybars`);
      break;
    }
  }
  log(`seller balance change ${(await before(seller)) - sellerBefore} tinybars, buyer ${(await before(buyer)) - buyerBefore} tinybars`);
} finally {
  server.close();
}
