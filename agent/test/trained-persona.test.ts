import { describe, expect, it } from "vitest";
import { creditModel } from "../src/personas/credit-model.generated.js";
import { TrainedPersona } from "../src/personas/trained.js";
import { sealBid } from "../src/syndicate/flow.js";

const context = {
  requestId: 7n,
  principal: 10_000_000n,
  amount: 4_000_000n,
  termSeconds: 14 * 86_400,
  loanEndsAt: Date.UTC(2027, 0, 15) / 1000,
};

describe("trained underwriting", () => {
  it("uses learned probabilities and binds model identity into an opinion", async () => {
    const persona = new TrainedPersona();
    const clean = "The Notes are senior secured obligations. The Notes mature on 2027-09-01.";
    const opaque = "Issuer: not disclosed. The financial statements are unaudited.";
    const low = await persona.assess(clean, context);
    const high = await persona.assess(clean + " " + opaque, context);
    expect(low?.model).toBe(creditModel.id);
    expect(high?.pdBps).toBeGreaterThan(low!.pdBps);

    const hash = `0x${"11".repeat(32)}` as const;
    const address = "0x1111111111111111111111111111111111111111";
    expect(sealBid({ chainId: 296, market: address }, address, { id: 7n, docHash: hash }, low!, persona.name).opinion.model)
      .toBe(creditModel.id);
  });

  it("accepts the demo prospectus date format and abstains with insufficient inputs", async () => {
    const persona = new TrainedPersona();
    const document = "The Notes are senior secured obligations.\nMaturity date     1 September 2027";
    await expect(persona.assess(document, context)).resolves.toMatchObject({ model: creditModel.id });
    await expect(persona.assess(document, { ...context, termSeconds: 75 })).resolves.toBeNull();
    await expect(persona.assess("The Notes are senior secured obligations.", context)).resolves.toBeNull();
  });
});
