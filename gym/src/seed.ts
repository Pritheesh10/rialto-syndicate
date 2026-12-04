import { encodePacked, keccak256, type Hex } from "viem";
import { ARCHETYPES, type Archetype } from "./archetypes.js";

/**
 * Seeds and the order of the bonds.
 *
 * The seed decides which loans default (outcome.ts) and the order bonds are
 * offered in. Its commitment `keccak256(seed)` is written to results/ and, on
 * testnet, posted to HCS *before* the run, so nobody can pick a seed after
 * seeing which arm it favours. The seed itself is published with the results.
 */
export function seedCommitment(seed: bigint): Hex {
  return keccak256(encodePacked(["string", "uint256"], ["rialto-syndicate/gym-seed", seed]));
}

/** A deterministic stream of 256-bit numbers from the seed. */
export function draw(seed: bigint, label: string, i: number): bigint {
  return BigInt(keccak256(encodePacked(["uint256", "string", "uint256"], [seed, label, BigInt(i)])));
}

/** 30 bonds: five of each archetype, shuffled by the seed (Fisher-Yates). */
export function bondOrder(seed: bigint, perArchetype = 5): Archetype[] {
  const out: Archetype[] = [];
  for (const a of ARCHETYPES) for (let k = 0; k < perArchetype; k++) out.push(a);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Number(draw(seed, "shuffle", i) % BigInt(i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** A per-commit salt that is reproducible for a seed but unguessable without it. */
export function saltFor(seed: bigint, member: string, requestId: bigint): Hex {
  return keccak256(encodePacked(["uint256", "string", "address", "uint256"], [seed, "salt", member as Hex, requestId]));
}
