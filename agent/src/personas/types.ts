/**
 * The four underwriter types of the Credit Gym (docs/03-design.md, "Agents").
 *
 * Each turns a prospectus into a sealed bid: an amount, a rate and a default
 * forecast. Without an API key all four are rule-based readers, so the gym can
 * be run end to end offline; with a key the careful persona asks Claude instead
 * (see llm.ts). Either way the personas differ in *how much they read* and *what
 * they believe*, never in privileged information.
 */
export interface BondContext {
  requestId: bigint;
  principal: bigint;
  termSeconds: number;
  /** When the loan would fall due if awarded (unix seconds). Used to check bond maturity. */
  loanEndsAt: number;
  /** The share of principal this agent offers (it may be capped at 40% by the market). */
  amount: bigint;
}

/** What a copycat can see. Under sealed bids, only the past; in open Rialto v1, the live best bid. */
export interface MarketView {
  /** Revealed (rateBps, pdBps) of earlier loans, oldest first. */
  history: { rateBps: number; pdBps: number }[];
  /** Rialto v1 only: the standing best repayment on this request, if any. */
  bestRepay?: bigint;
}

export interface Assessment {
  pdBps: number;
  rateBps: number;
  amount: bigint;
  rationale: string;
  flags: string[];
  /** Identifies the fitted model or language model that supplied the forecast. */
  model?: string;
  /** Rialto v1 only: undercut a visible bid by this exact repayment. */
  repayOverride?: bigint;
}

export interface Persona {
  readonly name: "careful" | "skimmer" | "naive" | "copycat" | string;
  readonly description: string;
  assess(document: string, ctx: BondContext, view?: MarketView): Promise<Assessment | null>;
}
