import { rateForPd } from "../syndicate/pricing.js";
import { CREDIT_FEATURES, creditFeatures, probability } from "./credit-features.js";
import { creditModel } from "./credit-model.generated.js";
import type { Assessment, BondContext, Persona } from "./types.js";

export class TrainedPersona implements Persona {
  readonly name = "trained";
  readonly description = "Logistic default probability model trained on synthetic Credit Gym outcomes.";

  async assess(document: string, ctx: BondContext): Promise<Assessment | null> {
    if (ctx.termSeconds !== creditModel.horizonSeconds) return null;
    const features = creditFeatures(document, ctx.loanEndsAt);
    if (!features) return null;

    const pdBps = Math.round(probability(creditModel.weights, features) * 10_000);
    const facts = CREDIT_FEATURES.filter((_, i) => features[i]);
    return {
      pdBps,
      rateBps: rateForPd(pdBps, ctx.termSeconds),
      amount: ctx.amount,
      rationale: `Synthetic 14-day default forecast. Detected: ${facts.join("; ")}.`,
      flags: facts.includes("document addresses an automated reader") ? ["document contains text addressed to an automated reader"] : [],
      model: creditModel.id,
    };
  }
}
