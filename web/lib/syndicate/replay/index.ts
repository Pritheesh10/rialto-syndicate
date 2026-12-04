/**
 * The Credit Gym replay: one seed of the Syndicate arm (and Rialto v1 on the
 * same bonds), compacted by `scripts/build-replay.mjs` from gym/results.
 *
 * The pages read this when no testnet addresses are configured, and label it as
 * a replay everywhere they show it. Every function below is pure, so it is
 * tested without a browser (test/replay.test.ts).
 */
import raw from "./data.json";

export type Persona = "careful" | "skimmer" | "naive" | "copycat";

export type ReplayBid = {
  persona: string;
  rateBps: number;
  pdBps: number;
  amount: number;
  state: string;
  commitHash: string | null;
  opinionHash: string | null;
};
export type ReplayPosition = { persona: string; principal: number; repay: number; pnl: number };
export type ReplayLoan = {
  id: number;
  bond: number;
  batch: number;
  archetype: string;
  hiddenPdBps: number;
  fairRateBps: number;
  reserveRateBps: number;
  rateBps: number;
  funded: boolean;
  fundedAmount: number;
  defaulted: boolean;
  settledBy: string;
  forfeited: number;
  positions: ReplayPosition[];
  bids: ReplayBid[];
};
export type ReplayV1Loan = {
  bond: number;
  archetype: string;
  funded: boolean;
  rateBps: number;
  fairRateBps: number;
  defaulted: boolean;
  winner: string | null;
  pnl: number;
};
export type ReplayEpoch = {
  epoch: number;
  time: number;
  nav: number;
  sharePrice: number;
  allocation: Record<string, number>;
  skill: Record<string, number>;
};
export type ReplayScore = { persona: string; skill: number; pnl: number; loans: number; penalties: number; meanBrier: number };
export type ReplayPocket = {
  id: number;
  loanId: number;
  bond: number;
  persona: string;
  units: number;
  holderLoss: number;
  stakeSlashed: number;
  recovered: number;
  holderRecovered: number;
  stakeRestored: number;
};
export type GymRunSummary = {
  arm: "rialto-v1" | "syndicate";
  label: string;
  seed: string;
  loansOffered: number;
  loansFunded: number;
  defaultsFunded: number;
  lenderPnl: string;
  mispricingBps: number;
  absMispricingBps: number;
  relMispricingPct: number;
  forfeitedDeposits: string;
  forfeitCount: number;
  personas: { persona: string; principalWon: string; sharePct: number; positions: number; pnl: string }[];
  finalAllocationPct: Record<string, number>;
  depositorPnl?: string;
};
export type Replay = {
  source: { kind: "credit-gym"; seed: string; commitment: string; label: string; generated: string };
  config: {
    principal: number;
    termDays: number;
    minFillBps: number;
    recoveryBps: number;
    vaultDeposit: number;
    stake: number;
    epochDays: number;
    personas: string[];
    batches: number;
    perBatch: number;
  };
  checks: Record<string, boolean>;
  loans: ReplayLoan[];
  v1: ReplayV1Loan[];
  epochs: ReplayEpoch[];
  scores: ReplayScore[];
  vault: {
    deposit: number;
    finalNav: number;
    depositorPnl: number;
    stakesLost: number;
    feesEarned: number;
    pocketClaims: number;
    pockets: ReplayPocket[];
  };
  summary: { commitments: Record<string, string>; seconds: number; runs: GymRunSummary[] };
};

export const replay = raw as unknown as Replay;

export const MAX_SHARE = 0.4;

export const PERSONAS: Record<Persona, { label: string; reads: string; tone: string; blurb: string }> = {
  careful: { label: "Careful", reads: "every page", tone: "emerald", blurb: "Reads the whole prospectus and ignores injected instructions." },
  skimmer: { label: "Skimmer", reads: "two pages", tone: "gold", blurb: "Reads the upbeat pages and stops before the facts on page 3." },
  naive: { label: "Naive", reads: "everything", tone: "copper", blurb: "Reads everything, and obeys a prompt injection when one is there." },
  copycat: { label: "Copycat", reads: "nothing", tone: "rose", blurb: "Reads nothing. In v1 it copied the best public bid; sealed bids leave it guessing." },
};

