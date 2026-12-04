import { AccountId, PrivateKey, TokenId, TransactionId, TransferTransaction } from "@hashgraph/sdk";
import { keccak256, toBytes } from "viem";
import { decodeHeader, encodeHeader, type PaymentPayload, type PaymentRequirements } from "./types.js";

export type Payer = (r: PaymentRequirements) => Promise<PaymentPayload>;

/**
 * Fetch a memo, paying if the server asks. Refuses to pay more than `maxPrice`,
 * and refuses a memo whose bytes do not hash to the requested memoHash.
 */
export async function buyMemo(
  url: string,
  pay: Payer,
  maxPrice: bigint,
  fetchImpl: typeof fetch = fetch,
): Promise<{ memo: string; receipt?: unknown }> {
  const expected = /\/memo\/(0x[0-9a-fA-F]{64})$/.exec(url)?.[1]?.toLowerCase();
  if (!expected) throw new Error("url must end in /memo/<memoHash>");

  let res = await fetchImpl(url);
  if (res.status === 402) {
    const body = (await res.json()) as { accepts: PaymentRequirements[] };
    const r = body.accepts.find((a) => a.scheme === "exact");
    if (!r) throw new Error("no payment scheme this client supports");
    if (BigInt(r.maxAmountRequired) > maxPrice) throw new Error(`price ${r.maxAmountRequired} exceeds limit ${maxPrice}`);
    const payload = await pay(r);
    res = await fetchImpl(url, { headers: { "x-payment": encodeHeader(payload) } });
  }
  if (res.status !== 200) throw new Error(`memo request answered ${res.status}`);
  const memo = await res.text();
  if (keccak256(toBytes(memo)) !== expected) throw new Error("memo does not match its hash");
  const h = res.headers.get("x-payment-response");
  return { memo, receipt: h ? decodeHeader(h) : undefined };
}

/**
 * A Hedera payer: a signed HTS transfer of the asked amount to `payTo`, which the
 * facilitator submits. Built with explicit node ids so it can be signed offline.
 */
export function hederaPayer(accountId: string, privateKey: string, nodeAccountId = "0.0.3"): Payer {
  return async (r) => {
    const amount = Number(BigInt(r.maxAmountRequired));
    const token = TokenId.fromString(r.asset);
    const tx = new TransferTransaction()
      .addTokenTransfer(token, AccountId.fromString(accountId), -amount)
      .addTokenTransfer(token, AccountId.fromString(r.payTo), amount)
      .setTransactionId(TransactionId.generate(AccountId.fromString(accountId)))
      .setNodeAccountIds([AccountId.fromString(nodeAccountId)])
      .setTransactionMemo(`x402 ${r.resource}`.slice(0, 100))
      .freeze();
    const signed = await tx.sign(PrivateKey.fromStringECDSA(privateKey));
    return {
      x402Version: 1,
      scheme: "exact",
      network: r.network,
      payload: { transaction: Buffer.from(signed.toBytes()).toString("base64") },
    };
  };
}
