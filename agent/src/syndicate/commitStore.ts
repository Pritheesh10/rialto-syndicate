import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { toHex, type Hex } from "viem";
import type { SyndicateOpinion } from "./opinion.js";

/**
 * Where an agent keeps its sealed bids until it opens them.
 *
 * Losing a salt means the bid can never be revealed, which forfeits the 1%
 * deposit and scores as a total miss. So every write goes to a temporary file
 * first and is renamed into place: a crash mid-write leaves the old file whole,
 * never half a file. The store is plain JSON so it moves to another machine
 * with the project (copy it with `.env`; see SETUP-NEW-MACHINE.md).
 */
export interface SealedBid {
  market: Hex;
  chainId: number;
  requestId: string;
  member: Hex;
  amount: string;
  rateBps: number;
  pdBps: number;
  salt: Hex;
  opinionHash: Hex;
  commitHash: Hex;
  opinion: SyndicateOpinion;
  committedTx?: Hex;
  revealedTx?: Hex;
  publishedRef?: string | undefined;
}

export function newSalt(): Hex {
  return toHex(randomBytes(32));
}

export class CommitStore {
  private bids: Record<string, SealedBid> = {};

  constructor(private readonly path: string) {
    if (existsSync(path)) {
      this.bids = JSON.parse(readFileSync(path, "utf8")) as Record<string, SealedBid>;
    }
  }

  static key(chainId: number, market: Hex, requestId: string | bigint, member: Hex): string {
    return `${chainId}:${market.toLowerCase()}:${requestId.toString()}:${member.toLowerCase()}`;
  }

  get(chainId: number, market: Hex, requestId: string | bigint, member: Hex): SealedBid | undefined {
    return this.bids[CommitStore.key(chainId, market, requestId, member)];
  }

  /** Save before the commit transaction is sent, so a crash after sending cannot lose the salt. */
  put(b: SealedBid): void {
    this.bids[CommitStore.key(b.chainId, b.market, b.requestId, b.member)] = b;
    this.flush();
  }

  update(b: SealedBid, patch: Partial<SealedBid>): SealedBid {
    const next = { ...b, ...patch };
    this.put(next);
    return next;
  }

  /** Sealed bids not yet revealed. */
  pending(chainId: number, market: Hex, member: Hex): SealedBid[] {
    return Object.values(this.bids).filter(
      (b) =>
        b.chainId === chainId &&
        b.market.toLowerCase() === market.toLowerCase() &&
        b.member.toLowerCase() === member.toLowerCase() &&
        !b.revealedTx,
    );
  }

  all(): SealedBid[] {
    return Object.values(this.bids);
  }

  private flush(): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.bids, null, 2));
    renameSync(tmp, this.path);
  }
}
