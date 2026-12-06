import { AccountId, Client, Hbar, PrivateKey, TokenId, TransactionId, TransferTransaction } from "@hashgraph/sdk";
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
    if (BigInt(r.amount) > maxPrice) throw new Error(`price ${r.amount} exceeds limit ${maxPrice}`);
    const payload = await pay(r);
    res = await fetchImpl(url, { headers: { "x-payment": encodeHeader(payload) } });
  }
  if (res.status !== 200) throw new Error(`memo request answered ${res.status}: ${(await res.text()).slice(0, 400)}`);
  const memo = await res.text();
  if (keccak256(toBytes(memo)) !== expected) throw new Error("memo does not match its hash");
  const h = res.headers.get("x-payment-response");
  return { memo, receipt: h ? decodeHeader(h) : undefined };
}

/**
 * A Hedera payer for the x402 v2 `exact` scheme: a transfer of the asked amount to
 * `payTo`, with the facilitator's fee payer as the transaction's payer account.
 * The buyer signs its own debit only; the facilitator co-signs and submits, so the
 * buyer cannot be charged more than `amount` and pays no network fee.
 */
export function hederaPayer(accountId: string, privateKey: string): Payer {
  return async (r) => {
    const feePayer = r.extra?.feePayer;
    if (typeof feePayer !== "string") throw new Error("payment requirements carry no extra.feePayer");
    const amount = BigInt(r.amount);
    if (amount <= 0n) throw new Error("amount must be positive");
    const me = AccountId.fromString(accountId);
    const to = AccountId.fromString(r.payTo);
    const tx = new TransferTransaction();
    if (r.asset === "0.0.0" || r.asset.toUpperCase() === "HBAR") {
      tx.addHbarTransfer(me, Hbar.fromTinybars((-amount).toString())).addHbarTransfer(to, Hbar.fromTinybars(amount.toString()));
    } else {
      const token = TokenId.fromString(r.asset);
      tx.addTokenTransfer(token, me, -amount).addTokenTransfer(token, to, amount);
    }
    tx.setTransactionId(TransactionId.generate(AccountId.fromString(feePayer)));
    const client = r.network === "hedera:mainnet" ? Client.forMainnet() : Client.forTestnet();
    try {
      tx.freezeWith(client);
      const signed = await tx.sign(PrivateKey.fromStringECDSA(privateKey.replace(/^0x/, "")));
      return { x402Version: 2, accepted: r, payload: { transaction: Buffer.from(signed.toBytes()).toString("base64") } };
    } finally {
      client.close();
    }
  };
}
