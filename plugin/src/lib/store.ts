import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Hex } from "viem";
import type { SyndicateOpinion } from "./sealing.js";

/** A sealed bid kept until reveal. Losing the salt forfeits the deposit, so writes are atomic. */
export interface SealedBid {
  market: Hex;
  requestId: string;
  member: Hex;
  amount: string;
  rateBps: number;
  pdBps: number;
  salt: Hex;
  opinionHash: Hex;
  commitHash: Hex;
  opinion: SyndicateOpinion;
  revealed?: boolean;
}

export interface BidStore {
  get(market: Hex, requestId: string, member: Hex): SealedBid | undefined;
  put(b: SealedBid): void;
  all(): SealedBid[];
}

const key = (market: Hex, id: string, member: Hex) => `${market.toLowerCase()}:${id}:${member.toLowerCase()}`;

export class FileBidStore implements BidStore {
  private bids: Record<string, SealedBid> = {};
  constructor(private readonly path: string) {
    if (existsSync(path)) this.bids = JSON.parse(readFileSync(path, "utf8")) as Record<string, SealedBid>;
  }
  get(market: Hex, requestId: string, member: Hex) {
    return this.bids[key(market, requestId, member)];
  }
  put(b: SealedBid) {
    this.bids[key(b.market, b.requestId, b.member)] = b;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(`${this.path}.tmp`, JSON.stringify(this.bids, null, 2));
    renameSync(`${this.path}.tmp`, this.path);
  }
  all() {
    return Object.values(this.bids);
  }
}

export class MemoryBidStore implements BidStore {
  private bids = new Map<string, SealedBid>();
  get(market: Hex, requestId: string, member: Hex) {
    return this.bids.get(key(market, requestId, member));
  }
  put(b: SealedBid) {
    this.bids.set(key(b.market, b.requestId, b.member), b);
  }
  all() {
    return [...this.bids.values()];
  }
}
