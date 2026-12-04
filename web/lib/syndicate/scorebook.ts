import type { Address } from "viem";
import { scorebookAbi } from "./abi";
import type { Reads } from "./reads";

/**
 * The league table. Skill is the relative Brier score in cash units: how much
 * better an agent's default forecasts were than the leave-one-out median of the
 * other funded lenders, weighted by the principal at stake (docs/03-design.md, M3).
 */
export type Stats = {
  skill: bigint;
  pnl: bigint;
  loans: bigint;
  penalties: bigint;
  brierSum: bigint;
  weightSum: bigint;
};

export type LeagueRow = {
  rank: number;
  member: Address;
  skill: bigint;
  pnl: bigint;
  loans: number;
  penalties: number;
  /** Mean Brier loss per scored loan as a probability-squared (0 = perfect, 1 = always certain and wrong). */
  meanBrier: number | null;
};

export function leagueTable(rows: { member: Address; stats: Stats }[]): LeagueRow[] {
  return rows
    .map(({ member, stats }) => ({
      member,
      skill: stats.skill,
      pnl: stats.pnl,
      loans: Number(stats.loans),
      penalties: Number(stats.penalties),
      meanBrier: stats.loans === 0n ? null : Number(stats.brierSum) / Number(stats.loans) / 1e8,
    }))
    .sort((a, b) => (a.skill === b.skill ? a.member.localeCompare(b.member) : a.skill > b.skill ? -1 : 1))
    .map((r, i) => ({ rank: i + 1, ...r }));
}

export async function readLeague(c: Reads, scorebook: Address): Promise<LeagueRow[]> {
  const members = (await c.readContract({ address: scorebook, abi: scorebookAbi, functionName: "members" })) as readonly Address[];
  if (members.length === 0) return [];
  const stats = (await c.multicall({
    allowFailure: false,
    contracts: members.map((m) => ({ address: scorebook, abi: scorebookAbi, functionName: "statsOf", args: [m] })),
  })) as Stats[];
  return leagueTable(members.map((member, i) => ({ member, stats: stats[i]! })));
}
