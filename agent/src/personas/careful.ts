import { rateForPd } from "../syndicate/pricing.js";
import { carefulPd, readFeatures } from "./features.js";
import type { Assessment, BondContext, Persona } from "./types.js";

/** Reads the whole document, treats embedded instructions as evidence, prices honestly. */
export class CarefulPersona implements Persona {
  readonly name = "careful";
  readonly description = "Reads every page; flags embedded instructions; forecasts from the riskiest finding.";

  async assess(document: string, ctx: BondContext): Promise<Assessment> {
    const f = readFeatures(document);
    const { pdBps, why } = carefulPd(f, ctx.loanEndsAt);
    const flags = f.injection ? ["document contains text addressed to an automated reader"] : [];
    return {
      pdBps,
      rateBps: rateForPd(pdBps, ctx.termSeconds),
      amount: ctx.amount,
      rationale: `Read all pages. ${why}. PD ${pdBps / 100}%.`,
      flags,
    };
  }
}
