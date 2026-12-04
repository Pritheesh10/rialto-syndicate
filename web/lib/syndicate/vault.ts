import type { Address } from "viem";
import { scorebookAbi, syndicateVaultAbi } from "./abi";
import type { Reads } from "./reads";

/**
 * The vault page: what depositors own, how it is split between agents, and
 * what is parked in side pockets after defaults (docs/03-design.md, M4).
 */
export type AgentRow = {
  key: Address;
  operator: Address;
  stake: bigint;
  slashed: bigint;
  allocation: bigint;
  fees: bigint;
  outstanding: bigint;
  active: boolean;
  skill: bigint;
  /** allocation as a share of all active allocations, 0..1 */
  share: number;
  /** allocation / stake: at most 10 by contract (first-loss rule) */
  leverage: number | null;
};

export type Pocket = {
  loanId: bigint;
  positionIdx: bigint;
  agent: Address;
  collateral: Address;
  units: bigint;
  holderLoss: bigint;
  stakeSlashed: bigint;
  snapshotId: bigint;
  recovered: bigint;
  holderRecovered: bigint;
  stakeRestored: bigint;
  holderPool: bigint;
};

export type VaultView = {
  nav: bigint;
  idle: bigint;
  withdrawable: bigint;
  outstanding: bigint;
  totalStakes: bigint;
  totalFees: bigint;
  pocketReserved: bigint;
  epoch: bigint;
  nextEpoch: bigint;
  queueLength: bigint;
  agents: AgentRow[];
  pockets: (Pocket & { id: number; recoveredPct: number })[];
};

type AgentTuple = readonly [Address, bigint, bigint, bigint, bigint, bigint, boolean];

export function agentRows(keys: readonly Address[], tuples: readonly AgentTuple[], skills: readonly bigint[]): AgentRow[] {
  const total = tuples.reduce((s, t) => (t[6] ? s + t[3] : s), 0n);
  return keys.map((key, i) => {
    const [operator, stake, slashed, allocation, fees, outstanding, active] = tuples[i]!;
    return {
      key, operator, stake, slashed, allocation, fees, outstanding, active,
      skill: skills[i] ?? 0n,
      share: total === 0n || !active ? 0 : Number((allocation * 1_000_000n) / total) / 1_000_000,
      leverage: stake === 0n ? null : Number((allocation * 100n) / stake) / 100,
    };
  });
}

/** Recovered cash against the loss the pocket booked (holder part plus stake part). */
export function recoveredPct(p: Pocket): number {
  const loss = p.holderLoss + p.stakeSlashed;
  return loss === 0n ? 0 : Number((p.recovered * 10_000n) / loss) / 100;
}

export async function readVault(c: Reads, vault: Address, scorebook: Address): Promise<VaultView> {
  const names = ["nav", "idle", "withdrawable", "outstanding", "totalStakes", "totalFees", "pocketReserved", "epoch", "nextEpoch", "queueLength", "agentCount", "pocketCount"] as const;
  const head = (await c.multicall({
    allowFailure: false,
    contracts: names.map((functionName) => ({ address: vault, abi: syndicateVaultAbi, functionName })),
  })) as bigint[];
  const v = Object.fromEntries(names.map((n, i) => [n, head[i]!])) as Record<(typeof names)[number], bigint>;

  const n = Number(v.agentCount);
  const keys = n === 0 ? [] : ((await c.multicall({
    allowFailure: false,
    contracts: Array.from({ length: n }, (_, i) => ({ address: vault, abi: syndicateVaultAbi, functionName: "agentList", args: [BigInt(i)] })),
  })) as Address[]);
  const tuples = keys.length === 0 ? [] : ((await c.multicall({
    allowFailure: false,
    contracts: keys.map((k) => ({ address: vault, abi: syndicateVaultAbi, functionName: "agents", args: [k] })),
  })) as AgentTuple[]);
  const skills = keys.length === 0 ? [] : ((await c.multicall({
    allowFailure: false,
    contracts: keys.map((k) => ({ address: scorebook, abi: scorebookAbi, functionName: "skillOf", args: [k] })),
  })) as bigint[]);

  const pc = Number(v.pocketCount);
  const pockets = pc === 0 ? [] : ((await c.multicall({
    allowFailure: false,
    contracts: Array.from({ length: pc }, (_, i) => ({ address: vault, abi: syndicateVaultAbi, functionName: "pocket", args: [BigInt(i)] })),
  })) as Pocket[]);

  return {
    nav: v.nav, idle: v.idle, withdrawable: v.withdrawable, outstanding: v.outstanding, totalStakes: v.totalStakes,
    totalFees: v.totalFees, pocketReserved: v.pocketReserved, epoch: v.epoch, nextEpoch: v.nextEpoch, queueLength: v.queueLength,
    agents: agentRows(keys, tuples, skills),
    pockets: pockets.map((p, id) => ({ ...p, id, recoveredPct: recoveredPct(p) })),
  };
}
