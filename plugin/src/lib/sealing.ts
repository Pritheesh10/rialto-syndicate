import { randomBytes } from "node:crypto";
import { encodeAbiParameters, keccak256, toBytes, toHex, type Address, type Hex } from "viem";

/**
 * Sealing a bid, byte-compatible with SyndicateMarket.hashOf and with the
 * reference agent (agent/src/syndicate/opinion.ts). Kept here so the plugin
 * can be dropped into any Agent Kit project on its own; a test pins both to
 * the same vector computed with `cast`.
 */
export interface SyndicateOpinion {
  kind: "rialto-syndicate/opinion@1";
  market: Hex;
  requestId: string;
  member: Hex;
  docHash: Hex;
  amount: string;
  rateBps: number;
  pdBps: number;
  rationale: string;
  flags: string[];
  memoHash: Hex;
  persona: string;
}

/** Sorted keys, so the same content always gives the same bytes (identical to the agent). */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortDeep(o[k])]));
  }
  return v;
}

export function opinionHash(o: SyndicateOpinion): Hex {
  return keccak256(toBytes(canonicalJson(o)));
}

export function commitHash(a: {
  market: Address;
  id: bigint;
  member: Address;
  amount: bigint;
  rateBps: number;
  pdBps: number;
  opinionHash: Hex;
  salt: Hex;
}): Hex {
  return keccak256(
    encodeAbiParameters(
      [
        { type: "address" }, { type: "uint256" }, { type: "address" }, { type: "uint256" },
        { type: "uint32" }, { type: "uint16" }, { type: "bytes32" }, { type: "bytes32" },
      ],
      [a.market, a.id, a.member, a.amount, a.rateBps, a.pdBps, a.opinionHash, a.salt],
    ),
  );
}

export function newSalt(): Hex {
  return toHex(randomBytes(32));
}