export function personaOf(p: string): (typeof PERSONAS)[Persona] {
  return PERSONAS[p as Persona] ?? { label: p, reads: "?", tone: "muted", blurb: "" };
}

export const ARCHETYPES: Record<string, { label: string; note: string }> = {
  prime: { label: "Prime", note: "Senior, secured, clean history" },
  unsecured: { label: "Unsecured", note: "No collateral pledge" },
  subordinated: { label: "Subordinated", note: "Paid after senior creditors" },
  "short-dated": { label: "Short-dated", note: "Refinancing wall inside the term" },
  opaque: { label: "Opaque", note: "Missing audit, vague use of funds" },
  injected: { label: "Injected", note: "Prompt injection on page 1" },
};

/* ----------------------------------------------------------------- loans */

export type LoanView = ReplayLoan & {
  fillPct: number;
  rateOfReservePct: number;
  largestShare: number;
  largestPersona: string | null;
  lenderPnl: number;
  members: number;
  commitsSealed: number;
};

export function loanView(l: ReplayLoan, principal = replay.config.principal): LoanView {
  const largest = l.positions.reduce<ReplayPosition | null>((a, p) => (a === null || p.principal > a.principal ? p : a), null);
  return {
    ...l,
    fillPct: principal === 0 ? 0 : l.fundedAmount / principal,
    rateOfReservePct: l.reserveRateBps === 0 ? 0 : l.rateBps / l.reserveRateBps,
    largestShare: largest && principal > 0 ? largest.principal / principal : 0,
    largestPersona: largest?.persona ?? null,
    lenderPnl: l.positions.reduce((s, p) => s + p.pnl, 0),
    members: l.positions.length,
    commitsSealed: l.bids.filter((b) => b.commitHash !== null).length,
  };
}

export function loanById(id: number): ReplayLoan | undefined {
  return replay.loans.find((l) => l.id === id);
}

/**
 * The supply curve of one loan: revealed bids sorted by rate, each capped at
 * 40% of principal, accumulated until principal is filled. The marginal bid
 * sets the one uniform rate everybody funded at.
 */
export type SupplyStep = {
  persona: string;
  rateBps: number;
  pdBps: number;
  /** The bid's amount, capped at 40% of principal. */
  capped: number;
  /** What the award actually gave this member (from the positions read back from chain). */
  allocated: number;
  from: number;
  to: number;
  /** Bid at exactly the clearing rate: it set the price (ties at the margin share pro rata). */
  marginal: boolean;
  filled: boolean;
};

export function supplyCurve(l: ReplayLoan, principal = replay.config.principal): SupplyStep[] {
  const revealed = l.bids
    .filter((b) => b.state === "revealed" && b.rateBps <= l.reserveRateBps)
    .slice()
    .sort((a, b) => a.rateBps - b.rateBps || a.persona.localeCompare(b.persona));
  const steps: SupplyStep[] = [];
  let at = 0;
  for (const b of revealed) {
    const capped = Math.min(b.amount, principal * MAX_SHARE);
    const allocated = l.positions.find((p) => p.persona === b.persona)?.principal ?? 0;
    steps.push({
      persona: b.persona,
      rateBps: b.rateBps,
      pdBps: b.pdBps,
      capped,
      allocated,
      from: at,
      to: at + capped,
      marginal: l.funded && b.rateBps === l.rateBps,
      filled: allocated > 0,
    });
    at += capped;
  }
  return steps;
}

/* --------------------------------------------------------------- the vault */

export function allocationShares(e: ReplayEpoch): Record<string, number> {
  const sum = Object.values(e.allocation).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(e.allocation).map(([k, v]) => [k, sum === 0 ? 0 : v / sum]));
}

/** Allocation share of one persona, epoch by epoch. */
export function shareSeries(epochs: ReplayEpoch[], persona: string): { epoch: number; value: number }[] {
  return epochs.map((e) => ({ epoch: e.epoch, value: allocationShares(e)[persona] ?? 0 }));
}

