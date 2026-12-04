import { describe, expect, it } from "vitest";
import {
  allocationShares,
  armMeans,
  capitalFlows,
  leagueFromReplay,
  loanById,
  loanView,
  MAX_SHARE,
  pocketsByLoan,
  replay,
  shortHash,
  signedUsd,
  supplyCurve,
  usd,
} from "../lib/syndicate/replay";
import { monotonePath } from "../components/syndicate/path";
import { capLabelPosition } from "../components/syndicate/three/geometry";

describe("the replay agrees with the gym's own summary", () => {
  const run = replay.summary.runs.find((r) => r.arm === "syndicate" && r.label === "main" && r.seed === replay.source.seed)!;

  it("has the run it claims to be", () => {
    expect(run).toBeDefined();
    expect(replay.summary.commitments[replay.source.seed]).toBe(replay.source.commitment);
    expect(replay.loans).toHaveLength(run.loansOffered);
  });

  it("lender P&L summed from positions matches the summary", () => {
    const total = replay.loans.flatMap((l) => l.positions).reduce((s, p) => s + p.pnl, 0);
    expect(total).toBeCloseTo(Number(BigInt(run.lenderPnl)) / 1e6, 4);
  });

  it("funded and defaulted counts match", () => {
    expect(replay.loans.filter((l) => l.funded)).toHaveLength(run.loansFunded);
    expect(replay.loans.filter((l) => l.funded && l.defaulted)).toHaveLength(run.defaultsFunded);
  });

  it("every check of the run passed", () => {
    expect(Object.values(replay.checks).every(Boolean)).toBe(true);
  });
});

describe("loan views", () => {
  it("no member above 40% of principal, one uniform rate", () => {
    for (const l of replay.loans) {
      const v = loanView(l);
      expect(v.largestShare).toBeLessThanOrEqual(MAX_SHARE + 1e-9);
      if (l.funded) expect(v.fillPct).toBeCloseTo(1, 6);
      if (l.funded) expect(l.rateBps).toBeLessThanOrEqual(l.reserveRateBps);
    }
  });

  it("the supply curve's funded steps are exactly the positions, and the marginal bid is at the clearing rate", () => {
    for (const l of replay.loans.filter((x) => x.funded)) {
      const steps = supplyCurve(l);
      const funded = steps.filter((s) => s.filled);
      expect(funded.map((s) => s.persona).sort()).toEqual(l.positions.map((p) => p.persona).sort());
      expect(funded.every((s) => s.rateBps <= l.rateBps)).toBe(true);
      expect(steps.some((s) => s.marginal && s.rateBps === l.rateBps)).toBe(true);
      expect(steps.every((s) => s.capped <= replay.config.principal * MAX_SHARE)).toBe(true);
    }
  });

  it("finds loans by id", () => {
    expect(loanById(2)?.archetype).toBe("prime");
    expect(loanById(999)).toBeUndefined();
  });
});

describe("vault views", () => {
  it("allocation shares sum to one", () => {
    for (const e of replay.epochs) {
      const s = Object.values(allocationShares(e)).reduce((a, b) => a + b, 0);
      expect(s).toBeCloseTo(1, 9);
    }
  });

  it("capital flows run to the total lender P&L", () => {
    const f = capitalFlows(replay.loans);
    const total = replay.loans.flatMap((l) => l.positions).reduce((s, p) => s + p.pnl, 0);
    expect(f[f.length - 1]!.running).toBeCloseTo(total, 6);
  });

  it("one side pocket group per defaulted loan, and only those", () => {
    const g = pocketsByLoan(replay.vault.pockets);
    const defaulted = replay.loans.filter((l) => l.funded && l.defaulted).map((l) => l.id).sort((a, b) => a - b);
    expect(g.map((x) => x.loanId)).toEqual(defaulted);
    for (const x of g) expect(x.recovered).toBeLessThanOrEqual(x.slashed);
  });
});

describe("league and gym", () => {
  it("ranks by skill, highest first", () => {
    const l = leagueFromReplay();
    expect(l.map((x) => x.rank)).toEqual([1, 2, 3, 4]);
    for (let i = 1; i < l.length; i++) expect(l[i - 1]!.skill).toBeGreaterThanOrEqual(l[i]!.skill);
  });

  it("arm means reproduce the README headline", () => {
    const m = armMeans(replay.summary.runs);
    expect(Math.round(m.v1.lenderPnl)).toBe(-38616);
    expect(Math.round(m.syndicate.lenderPnl)).toBe(-391);
    expect(m.syndicate.funded).toEqual([30, 30, 30]);
  });
});

describe("formatting and drawing helpers", () => {
  it("formats money and hashes", () => {
    expect(usd(1234.5)).toBe("$1,234.50");
    expect(usd(-2, 0)).toBe("−$2");
    expect(signedUsd(5)).toBe("+5.00");
    expect(shortHash("0x" + "ab".repeat(32), 4, 4)).toBe("0xabab…abab");
    expect(shortHash(null)).toBe("—");
  });

  it("monotone path never overshoots a flat run", () => {
    const d = monotonePath([
      [0, 10],
      [10, 10],
      [20, 0],
    ]);
    expect(d.startsWith("M0,10")).toBe(true);
    // The first segment is flat, so both of its control points stay at y=10.
    const first = d.split("C")[1]!.split(",").map(Number);
    expect(first[1]).toBe(10);
    expect(first[3]).toBe(10);
  });

  it("places the 40% cap label in the lower right of the dial", () => {
    const p = capLabelPosition(0.4);
    expect(p.left).toBeGreaterThan(0.5);
    expect(p.top).toBeGreaterThan(0.5);
    expect(p.left).toBeLessThan(1);
    expect(p.top).toBeLessThan(1);
  });
});
