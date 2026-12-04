/**
 * From a default forecast to an interest rate.
 *
 * A lender that believes a loan defaults with probability `p`, and loses `L` of
 * the principal when it does, breaks even over the term at a return `r` where
 *
 *     (1 - p)(1 + r) + p(1 - L) = 1 + m_term      =>      r = (p*L + m_term) / (1 - p)
 *
 * `m_term` is the margin it wants over the term. The rate is that return,
 * annualised. Everything here is integer basis points so it matches the chain.
 *
 * The same function prices the gym's "fair rate" from the hidden PD, which is
 * how mispricing is measured: |clearing rate - fairRate(true PD)|.
 */

export const BPS = 10_000;
export const YEAR = 365 * 24 * 60 * 60;

export interface PricingParams {
  /** Loss given default, bps of principal. Oracle-free systems cannot score it; it is an assumption. */
  lgdBps: number;
  /** Annual margin over expected loss, bps. */
  marginBps: number;
}

export const DEFAULT_PRICING: PricingParams = { lgdBps: 6_000, marginBps: 300 };

/** Annual rate in bps that breaks even on a forecast PD, plus margin. Capped to uint32. */
export function rateForPd(pdBps: number, termSeconds: number, p: PricingParams = DEFAULT_PRICING): number {
  if (termSeconds <= 0) throw new Error("term must be positive");
  const pd = Math.min(Math.max(pdBps, 0), BPS - 1) / BPS;
  const lgd = p.lgdBps / BPS;
  const mTerm = (p.marginBps / BPS) * (termSeconds / YEAR);
  const r = (pd * lgd + mTerm) / (1 - pd);
  const annual = r * (YEAR / termSeconds) * BPS;
  return Math.min(Math.max(1, Math.round(annual)), 0xffffffff);
}

/** Interest on a principal at an annual rate, rounded down, exactly as SyndicateMarket.interest. */
export function interest(principal: bigint, rateBps: number, termSeconds: bigint): bigint {
  return (principal * BigInt(rateBps) * termSeconds) / (BigInt(BPS) * BigInt(YEAR));
}

/** The whole repayment at a rate: what Rialto v1 bids as `repayAmount`. */
export function repayAt(principal: bigint, rateBps: number, termSeconds: bigint): bigint {
  return principal + interest(principal, rateBps, termSeconds);
}

/** Inverse of repayAt, rounded down. Mirrors RialtoMarket.rateBps without the uint16 cap. */
export function rateOfRepay(principal: bigint, repay: bigint, termSeconds: bigint): number {
  if (repay <= principal || principal === 0n || termSeconds === 0n) return 0;
  return Number(((repay - principal) * BigInt(BPS) * BigInt(YEAR)) / (principal * termSeconds));
}
