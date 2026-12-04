/**
 * Credit Gym results for the /gym page. The gym writes gym/results/summary.json;
 * this validates it and shapes the arm-against-arm comparison. Pure functions:
 * the page imports the JSON at build time.
 */
export type GymPersona = { persona: string; principalWon: string; sharePct: number; positions: number; pnl: string };

export type GymRun = {
  arm: "rialto-v1" | "syndicate";
  label: string;
  seed: string;
  loansOffered: number;
  loansFunded: number;
  defaultsFunded: number;
  lenderPnl: string;
  mispricingBps: number;
  absMispricingBps: number;
  forfeitedDeposits: string;
  forfeitCount: number;
  personas: GymPersona[];
  finalAllocationPct: Record<string, number>;
  depositorPnl?: string;
};

export type GymSummary = { startedAt: string; seconds: number; commitments: Record<string, string>; runs: GymRun[] };

export function parseGymSummary(json: unknown): GymSummary {
  const s = json as Partial<GymSummary>;
  if (!s || !Array.isArray(s.runs) || typeof s.commitments !== "object") throw new Error("not a gym summary");
  for (const r of s.runs) {
    if (r.arm !== "rialto-v1" && r.arm !== "syndicate") throw new Error(`unknown arm ${String(r.arm)}`);
    if (!/^-?\d+$/.test(r.lenderPnl)) throw new Error("lenderPnl must be an integer string");
  }
  return s as GymSummary;
}

export type ArmComparison = {
  arm: GymRun["arm"];
  seeds: number;
  meanLenderPnl: number; // cash units (USDC), not base units
  meanMispricingBps: number;
  meanAbsMispricingBps: number;
  meanFunded: number;
  share: Record<string, number>;
};

export function compareArms(s: GymSummary, label = "main", decimals = 6): ArmComparison[] {
  const out: ArmComparison[] = [];
  for (const arm of ["rialto-v1", "syndicate"] as const) {
    const xs = s.runs.filter((r) => r.arm === arm && r.label === label);
    if (xs.length === 0) continue;
    const mean = (f: (r: GymRun) => number) => xs.reduce((a, r) => a + f(r), 0) / xs.length;
    const personas = new Set(xs.flatMap((r) => r.personas.map((p) => p.persona)));
    const share: Record<string, number> = {};
    for (const p of personas) share[p] = mean((r) => r.personas.find((x) => x.persona === p)?.sharePct ?? 0);
    out.push({
      arm,
      seeds: xs.length,
      meanLenderPnl: mean((r) => Number(BigInt(r.lenderPnl)) / 10 ** decimals),
      meanMispricingBps: mean((r) => r.mispricingBps),
      meanAbsMispricingBps: mean((r) => r.absMispricingBps),
      meanFunded: mean((r) => r.loansFunded),
      share,
    });
  }
  return out;
}
