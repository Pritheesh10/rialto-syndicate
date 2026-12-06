import type { Facilitator, PaymentPayload, PaymentRequirements, SettleResult, VerifyResult } from "./types.js";

/** A facilitator reached over HTTP: Blocky402 (https://api.testnet.blocky402.com) or any x402 v2 facilitator. */
export class HttpFacilitator implements Facilitator {
  constructor(private readonly baseUrl: string, private readonly fetchImpl: typeof fetch = fetch) {}

  private url(path: string): string {
    return `${this.baseUrl.replace(/\/$/, "")}${path}`;
  }

  private async post<T>(path: string, p: PaymentPayload, r: PaymentRequirements): Promise<T> {
    const res = await this.fetchImpl(this.url(path), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ x402Version: 2, paymentPayload: p, paymentRequirements: r }),
    });
    if (!res.ok) throw new Error(`facilitator ${path} answered ${res.status}: ${await res.text()}`);
    return (await res.json()) as T;
  }

  /** The facilitator's fee-payer account for a network, read from GET /supported. */
  async feePayer(network: string): Promise<string> {
    const res = await this.fetchImpl(this.url("/supported"));
    if (!res.ok) throw new Error(`facilitator /supported answered ${res.status}`);
    const j = (await res.json()) as { kinds: { scheme: string; network: string; extra?: { feePayer?: string } }[] };
    const k = j.kinds.find((x) => x.scheme === "exact" && x.network === network);
    if (!k?.extra?.feePayer) throw new Error(`facilitator does not support exact on ${network}`);
    return k.extra.feePayer;
  }

  verify(p: PaymentPayload, r: PaymentRequirements): Promise<VerifyResult> {
    return this.post<VerifyResult>("/verify", p, r);
  }

  settle(p: PaymentPayload, r: PaymentRequirements): Promise<SettleResult> {
    return this.post<SettleResult>("/settle", p, r);
  }
}
