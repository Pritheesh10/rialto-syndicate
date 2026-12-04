import { encodePacked, keccak256 } from "viem";

/**
 * The default rule (docs/03-design.md): bond `index` defaults when
 *
 *     uint256(keccak256(abi.encodePacked(seed, index))) % 10_000 < hiddenPdBps
 *
 * It is keyed by the bond's position in the run, not by a market's request id,
 * so both arms face exactly the same defaults. Borrower bots follow it: they
 * repay unless the rule says they default, whatever rate they were charged.
 */
export function defaults(seed: bigint, index: number, hiddenPdBps: number): boolean {
  const h = BigInt(keccak256(encodePacked(["uint256", "uint256"], [seed, BigInt(index)])));
  return Number(h % 10_000n) < hiddenPdBps;
}
