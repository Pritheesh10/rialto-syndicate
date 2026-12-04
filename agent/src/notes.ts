import {
  AccountId,
  Client,
  NftId,
  PrivateKey,
  ScheduleCreateTransaction,
  ScheduleId,
  ScheduleSignTransaction,
  TokenId,
  TransferTransaction,
} from "@hashgraph/sdk";
import { canonicalJson } from "./syndicate/opinion.js";
import type { Publisher, Published } from "./hcs.js";

/**
 * Trading loan notes between agents (docs/03-design.md, M5).
 *
 *   1. The seller posts an offer to the HCS "note board" topic.
 *   2. Seller and buyer agree a price (off chain, on the board).
 *   3. The seller creates a *scheduled transaction* that moves the note NFT to
 *      the buyer and the cash to the seller, and signs it.
 *   4. The buyer signs it (ScheduleSign). Hedera executes both legs together,
 *      or neither: delivery versus payment with no escrow contract.
 *
 * The buyer must hold note KYC first (NoteRegistry.approveHolder, which checks
 * the bond's own control list), so a note never reaches an account that could
 * not receive the bond on default. The agreed price is published on the board
 * and consumed by nothing on chain: Rialto still reads no price.
 */

export interface NoteOffer {
  kind: "rialto-syndicate/note-offer@1";
  /** HTS note collection and serial, as 0.0.x ids. */
  noteToken: string;
  serial: number;
  loanId: string;
  positionIdx: number;
  seller: string;
  /** Empty means open to any eligible buyer. */
  buyer: string;
  /** HTS cash token (e.g. testnet USDC) and the price in its smallest units. */
  cashToken: string;
  price: string;
  expiresAt: number;
}

export interface DvpTerms {
  noteToken: string;
  serial: number;
  seller: string;
  buyer: string;
  cashToken: string;
  price: bigint;
}

/** The two legs as one Hedera transfer: NFT seller -> buyer, cash buyer -> seller. */
export function buildDvpTransfer(t: DvpTerms): TransferTransaction {
  if (t.price <= 0n) throw new Error("price must be positive");
  if (t.seller === t.buyer) throw new Error("seller and buyer must differ");
  const cash = TokenId.fromString(t.cashToken);
  return new TransferTransaction()
    .addNftTransfer(new NftId(TokenId.fromString(t.noteToken), t.serial), AccountId.fromString(t.seller), AccountId.fromString(t.buyer))
    .addTokenTransfer(cash, AccountId.fromString(t.buyer), -Number(t.price))
    .addTokenTransfer(cash, AccountId.fromString(t.seller), Number(t.price));
}

/** Wrap the transfer in a schedule so both parties sign before anything moves. */
export function buildDvpSchedule(t: DvpTerms, memo = "rialto-syndicate note DvP"): ScheduleCreateTransaction {
  return new ScheduleCreateTransaction().setScheduledTransaction(buildDvpTransfer(t)).setScheduleMemo(memo.slice(0, 100));
}

/** Seller side: create the schedule (the seller's signature is attached as the payer/operator). */
export async function proposeDvp(client: Client, t: DvpTerms): Promise<ScheduleId> {
  const tx = await buildDvpSchedule(t).execute(client);
  const receipt = await tx.getReceipt(client);
  if (!receipt.scheduleId) throw new Error("no schedule id in receipt");
  return receipt.scheduleId;
}

/** Buyer side: add the buyer's signature. With both signatures Hedera executes the swap. */
export async function acceptDvp(client: Client, scheduleId: string | ScheduleId): Promise<string> {
  const id = typeof scheduleId === "string" ? ScheduleId.fromString(scheduleId) : scheduleId;
  const tx = await new ScheduleSignTransaction().setScheduleId(id).execute(client);
  const receipt = await tx.getReceipt(client);
  return receipt.status.toString();
}

/** Post an offer to the note board. Returns where it was published. */
export async function postOffer(pub: Publisher, offer: NoteOffer): Promise<Published> {
  return pub.publishPayload(canonicalJson(offer));
}

export function parseOffer(payload: string): NoteOffer | null {
  try {
    const o = JSON.parse(payload) as NoteOffer;
    if (o.kind !== "rialto-syndicate/note-offer@1") return null;
    if (!/^\d+\.\d+\.\d+$/.test(o.noteToken) || !/^\d+$/.test(o.price)) return null;
    return o;
  } catch {
    return null;
  }
}

/** A testnet client for one party. */
export function partyClient(accountId: string, privateKey: string): Client {
  return Client.forTestnet().setOperator(accountId, PrivateKey.fromStringECDSA(privateKey));
}
