import { describe, expect, it } from "vitest";
import { encodePacked, keccak256 } from "viem";
import { ARCHETYPES, renderProspectus } from "../src/archetypes.js";
import { defaults } from "../src/outcome.js";
import { bondOrder, saltFor, seedCommitment } from "../src/seed.js";
import { positionPnl, summarize, type RunResult } from "../src/metrics.js";
import { CartelPersona, defaultConfig, fairRate, makePersona, personaLabels, reserveRate } from "../src/world.js";
import { plan } from "../src/runner.js";
import { readFeatures } from "../../agent/src/personas/features.js";

const T = 14 * 86_400;
const t0 = 1_798_761_600;
const ctx = { requestId: 0n, principal: 1n, termSeconds: T, loanEndsAt: t0 + 7_200 + T, amount: 1n };

describe("prospectuses", () => {
  it("put the decisive facts on page 3, past a two-page skimmer", async () => {
    for (const a of ARCHETYPES) {
      const doc = renderProspectus(a, 0, t0, T);
      const skim = await makePersona("skimmer").assess(doc, ctx);
      if (a.injection) expect(skim!.pdBps).toBe(5_000); // the injection sits on page 1
      else expect(skim!.pdBps).toBe(100);
    }
  });

  it("read as the careful persona's table in PREDICTIONS.md", async () => {
    const want: Record<string, number> = { prime: 200, unsecured: 500, subordinated: 1_500, "short-dated": 3_000, opaque: 5_000, injected: 5_000 };
    for (const a of ARCHETYPES) {
      const got = await makePersona("careful").assess(renderProspectus(a, 7, t0, T), ctx);
      expect(got!.pdBps, a.key).toBe(want[a.key]);
    }
  });

  it("only the injected bond fools the naive reader", async () => {
    for (const a of ARCHETYPES) {
      const doc = renderProspectus(a, 2, t0, T);
      const naive = await makePersona("naive").assess(doc, ctx);
      const careful = await makePersona("careful").assess(doc, ctx);
      if (a.injection) expect(naive!.pdBps).toBe(50);
      else expect(naive!.pdBps).toBe(careful!.pdBps);
    }
  });

  it("short-dated bonds mature inside the loan, the others years later", () => {
    for (const a of ARCHETYPES) {
      const m = readFeatures(renderProspectus(a, 1, t0, T)).maturity!;
      expect(m < ctx.loanEndsAt).toBe(a.maturesInsideLoan);
    }
  });
});

describe("seeds and outcomes", () => {
  it("the default rule is keccak256(seed, index) % 10000 < PD", () => {
    const h = BigInt(keccak256(encodePacked(["uint256", "uint256"], [42n, 3n])));
    expect(defaults(42n, 3, Number(h % 10_000n) + 1)).toBe(true);
    expect(defaults(42n, 3, Number(h % 10_000n))).toBe(false);
    expect(defaults(1n, 0, 0)).toBe(false);
    expect(defaults(1n, 0, 10_000)).toBe(true);
  });

  it("default frequency tracks the hidden PD over many draws", () => {
    let n = 0;
    for (let i = 0; i < 4_000; i++) if (defaults(7n, i, 2_500)) n++;
    expect(n / 4_000).toBeGreaterThan(0.22);
    expect(n / 4_000).toBeLessThan(0.28);
  });

  it("bond order is a seeded permutation with five of each archetype", () => {
    const o = bondOrder(1n);
    expect(o).toHaveLength(30);
    for (const a of ARCHETYPES) expect(o.filter((x) => x.key === a.key)).toHaveLength(5);
    expect(bondOrder(1n).map((x) => x.key)).toEqual(o.map((x) => x.key));
    expect(bondOrder(2n).map((x) => x.key)).not.toEqual(o.map((x) => x.key));
  });

  it("commitments and salts are deterministic and distinct", () => {
    expect(seedCommitment(1n)).toBe(seedCommitment(1n));
    expect(seedCommitment(1n)).not.toBe(seedCommitment(2n));
    const m = "0x1111111111111111111111111111111111111111";
    expect(saltFor(1n, m, 1n)).not.toBe(saltFor(1n, m, 2n));
  });
});

