import { erc20Abi, maxUint256, zeroHash, type Account, type Chain as ViemChain, type Hex, type PublicClient, type Transport, type WalletClient } from "viem";
import { syndicateMarketAbi, SStatus } from "./abi.js";
import { CommitStore, newSalt, type SealedBid } from "./commitStore.js";
import { canonicalJson, commitHash, opinionHash, type SyndicateOpinion } from "./opinion.js";
import type { Assessment } from "../personas/types.js";
import type { Publisher } from "../hcs.js";

/**
 * One underwriter's side of a sealed syndicate auction: commit, wait, reveal.
 * Shared by the network runner (src/syndicate.ts), the Credit Gym and the
 * Agent Kit plugin, so all three exercise exactly the same code path.
 */
export interface SynClient {
  pub: PublicClient;
  wallet: WalletClient<Transport, ViemChain | undefined, Account>;
  chainId: number;
  market: Hex;
}

export interface RequestState {
  id: bigint;
  borrower: Hex;
  status: number;
  collateral: Hex;
  cash: Hex;
  principal: bigint;
  term: bigint;
  commitDeadline: bigint;
  revealDeadline: bigint;
  dueAt: bigint;
  reserveRateBps: number;
  clearingRateBps: number;
  minFillBps: number;
  funded: bigint;
  docName: Hex;
  docHash: Hex;
  docFromChain: boolean;
  collateralAmount: bigint;
  commits: number;
  members: number;
}

export async function readSyndicateRequest(c: Pick<SynClient, "pub" | "market">, id: bigint): Promise<RequestState> {
  const r = await c.pub.readContract({ address: c.market, abi: syndicateMarketAbi, functionName: "get", args: [id] });
  return { id, ...r } as unknown as RequestState;
}

export async function requestCount(c: Pick<SynClient, "pub" | "market">): Promise<bigint> {
  return c.pub.readContract({ address: c.market, abi: syndicateMarketAbi, functionName: "requests" });
}

/** Build the opinion and sealed bid for an assessment, without sending anything. */
export function sealBid(
  c: Pick<SynClient, "chainId" | "market">,
  member: Hex,
  req: Pick<RequestState, "id" | "docHash">,
  a: Assessment,
  persona: string,
  memoHash: Hex = zeroHash,
): SealedBid {
  const opinion: SyndicateOpinion = {
    kind: "rialto-syndicate/opinion@1",
    market: c.market,
    requestId: req.id.toString(),
    member,
    docHash: req.docHash,
    amount: a.amount.toString(),
    rateBps: a.rateBps,
    pdBps: a.pdBps,
    rationale: a.rationale,
    flags: a.flags,
    memoHash,
    persona,
    ...(a.model ? { model: a.model } : {}),
  };
  const oh = opinionHash(opinion);
  const salt = newSalt();
  const ch = commitHash({
    market: c.market,
    id: req.id,
    member,
    amount: a.amount,
    rateBps: a.rateBps,
    pdBps: a.pdBps,
    opinionHash: oh,
    salt,
  });
  return {
    market: c.market,
    chainId: c.chainId,
    requestId: req.id.toString(),
    member,
    amount: a.amount.toString(),
    rateBps: a.rateBps,
    pdBps: a.pdBps,
    salt,
    opinionHash: oh,
    commitHash: ch,
    opinion,
  };
}

/** Make sure `spender` may pull at least `need` of `token` from this wallet. */
export async function ensureAllowance(c: SynClient, token: Hex, spender: Hex, need: bigint): Promise<void> {
  const owner = c.wallet.account.address;
  const have = await c.pub.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [owner, spender] });
  if (have >= need) return;
  const hash = await c.wallet.writeContract({
    address: token,
    abi: erc20Abi,
    functionName: "approve",
    args: [spender, maxUint256],
    chain: c.wallet.chain,
  });
  await c.pub.waitForTransactionReceipt({ hash });
}

/**
 * Commit a sealed bid. The salt is saved to the store *before* the transaction
 * is sent: a crash after sending must never lose the only key that opens the bid.
 */
