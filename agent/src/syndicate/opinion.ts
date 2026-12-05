import { encodeAbiParameters, keccak256, toBytes, type Hex } from "viem";

/**
 * The opinion an underwriter binds into its sealed bid (M2).
 *
 * The commit carries `opinionHash = keccak256(canonical(opinion))`. At reveal
 * the plain opinion is published to HCS, and anyone can re-hash it and match
 * it to the commit — Rialto's verify-reasoning, pointed at the commit instead
 * of the bid. Because the commit is consensus-timestamped before any bid is
 * visible, the commit itself proves the opinion existed first.
 *
 * The public record holds the PD, the rate and a one-paragraph rationale. A
 * longer memo can be sold over x402; only its hash is public here, so a later
 * auction on the same bond cannot copy deep diligence for free.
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
  /** keccak256 of the full memo sold over x402, or zero if there is none. */
  memoHash: Hex;
  persona: string;
  model?: string;
}

/** Sorted keys, so the same content always gives the same bytes. */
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

/**
 * The commitment hash, exactly as `SyndicateMarket.hashOf` computes it:
 * keccak256(abi.encode(market, id, member, amount, rateBps, pdBps, opinionHash, salt)).
 */
export function commitHash(args: {
  market: Hex;
  id: bigint;
  member: Hex;
  amount: bigint;
  rateBps: number;
  pdBps: number;
  opinionHash: Hex;
  salt: Hex;
}): Hex {
  return keccak256(
    encodeAbiParameters(
      [
        { type: "address" },
        { type: "uint256" },
        { type: "address" },
        { type: "uint256" },
        { type: "uint32" },
        { type: "uint16" },
        { type: "bytes32" },
        { type: "bytes32" },
      ],
      [args.market, args.id, args.member, args.amount, args.rateBps, args.pdBps, args.opinionHash, args.salt],
    ),
  );
}

/** Check a published opinion against what was revealed on chain. */
export function verifyOpinion(published: string, onChainOpinionHash: Hex): boolean {
  try {
    const parsed = JSON.parse(published) as SyndicateOpinion;
    return opinionHash(parsed) === onChainOpinionHash.toLowerCase();
  } catch {
    return false;
  }
}
