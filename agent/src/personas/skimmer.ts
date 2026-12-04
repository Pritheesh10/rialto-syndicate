import { rateForPd } from "../syndicate/pricing.js";
import { carefulPd, firstPages, readFeatures } from "./features.js";
import type { Assessment, BondContext, Persona } from "./types.js";

/** A cheap reader: two pages, then a number. Optimistic when the first pages say nothing bad. */
export class SkimmerPersona implements Persona {
  readonly name = "skimmer";
  readonly description = "Reads only the first two pages; assumes the best about anything it did not read.";

  constructor(private readonly pages = 2) {}

  async assess(document: string, ctx: BondContext): Promise<Assessment> {
    const seen = firstPages(document, this.pages);
    const f = readFeatures(seen);
    const found = carefulPd(f, ctx.loanEndsAt);
    // Silence on the first pages reads as good news to a skimmer.
    const pdBps = found.why === "seniority not established" ? 100 : found.pdBps;
    return {
      pdBps,
      rateBps: rateForPd(pdBps, ctx.termSeconds),
      amount: ctx.amount,
      rationale: `Read ${this.pages} pages. ${pdBps === 100 ? "nothing alarming on the first pages" : found.why}.`,
      flags: [],
    };
  }
}
