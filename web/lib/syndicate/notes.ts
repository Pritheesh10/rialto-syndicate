import type { Address } from "viem";
import { noteRegistryAbi } from "./abi";
import type { Reads } from "./reads";

/**
 * Loan notes (M5): one HTS NFT per funded position, tradable between eligible
 * holders by a scheduled DvP. Offers live on an HCS "note board" topic; this
 * reads them from the mirror node and validates each one, because anyone can
 * post to a topic.
 */
export type NoteOffer = {
  kind: "rialto-syndicate/note-offer@1";
  noteToken: string;
  serial: number;
  loanId: string;
  positionIdx: number;
  seller: string;
  buyer: string;
  cashToken: string;
  price: string;
  expiresAt: number;
};

const ENTITY = /^\d+\.\d+\.\d+$/;

/** Parse one topic message (already base64-decoded). Anything malformed is dropped, never shown. */
export function parseOffer(text: string): NoteOffer | null {
  let o: Partial<NoteOffer>;
  try {
    o = JSON.parse(text) as Partial<NoteOffer>;
  } catch {
    return null;
  }
  if (o.kind !== "rialto-syndicate/note-offer@1") return null;
  if (!ENTITY.test(o.noteToken ?? "") || !ENTITY.test(o.seller ?? "") || !ENTITY.test(o.cashToken ?? "")) return null;
  if (o.buyer !== "" && !ENTITY.test(o.buyer ?? "")) return null;
  if (!/^\d+$/.test(o.price ?? "") || !/^\d+$/.test(o.loanId ?? "")) return null;
  if (!Number.isInteger(o.serial) || !Number.isInteger(o.positionIdx) || !Number.isInteger(o.expiresAt)) return null;
  return o as NoteOffer;
}

/** Mirror-node topic messages -> live offers, newest first, expired ones removed. */
export function liveOffers(messages: { message: string; consensus_timestamp: string }[], nowSec: number): (NoteOffer & { postedAt: string })[] {
  const out: (NoteOffer & { postedAt: string })[] = [];
  for (const m of messages) {
    const text = typeof atob === "function" ? new TextDecoder().decode(Uint8Array.from(atob(m.message), (ch) => ch.charCodeAt(0))) : m.message;
    const o = parseOffer(text);
    if (o && o.expiresAt > nowSec) out.push({ ...o, postedAt: m.consensus_timestamp });
  }
  return out.sort((a, b) => b.postedAt.localeCompare(a.postedAt));
}

export type NoteRow = { idx: number; token: Address; serial: bigint; holder: Address | null };

/** Who holds each position of a loan. A null holder means the note sits in the treasury and pays the funder. */
export async function readNotes(c: Reads, registry: Address, id: bigint, positions: number): Promise<NoteRow[]> {
  if (positions === 0) return [];
  const calls = [];
  for (let i = 0; i < positions; i++) {
    calls.push({ address: registry, abi: noteRegistryAbi, functionName: "noteOf", args: [id, BigInt(i)] });
    calls.push({ address: registry, abi: noteRegistryAbi, functionName: "holderOf", args: [id, BigInt(i)] });
  }
  const res = await c.multicall({ allowFailure: false, contracts: calls });
  const rows: NoteRow[] = [];
  for (let i = 0; i < positions; i++) {
    const [token, serial] = res[2 * i] as readonly [Address, bigint];
    const holder = res[2 * i + 1] as Address;
    rows.push({ idx: i, token, serial, holder: /^0x0{40}$/i.test(holder) ? null : holder });
  }
  return rows;
}
