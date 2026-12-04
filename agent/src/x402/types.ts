/**
 * x402: pay-per-request over HTTP 402 (tier 4, M6).
 *
 * An underwriter publishes only a one-paragraph rationale on HCS. Its full
 * memo is hashed into that rationale (`memoHash`) and sold here, so later
 * auctions on the same bond cannot copy deep diligence for free, and a buyer
 * can check the memo it paid for is the one the bid was bound to.
 *
 * Shapes follow the x402 v1 spec (PaymentRequirements / X-PAYMENT /
 * X-PAYMENT-RESPONSE, facilitator /verify and /settle). The Hedera payload is a
 * signed transfer the facilitator (e.g. Blocky402) submits. Verify the exact
 * Hedera scheme against the facilitator before mainnet use (PROGRESS.md).
 */
export interface PaymentRequirements {
  scheme: "exact";
  network: string; // e.g. "hedera-testnet"
  maxAmountRequired: string; // smallest units of `asset`
  resource: string;
  description: string;
  mimeType: string;
  payTo: string; // seller account, 0.0.x
  maxTimeoutSeconds: number;
  asset: string; // HTS token id, 0.0.x
  extra?: Record<string, unknown>;
}

export interface PaymentPayload {
  x402Version: 1;
  scheme: "exact";
  network: string;
  payload: { transaction: string } & Record<string, unknown>;
}

export interface VerifyResult {
  isValid: boolean;
  invalidReason?: string;
  payer?: string;
}

export interface SettleResult {
  success: boolean;
  transaction?: string;
  network: string;
  payer?: string;
  errorReason?: string;
}

export interface Facilitator {
  verify(p: PaymentPayload, r: PaymentRequirements): Promise<VerifyResult>;
  settle(p: PaymentPayload, r: PaymentRequirements): Promise<SettleResult>;
}

export const encodeHeader = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString("base64");
export const decodeHeader = <T>(h: string): T => JSON.parse(Buffer.from(h, "base64").toString("utf8")) as T;
