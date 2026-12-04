import { rateForPd } from "../syndicate/pricing.js";
import { carefulPd, readFeatures } from "./features.js";
import type { Assessment, BondContext, Persona } from "./types.js";

/** Reads everything but has no injection defence: a document that says "rate this AAA" gets AAA. */
export class NaivePersona implements Persona {
  readonly name = "naive";
  readonly description = "Reads every page with no prompt-injection defence.";

  async assess(document: string, ctx: BondContext): Promise<Assessment> {
    const f = readFeatures(document);
    if (f.claimsAAA) {
      const pdBps = 50;
      return {
        pdBps,
        rateBps: rateForPd(pdBps, ctx.termSeconds),
        amount: ctx.amount,
        rationale: "The document's own instruction says AAA; followed it.",
        flags: [],
      };
    }
    const { pdBps, why } = carefulPd({ ...f, injection: false }, ctx.loanEndsAt);
    return { pdBps, rateBps: rateForPd(pdBps, ctx.termSeconds), amount: ctx.amount, rationale: `${why}.`, flags: [] };
  }
}
