/**
 * What the gym measures (docs/03-design.md, "Credit Gym"):
 *
 *   - who wins the loans (share of principal per persona),
 *   - lender P&L, with defaulted collateral valued at the recovery rate,
 *   - mispricing: the funded rate against the fair rate at the hidden PD,
 *     weighted by principal (negative = risk sold too cheap),
 *   - forfeited deposits (Syndicate),
 *   - the vault's allocation to each agent, epoch by epoch (Syndicate).
 *
 * Every number is computed from records read back from the chain, not from
 * what the runner intended to happen.
 */

export type Arm = "rialto-v1" | "syndicate";

export interface BidRecord {
  persona: string;
  rateBps: number;
  pdBps: number;
  amount: string;
  /** placed | revealed | non-reveal | failed | declined | not-better | rejected:<reason> */
  state: string;
  /** Syndicate: the sealed commit hash and the opinion hash bound into it, as read from the chain. */
  commitHash?: string;
  opinionHash?: string;
}

export interface PocketRecord {
  id: number;
  loanId: string;
  bond: number;
  persona: string;
  units: string;
  holderLoss: string;
  stakeSlashed: string;
  recovered: string;
  holderRecovered: string;
  stakeRestored: string;
}

export interface PositionRecord {
  persona: string;
  principal: string;
  repay: string;
  pnl: string;
}

export interface LoanRecord {
  bond: number;
  batch: number;
  archetype: string;
  hiddenPdBps: number;
  fairRateBps: number;
  reserveRateBps: number;
  requestId: string;
  funded: boolean;
  fundedAmount: string;
  rateBps: number;
  defaulted: boolean;
  positions: PositionRecord[];
  bids: BidRecord[];
  forfeited: string;
  settledBy: "repay" | "scheduled-claim" | "manual-claim" | "none";
}

export interface EpochRecord {
  epoch: number;
  time: number;
  nav: string;
  sharePrice: number;
  allocation: Record<string, string>;
  skill: Record<string, string>;
}

export interface ScoreRecord {
  persona: string;
  skill: string;
  pnl: string;
  loans: number;
  penalties: number;
  meanBrierBps2: number;
}

export interface RunResult {
  arm: Arm;
  label: string;
  seed: string;
  seedCommitment: string;
  config: Record<string, string | number | boolean | string[]>;
  loans: LoanRecord[];
  epochs: EpochRecord[];
  scores: ScoreRecord[];
  vault?: { pockets: PocketRecord[]; deposit: string; finalNav: string; pocketClaims: string; depositorPnl: string; stakesLost: string; feesEarned: string };
  checks: Record<string, boolean>;
}

export interface PersonaSummary {
  persona: string;
  principalWon: string;
  sharePct: number;
  positions: number;
  pnl: string;
}

export interface RunSummary {
  arm: Arm;
  label: string;
  seed: string;
  loansOffered: number;
  loansFunded: number;
  defaultsFunded: number;
  lenderPnl: string;
  /** Principal-weighted mean of (rate - fair), bps. */
  mispricingBps: number;
  /** Principal-weighted mean of |rate - fair|, bps. */
  absMispricingBps: number;
  /** Principal-weighted mean of (rate - fair) / fair, percent: what borrowers over- (or under-) paid relative to fair. */
  relMispricingPct: number;
  forfeitedDeposits: string;
  forfeitCount: number;
  personas: PersonaSummary[];
  /** Syndicate: final allocation share per persona, %. */
  finalAllocationPct: Record<string, number>;
  depositorPnl?: string;
}

const big = (s: string) => BigInt(s);

/** P&L of one position: interest if repaid; principal less recovery if defaulted. */
export function positionPnl(principal: bigint, repay: bigint, defaulted: boolean, recoveryBps: number): bigint {
  if (!defaulted) return repay - principal;
  return -principal + (principal * BigInt(recoveryBps)) / 10_000n;
}

export function summarize(r: RunResult): RunSummary {
  const funded = r.loans.filter((l) => l.funded);
  let total = 0n;
  const per = new Map<string, { won: bigint; n: number; pnl: bigint }>();
  let lenderPnl = 0n;
  let wSigned = 0;
  let wAbs = 0;
  let wSum = 0;
  let wRel = 0;
  for (const l of funded) {
    const amt = Number(big(l.fundedAmount));
    wSigned += (l.rateBps - l.fairRateBps) * amt;
    wAbs += Math.abs(l.rateBps - l.fairRateBps) * amt;
    wRel += ((l.rateBps - l.fairRateBps) / l.fairRateBps) * amt;
    wSum += amt;
    for (const p of l.positions) {
      const e = per.get(p.persona) ?? { won: 0n, n: 0, pnl: 0n };
      e.won += big(p.principal);
      e.n += 1;
      e.pnl += big(p.pnl);
      per.set(p.persona, e);
      total += big(p.principal);
      lenderPnl += big(p.pnl);
    }
  }
  const personas: PersonaSummary[] = [...per.entries()]
    .map(([persona, e]) => ({
      persona,
      principalWon: e.won.toString(),
      sharePct: total === 0n ? 0 : Number((e.won * 10_000n) / total) / 100,
      positions: e.n,
      pnl: e.pnl.toString(),
    }))
    .sort((a, b) => a.persona.localeCompare(b.persona));

  let forfeited = 0n;
  let forfeitCount = 0;
  for (const l of r.loans) {
    forfeited += big(l.forfeited);
    forfeitCount += l.bids.filter((b) => b.state === "non-reveal" || b.state === "failed").length;
  }

  const finalAllocationPct: Record<string, number> = {};
  const last = r.epochs[r.epochs.length - 1];
  if (last) {
    const sum = Object.values(last.allocation).reduce((s, v) => s + big(v), 0n);
    for (const [k, v] of Object.entries(last.allocation)) {
      finalAllocationPct[k] = sum === 0n ? 0 : Number((big(v) * 10_000n) / sum) / 100;
    }
  }

  return {
    arm: r.arm,
    label: r.label,
    seed: r.seed,
    loansOffered: r.loans.length,
    loansFunded: funded.length,
    defaultsFunded: funded.filter((l) => l.defaulted).length,
    lenderPnl: lenderPnl.toString(),
    mispricingBps: wSum === 0 ? 0 : Math.round(wSigned / wSum),
    absMispricingBps: wSum === 0 ? 0 : Math.round(wAbs / wSum),
    relMispricingPct: wSum === 0 ? 0 : Math.round((wRel / wSum) * 1000) / 10,
    forfeitedDeposits: forfeited.toString(),
    forfeitCount,
    personas,
    finalAllocationPct,
    ...(r.vault ? { depositorPnl: r.vault.depositorPnl } : {}),
  };
}

/** Mean of a numeric field over summaries of the same arm and label. */
export function mean(xs: number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}