export async function commitBid(c: SynClient, store: CommitStore, sealed: SealedBid, cash: Hex): Promise<SealedBid> {
  store.put(sealed);
  const escrow = await c.pub.readContract({ address: c.market, abi: syndicateMarketAbi, functionName: "escrow" });
  const deposit = await c.pub.readContract({
    address: c.market,
    abi: syndicateMarketAbi,
    functionName: "depositFor",
    args: [cash, BigInt(sealed.amount)],
  });
  await ensureAllowance(c, cash, escrow, deposit);
  const hash = await c.wallet.writeContract({
    address: c.market,
    abi: syndicateMarketAbi,
    functionName: "commit",
    args: [BigInt(sealed.requestId), sealed.commitHash, BigInt(sealed.amount)],
    chain: c.wallet.chain,
  });
  const rc = await c.pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`commit reverted: ${hash}`);
  return store.update(sealed, { committedTx: hash });
}

/**
 * Reveal a sealed bid, then publish the plain opinion (to HCS when a topic is
 * configured). The published bytes hash to the `opinionHash` the commit bound.
 */
export async function revealBid(
  c: SynClient,
  store: CommitStore,
  sealed: SealedBid,
  publisher?: Publisher,
): Promise<SealedBid> {
  const hash = await c.wallet.writeContract({
    address: c.market,
    abi: syndicateMarketAbi,
    functionName: "reveal",
    args: [BigInt(sealed.requestId), sealed.rateBps, sealed.pdBps, sealed.opinionHash, sealed.salt],
    chain: c.wallet.chain,
  });
  const rc = await c.pub.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`reveal reverted: ${hash}`);
  let publishedRef: string | undefined;
  if (publisher) {
    const out = await publisher.publishPayload(canonicalJson(sealed.opinion));
    if (out.ref.toLowerCase() !== sealed.opinionHash.toLowerCase()) {
      throw new Error("published opinion does not hash to the committed opinionHash");
    }
    publishedRef = `${out.topicId}#${out.sequenceNumber}`;
  }
  return store.update(sealed, { revealedTx: hash, publishedRef });
}

/** Where a request stands in time, from one block timestamp. */
export function phaseOf(r: RequestState, now: bigint): "commit" | "reveal" | "award" | "funded" | "due" | "closed" {
  if (r.status === SStatus.Open) {
    if (now < r.commitDeadline) return "commit";
    if (now < r.revealDeadline) return "reveal";
    return "award";
  }
  if (r.status === SStatus.Funded) return now > r.dueAt ? "due" : "funded";
  return "closed";
}

/**
 * Explicit gas for calls that do best-effort work inside (HIP-1215 scheduling, funder hooks).
 * Gas estimation finds the least gas at which the outer call succeeds; the try-style inner
 * calls then fail silently for lack of gas (the 63/64 rule) and the loan is left with no
 * scheduled claim and an un-notified vault. Found by the Credit Gym on anvil; the limits
 * cover the gas measured there (gym/results) with headroom. Hedera charges at least 80% of
 * the limit, so they are not set higher than needed.
 */
export const AWARD_GAS = 6_000_000n;
export const SETTLE_GAS = 4_000_000n;

/** Permissionless helpers anyone (including an agent) may call to move a loan along. */
export async function award(c: SynClient, id: bigint): Promise<Hex> {
  const hash = await c.wallet.writeContract({ address: c.market, abi: syndicateMarketAbi, functionName: "award", args: [id], chain: c.wallet.chain, gas: AWARD_GAS });
  await c.pub.waitForTransactionReceipt({ hash });
  return hash;
}

export async function claim(c: SynClient, id: bigint): Promise<Hex> {
  const hash = await c.wallet.writeContract({ address: c.market, abi: syndicateMarketAbi, functionName: "claim", args: [id], chain: c.wallet.chain, gas: SETTLE_GAS });
  await c.pub.waitForTransactionReceipt({ hash });
  return hash;
}
