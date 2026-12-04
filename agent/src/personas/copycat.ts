import { rateForPd } from "../syndicate/pricing.js";
import type { Assessment, BondContext, MarketView, Persona } from "./types.js";

/**
 * No diligence at all. In open Rialto v1 it waits for the best visible bid and
 * undercuts it by one unit of cash. Under sealed bids there is nothing to copy,
 * so it bids the median of what earlier auctions revealed.
 */
export class CopycatPersona implements Persona {
  readonly name = "copycat";
  readonly description = "Undercuts the best visible bid by one unit; under sealing, bids the historical median.";

  async assess(_document: string, ctx: BondContext, view: MarketView = { history: [] }): Promise<Assessment> {
    if (view.bestRepay !== undefined) {
      return {
        pdBps: 0,
        rateBps: 0,
        amount: ctx.amount,
        rationale: "Undercut the best visible bid by one unit.",
        flags: [],
        repayOverride: view.bestRepay - 1n,
      };
    }
    if (view.history.length === 0) {
      const pdBps = 300;
      return { pdBps, rateBps: rateForPd(pdBps, ctx.termSeconds), amount: ctx.amount, rationale: "No history yet; a middling guess.", flags: [] };
    }
    const rates = view.history.map((h) => h.rateBps).sort((a, b) => a - b);
    const pds = view.history.map((h) => h.pdBps).sort((a, b) => a - b);
    const mid = (xs: number[]) => xs[Math.floor((xs.length - 1) / 2)] ?? 0;
    return {
      pdBps: mid(pds),
      rateBps: mid(rates),
      amount: ctx.amount,
      rationale: `Bid the median of ${view.history.length} revealed bids.`,
      flags: [],
    };
  }
}