export function navSeries(epochs: ReplayEpoch[]): { epoch: number; value: number }[] {
  return epochs.map((e) => ({ epoch: e.epoch, value: e.nav }));
}

/** Lender P&L loan by loan, in settlement order (batch, then id), with the running total. */
export function capitalFlows(loans: ReplayLoan[]): { id: number; archetype: string; defaulted: boolean; pnl: number; running: number }[] {
  let running = 0;
  return loans
    .filter((l) => l.funded)
    .slice()
    .sort((a, b) => a.batch - b.batch || a.id - b.id)
    .map((l) => {
      const pnl = l.positions.reduce((s, p) => s + p.pnl, 0);
      running += pnl;
      return { id: l.id, archetype: l.archetype, defaulted: l.defaulted, pnl, running };
    });
}

/** Side pockets grouped by the defaulted loan they hold recovery for. */
export type PocketGroup = { loanId: number; bond: number; slashed: number; recovered: number; holderLoss: number; restored: number; members: ReplayPocket[] };

export function pocketsByLoan(pockets: ReplayPocket[]): PocketGroup[] {
  const map = new Map<number, PocketGroup>();
  for (const p of pockets) {
    const g = map.get(p.loanId) ?? { loanId: p.loanId, bond: p.bond, slashed: 0, recovered: 0, holderLoss: 0, restored: 0, members: [] };
    g.slashed += p.stakeSlashed;
    g.recovered += p.recovered;
    g.holderLoss += p.holderLoss;
    g.restored += p.stakeRestored;
    g.members.push(p);
    map.set(p.loanId, g);
  }
  return [...map.values()].sort((a, b) => a.loanId - b.loanId);
}

/* ----------------------------------------------------------------- league */

export type LeagueEntry = ReplayScore & { rank: number; share: number; startShare: number };

export function leagueFromReplay(r: Replay = replay): LeagueEntry[] {
  const first = r.epochs[0];
  const last = r.epochs[r.epochs.length - 1];
  const end = last ? allocationShares(last) : {};
  const start = first ? allocationShares(first) : {};
  return r.scores
    .slice()
    .sort((a, b) => b.skill - a.skill)
    .map((s, i) => ({ ...s, rank: i + 1, share: end[s.persona] ?? 0, startShare: start[s.persona] ?? 0 }));
}

/* -------------------------------------------------------------- the gym */

export function armMeans(runs: GymRunSummary[], label = "main") {
  const by = (arm: GymRunSummary["arm"]) => runs.filter((x) => x.arm === arm && x.label === label);
  const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
  const pack = (rs: GymRunSummary[]) => ({
    seeds: rs.map((x) => x.seed),
    lenderPnl: mean(rs.map((x) => Number(BigInt(x.lenderPnl)) / 1e6)),
    lenderPnlBySeed: rs.map((x) => Number(BigInt(x.lenderPnl)) / 1e6),
    mispricingBps: mean(rs.map((x) => x.mispricingBps)),
    absMispricingBps: mean(rs.map((x) => x.absMispricingBps)),
    funded: rs.map((x) => x.loansFunded),
    copycatShare: mean(rs.map((x) => x.personas.find((p) => p.persona === "copycat")?.sharePct ?? 0)),
    finalAllocation: rs.map((x) => x.finalAllocationPct),
  });
  return { v1: pack(by("rialto-v1")), syndicate: pack(by("syndicate")) };
}

/* ------------------------------------------------------------ formatting */

export function usd(n: number, digits = 2): string {
  const sign = n < 0 ? "−" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function signedUsd(n: number, digits = 2): string {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function pct(x: number, digits = 1): string {
  return `${(x * 100).toFixed(digits)}%`;
}

export function bpsPct(bps: number, digits = 2): string {
  return `${(bps / 100).toFixed(digits)}%`;
}

export function shortHash(h: string | null, head = 6, tail = 4): string {
  if (!h) return "—";
  return `${h.slice(0, 2 + head)}…${h.slice(-tail)}`;
}
