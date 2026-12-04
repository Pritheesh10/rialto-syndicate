import type { Facilitator, PaymentPayload, PaymentRequirements, SettleResult, VerifyResult } from "./types.js";

/** A facilitator reached over HTTP (Blocky402 or any x402 facilitator). */
export class HttpFacilitator implements Facilitator {
  constructor(private readonly baseUrl: string, private readonly fetchImpl: typeof fetch = fetch) {}

  private async post<T>(path: string, p: PaymentPayload, r: PaymentRequirements): Promise<T> {
    const res = await this.fetchImpl(`${this.baseUrl.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ x402Version: 1, paymentPayload: p, paymentRequirements: r }),
    });
    if (!res.ok) throw new Error(`facilitator ${path} answered ${res.status}`);
    return (await res.json()) as T;
  }

  verify(p: PaymentPayload, r: PaymentRequirements): Promise<VerifyResult> {
    return this.post<VerifyResult>("/verify", p, r);
  }

  settle(p: PaymentPayload, r: PaymentRequirements): Promise<SettleResult> {
    return this.post<SettleResult>("/settle", p, r);
  }
}
