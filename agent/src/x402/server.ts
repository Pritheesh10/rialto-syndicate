import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { Transaction } from "@hashgraph/sdk";
import { keccak256, toBytes, type Hex } from "viem";
import { decodeHeader, encodeHeader, type Facilitator, type PaymentPayload, type PaymentRequirements, type ResourceInfo } from "./types.js";

export interface MemoShop {
  /** memoHash -> memo text. The hash must be keccak256 of the exact text. */
  memos: Map<string, string>;
  payTo: string;
  asset: string;
  network: string;
  /** The facilitator's fee-payer account (HttpFacilitator.feePayer). */
  feePayer: string;
  /** Price per memo, smallest units of `asset`. */
  price: bigint;
  facilitator: Facilitator;
  baseUrl: string;
  /**
   * Asked when /settle itself errors: did the payment's transaction reach consensus anyway?
   * On testnet Blocky402 once submitted a transfer and still answered /settle with an HTTP
   * error, so the buyer paid and got nothing. Default: look the id up on the mirror node.
   */
  confirm?: (txId: string) => Promise<boolean>;
}

const MIRRORS: Record<string, string> = {
  "hedera:testnet": "https://testnet.mirrornode.hedera.com/api/v1",
  "hedera:mainnet": "https://mainnet.mirrornode.hedera.com/api/v1",
};

/** "0.0.7162784@1796565497.184492439" -> did that transaction succeed, per the mirror node (retries ~30 s)? */
export function mirrorConfirm(network: string): (txId: string) => Promise<boolean> {
  return async (txId) => {
    const base = MIRRORS[network];
    if (!base) return false;
    const [acct, ts] = txId.split("@");
    const id = `${acct}-${(ts ?? "").replace(".", "-")}`;
    for (let k = 0; k < 8; k++) {
      await new Promise((r) => setTimeout(r, 4_000));
      const r = await fetch(`${base}/transactions/${id}`).catch(() => null);
      if (!r?.ok) continue;
      const j = (await r.json()) as { transactions?: { result: string }[] };
      return j.transactions?.[0]?.result === "SUCCESS";
    }
    return false;
  };
}

/** The transaction id the buyer's signed transfer will carry once submitted. */
export function payloadTxId(p: PaymentPayload): string | null {
  try {
    const id = Transaction.fromBytes(Buffer.from(p.payload.transaction, "base64")).transactionId;
    if (!id?.accountId || !id.validStart) return null;
    return `${id.accountId.toString()}@${id.validStart.seconds.toString()}.${id.validStart.nanos.toString().padStart(9, "0")}`;
  } catch {
    return null;
  }
}

export function memoHashOf(text: string): Hex {
  return keccak256(toBytes(text));
}

export function requirementsFor(shop: MemoShop): PaymentRequirements {
  return {
    scheme: "exact",
    network: shop.network,
    amount: shop.price.toString(),
    asset: shop.asset,
    payTo: shop.payTo,
    maxTimeoutSeconds: 120,
    extra: { feePayer: shop.feePayer },
  };
}

export function resourceFor(shop: MemoShop, hash: string): ResourceInfo {
  return {
    url: `${shop.baseUrl.replace(/\/$/, "")}/memo/${hash}`,
    description: "Full underwriting memo bound by hash to a Rialto Syndicate sealed bid",
    mimeType: "text/markdown",
  };
}

/** GET /memo/<keccak256> — 402 until paid, then the memo. */
export async function handle(shop: MemoShop, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const m = /^\/memo\/(0x[0-9a-fA-F]{64})$/.exec(req.url ?? "");
  if (req.method !== "GET" || !m) {
    res.writeHead(404).end();
    return;
  }
  const hash = (m[1] ?? "").toLowerCase();
  const memo = shop.memos.get(hash);
  if (memo === undefined || memoHashOf(memo) !== hash) {
    res.writeHead(404).end();
    return;
  }
  const reqs = requirementsFor(shop);
  const resource = resourceFor(shop, hash);
  const header = req.headers["x-payment"];
  const pay402 = (error: string) => {
    res.writeHead(402, { "content-type": "application/json" });
    res.end(JSON.stringify({ x402Version: 2, error, resource, accepts: [reqs] }));
  };
  if (typeof header !== "string") return pay402("X-PAYMENT header is required");

  let payload: PaymentPayload;
  try {
    payload = decodeHeader<PaymentPayload>(header);
  } catch {
    return pay402("X-PAYMENT is not valid base64 JSON");
  }
  const a = payload.accepted;
  if (payload.x402Version !== 2 || a?.scheme !== "exact" || a.network !== shop.network || a.payTo !== shop.payTo || a.amount !== reqs.amount || a.asset !== shop.asset)
    return pay402("payment does not match these requirements");

  const v = await shop.facilitator.verify(payload, reqs);
  if (!v.isValid) return pay402(v.invalidReason ?? "payment invalid");
  let s: { success: boolean; transaction?: string; network: string; payer?: string; errorReason?: string };
  try {
    s = await shop.facilitator.settle(payload, reqs);
  } catch (e) {
    // the facilitator may have submitted the transfer and failed only in answering
    const txId = payloadTxId(payload);
    const confirm = shop.confirm ?? mirrorConfirm(shop.network);
    if (!txId || !(await confirm(txId))) throw e;
    s = { success: true, transaction: txId, network: shop.network, ...(v.payer ? { payer: v.payer } : {}) };
  }
  if (!s.success) return pay402(s.errorReason ?? "settlement failed");

  res.writeHead(200, {
    "content-type": resource.mimeType,
    "x-payment-response": encodeHeader({ success: true, transaction: s.transaction, network: s.network, payer: s.payer }),
  });
  res.end(memo);
}

export function startMemoServer(shop: MemoShop, port: number): Promise<Server> {
  const server = createServer((req, res) => {
    handle(shop, req, res).catch((e) => {
      res.writeHead(500).end(String(e instanceof Error ? e.message : e));
    });
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}