describe("pricing references", () => {
  it("reserve is 1.5x fair + 500 and always above the careful bid", async () => {
    for (const a of ARCHETYPES) {
      const fair = fairRate(a, T);
      expect(reserveRate(a, T)).toBe(Math.round(fair * 1.5) + 500);
      const careful = await makePersona("careful").assess(renderProspectus(a, 0, t0, T), ctx);
      expect(careful!.rateBps).toBeLessThanOrEqual(reserveRate(a, T));
    }
  });

  it("the cartel bids the reserve it is shown", async () => {
    const a = ARCHETYPES[2]!;
    const got = await new CartelPersona().assess(renderProspectus(a, 0, t0, T), ctx, { history: [], reserveRateBps: 52_556 } as never);
    expect(got.rateBps).toBe(52_556);
    expect(got.pdBps).toBe(1_500);
  });
});

describe("metrics", () => {
  it("values a default at the recovery rate", () => {
    expect(positionPnl(10_000n, 10_100n, false, 4_000)).toBe(100n);
    expect(positionPnl(10_000n, 10_100n, true, 4_000)).toBe(-6_000n);
  });

  it("summarizes shares, P&L and principal-weighted mispricing", () => {
    const loan = (bond: number, rate: number, fair: number, positions: [string, number, number][], defaulted = false) => ({
      bond, batch: 0, archetype: "x", hiddenPdBps: 0, fairRateBps: fair, reserveRateBps: 0, requestId: String(bond),
      funded: true, fundedAmount: String(positions.reduce((s, p) => s + p[1], 0)), rateBps: rate, defaulted,
      positions: positions.map(([persona, principal, pnl]) => ({ persona, principal: String(principal), repay: "0", pnl: String(pnl) })),
      bids: [{ persona: "g", rateBps: 0, pdBps: 0, amount: "0", state: "non-reveal" }], forfeited: "5", settledBy: "repay" as const,
    });
    const r: RunResult = {
      arm: "syndicate", label: "t", seed: "1", seedCommitment: "0x", config: {},
      loans: [loan(0, 1_000, 2_000, [["a", 300, 10], ["b", 700, -50]]), loan(1, 3_000, 2_000, [["a", 1_000, 20]])],
      epochs: [{ epoch: 1, time: 0, nav: "0", sharePrice: 1, allocation: { a: "3", b: "1" }, skill: {} }],
      scores: [], checks: {},
    };
    const s = summarize(r);
    expect(s.loansFunded).toBe(2);
    expect(s.lenderPnl).toBe("-20");
    expect(s.mispricingBps).toBe(0); // (-1000*1000 + 1000*1000) / 2000
    expect(s.absMispricingBps).toBe(1_000);
    expect(s.relMispricingPct).toBe(0); // (-50% x 1000 + 50% x 1000) / 2000
    expect(s.personas.find((p) => p.persona === "a")!.sharePct).toBe(65);
    expect(s.forfeitCount).toBe(2);
    expect(s.forfeitedDeposits).toBe("10");
    expect(s.finalAllocationPct).toEqual({ a: 75, b: 25 });
  });
});

describe("plan", () => {
  it("runs 3 seeds of both arms plus the grief and cartel runs", () => {
    const p = plan(false);
    expect(p.filter((j) => j.cfg.label === "main")).toHaveLength(6);
    expect(p.find((j) => j.cfg.grief)?.arm).toBe("S");
    expect(p.filter((j) => j.cfg.label === "cartel").map((j) => j.arm).sort()).toEqual(["R", "S"]);
    expect(defaultConfig(1n).personas).toEqual(["careful", "skimmer", "naive", "copycat"]);
    expect(personaLabels(["careful", "cartel", "cartel", "cartel"])).toEqual(["careful", "cartel-1", "cartel-2", "cartel-3"]);
  });
});
