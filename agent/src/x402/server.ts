import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { keccak256, toBytes, type Hex } from "viem";
import { decodeHeader, encodeHeader, type Facilitator, type PaymentPayload, type PaymentRequirements } from "./types.js";

export interface MemoShop {
  /** memoHash -> memo text. The hash must be keccak256 of the exact text. */
  memos: Map<string, string>;
  payTo: string;
  asset: string;
  network: string;
  /** Price per memo, smallest units of `asset`. */
  price: bigint;
  facilitator: Facilitator;
  baseUrl: string;
}

export function memoHashOf(text: string): Hex {
  return keccak256(toBytes(text));
}

export function requirementsFor(shop: MemoShop, hash: string): PaymentRequirements {
  return {
    scheme: "exact",
    network: shop.network,
    maxAmountRequired: shop.price.toString(),
    resource: `${shop.baseUrl.replace(/\/$/, "")}/memo/${hash}`,
    description: "Full underwriting memo bound by hash to a Rialto Syndicate sealed bid",
    mimeType: "text/markdown",
    payTo: shop.payTo,
    maxTimeoutSeconds: 120,
    asset: shop.asset,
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
  const reqs = requirementsFor(shop, hash);
  const header = req.headers["x-payment"];
  const pay402 = (error: string) => {
    res.writeHead(402, { "content-type": "application/json" });
    res.end(JSON.stringify({ x402Version: 1, error, accepts: [reqs] }));
  };
  if (typeof header !== "string") return pay402("X-PAYMENT header is required");

  let payload: PaymentPayload;
  try {
    payload = decodeHeader<PaymentPayload>(header);
  } catch {
    return pay402("X-PAYMENT is not valid base64 JSON");
  }
  if (payload.scheme !== "exact" || payload.network !== shop.network) return pay402("unsupported scheme or network");

  const v = await shop.facilitator.verify(payload, reqs);
  if (!v.isValid) return pay402(v.invalidReason ?? "payment invalid");
  const s = await shop.facilitator.settle(payload, reqs);
  if (!s.success) return pay402(s.errorReason ?? "settlement failed");

  res.writeHead(200, {
    "content-type": reqs.mimeType,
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
