/**
 * x402: pay-per-request over HTTP 402 (tier 4, M6).
 *
 * An underwriter publishes only a one-paragraph rationale on HCS. Its full
 * memo is hashed into that rationale (`memoHash`) and sold here, so later
 * auctions on the same bond cannot copy deep diligence for free, and a buyer
 * can check the memo it paid for is the one the bid was bound to.
 *
 * Shapes follow x402 v2 as Blocky402 serves it on Hedera testnet (checked 6 Dec
 * against https://api.testnet.blocky402.com/supported): network "hedera:testnet",
 * `amount` in the asset's smallest unit ("0.0.0" = HBAR in tinybars), and the
 * facilitator's fee-payer account in `extra.feePayer`. The payload is a
 * TransferTransaction whose transaction id belongs to the fee payer: the buyer
 * signs only its own debit, the facilitator co-signs, pays the fee and submits.
 */
export interface PaymentRequirements {
  scheme: "exact";
  network: string; // CAIP-2, e.g. "hedera:testnet"
  amount: string; // smallest units of `asset`
  asset: string; // "0.0.0" for HBAR, or an HTS token id
  payTo: string; // seller account, 0.0.x
  maxTimeoutSeconds: number;
  extra: { feePayer: string } & Record<string, unknown>;
}

/** What the 402 body describes beside the requirements. */
export interface ResourceInfo {
  url: string;
  description: string;
  mimeType: string;
}

export interface PaymentPayload {
  x402Version: 2;
  accepted: PaymentRequirements;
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
