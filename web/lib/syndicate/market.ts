import type { Address, Hex } from "viem";
import { CState, SStatus, syndicateMarketAbi } from "./abi";
import type { Reads } from "./reads";

/**
 * Rialto Syndicate market reads and the views the pages build on them.
 *
 * What is public depends on the phase, and the interface must not show more
 * than the chain does: during the commit window only each commitment's amount
 * is known. Rates and forecasts appear at reveal, and the clearing rate at award.
 */

export type SRequest = {
  borrower: Address;
  term: bigint;
  status: number;
  commits: number;
  members: number;
  collateral: Address;
  commitDeadline: bigint;
  docFromChain: boolean;
  cash: Address;
  revealDeadline: bigint;
  dueAt: bigint;
  reserveRateBps: number;
  clearingRateBps: number;
  minFillBps: number;
  collateralAmount: bigint;
  principal: bigint;
  funded: bigint;
  repayTotal: bigint;
  docName: Hex;
  docHash: Hex;
};

export type Commitment = {
  member: Address;
  funder: Address;
  payer: Address;
  state: number;
  rateBps: number;
  pdBps: number;
  hash: Hex;
  opinionHash: Hex;
  amount: bigint;
  deposit: bigint;
  filled: bigint;
  repayAmount: bigint;
};

export type Phase = "commit" | "reveal" | "award" | "funded" | "due" | "repaid" | "defaulted" | "cancelled";

export const MAX_SHARE_BPS = 4_000;
const YEAR = 31_536_000n;

export function phaseOf(r: Pick<SRequest, "status" | "commitDeadline" | "revealDeadline" | "dueAt">, now: bigint): Phase {
  switch (r.status) {
    case SStatus.Open:
      if (now < r.commitDeadline) return "commit";
      if (now < r.revealDeadline) return "reveal";
      return "award";
    case SStatus.Funded:
      return now > r.dueAt ? "due" : "funded";
    case SStatus.Repaid:
      return "repaid";
    case SStatus.Defaulted:
      return "defaulted";
    default:
      return "cancelled";
  }
}

/** Exactly SyndicateMarket.interest: simple annual interest, rounded down. */
export function interest(principal: bigint, rateBps: number, term: bigint): bigint {
  return (principal * BigInt(rateBps) * term) / (10_000n * YEAR);
}

export type CommitRow = {
  idx: number;
  member: Address;
  amount: bigint;
  deposit: bigint;
  state: "sealed" | "revealed" | "non-reveal" | "failed";
  /** Undefined while sealed: the chain does not know it yet either. */
  rateBps?: number;
  pdBps?: number;
  filled: bigint;
};

export function commitRows(cs: readonly Commitment[]): CommitRow[] {
  return cs.map((c, idx) => {
    const state = c.state === CState.Revealed ? "revealed" : c.state === CState.NonReveal ? "non-reveal" : c.state === CState.Failed ? "failed" : "sealed";
    const open = c.state === CState.Revealed || c.state === CState.Failed;
    return {
      idx,
      member: c.member,
      amount: c.amount,
      deposit: c.deposit,
      state,
      ...(open ? { rateBps: c.rateBps, pdBps: c.pdBps } : {}),
      filled: c.filled,
    };
  });
}

export type ClearingStep = { idx: number; member: Address; rateBps: number; amount: bigint; capped: bigint; cumulative: bigint; marginal: boolean };

/**
 * The supply curve the clearing chart draws: revealed bids at or under the
 * reserve, cheapest first, each capped at 40% of principal, accumulated until
 * principal is reached. The step that reaches it sets the uniform rate.
 *
 * This is a preview for the reveal phase. It ignores the member limit and the
 * exact pro-rata split of ties, which only matter to the cent; after award,
 * the chain's `filled` and `clearingRateBps` are the truth and are what pages show.
 */
export function clearingPreview(r: Pick<SRequest, "principal" | "reserveRateBps">, cs: readonly Commitment[]): { steps: ClearingStep[]; rateBps: number | null; fill: bigint } {
  const cap = (r.principal * BigInt(MAX_SHARE_BPS)) / 10_000n;
  const bids = cs
    .map((c, idx) => ({ c, idx }))
    .filter(({ c }) => c.state === CState.Revealed && c.rateBps <= r.reserveRateBps)
    .sort((a, b) => a.c.rateBps - b.c.rateBps || a.idx - b.idx);
  const steps: ClearingStep[] = [];
  let cum = 0n;
  let rate: number | null = null;
  for (const { c, idx } of bids) {
    if (cum >= r.principal) break;
    const capped = c.amount < cap ? c.amount : cap;
    const take = cum + capped > r.principal ? r.principal - cum : capped;
    cum += take;
    const marginal = cum >= r.principal;
    rate = c.rateBps; // sorted ascending: the last step taken is the marginal one
    steps.push({ idx, member: c.member, rateBps: c.rateBps, amount: c.amount, capped: take, cumulative: cum, marginal });
  }
  return { steps, rateBps: steps.length ? rate : null, fill: cum };
}

/** Whether a preview fill meets the borrower's minimum. */
export function meetsMinimum(fill: bigint, principal: bigint, minFillBps: number): boolean {
  return fill > 0n && fill * 10_000n >= principal * BigInt(minFillBps);
}

/* ─────────────────────────── chain reads ─────────────────────────── */

export async function readRequest(c: Reads, market: Address, id: bigint): Promise<SRequest> {
  return (await c.readContract({ address: market, abi: syndicateMarketAbi, functionName: "get", args: [id] })) as SRequest;
}

export async function readCommitments(c: Reads, market: Address, id: bigint): Promise<readonly Commitment[]> {
  return (await c.readContract({ address: market, abi: syndicateMarketAbi, functionName: "commitmentsOf", args: [id] })) as readonly Commitment[];
}

/** The newest `limit` requests, newest first, in one multicall. */
export async function readRecentRequests(c: Reads, market: Address, limit = 50): Promise<{ id: bigint; request: SRequest }[]> {
  const n = (await c.readContract({ address: market, abi: syndicateMarketAbi, functionName: "requests" })) as bigint;
  const ids: bigint[] = [];
  for (let id = n - 1n; id >= 0n && ids.length < limit; id--) ids.push(id);
  if (ids.length === 0) return [];
  const res = (await c.multicall({
    allowFailure: false,
    contracts: ids.map((id) => ({ address: market, abi: syndicateMarketAbi, functionName: "get", args: [id] })),
  })) as SRequest[];
  return ids.map((id, i) => ({ id, request: res[i]! }));
}
