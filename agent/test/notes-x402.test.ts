import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccountId, PrivateKey, Transaction, TransactionId } from "@hashgraph/sdk";
import { buildDvpSchedule, buildDvpTransfer, parseOffer, postOffer, type NoteOffer } from "../src/notes.js";
import { LocalPublisher } from "../src/hcs.js";
import { startMemoServer, memoHashOf, type MemoShop } from "../src/x402/server.js";
import { buyMemo, hederaPayer } from "../src/x402/client.js";
import type { Facilitator, PaymentPayload, PaymentRequirements } from "../src/x402/types.js";

const terms = { noteToken: "0.0.5001", serial: 3, seller: "0.0.1001", buyer: "0.0.1002", cashToken: "0.0.429274", price: 2_050_000_000n };

describe("note DvP", () => {
  it("one transfer carries both legs", () => {
    const t = buildDvpTransfer(terms);
    const nfts = t.nftTransfers.get("0.0.5001");
    expect(nfts).toHaveLength(1);
    expect(nfts![0]!.sender.toString()).toBe("0.0.1001");
    expect(nfts![0]!.recipient.toString()).toBe("0.0.1002");
    expect(nfts![0]!.serial.toNumber()).toBe(3);
    const cash = t.tokenTransfers.get("0.0.429274")!;
    expect(cash.get("0.0.1002")!.toString()).toBe("-2050000000");
    expect(cash.get("0.0.1001")!.toString()).toBe("2050000000");
  });

  it("is wrapped in a schedule that can be frozen and signed offline", async () => {
    const s = buildDvpSchedule(terms)
      .setNodeAccountIds([AccountId.fromString("0.0.3")])
      .setTransactionId(TransactionId.generate(AccountId.fromString("0.0.1001")))
      .freeze();
    const signed = await s.sign(PrivateKey.generateECDSA());
    expect(signed.toBytes().length).toBeGreaterThan(100);
  });

  it("refuses nonsense terms", () => {
    expect(() => buildDvpTransfer({ ...terms, price: 0n })).toThrow();
    expect(() => buildDvpTransfer({ ...terms, buyer: terms.seller })).toThrow();
  });

  it("offers round-trip through the note board", async () => {
    const pub = new LocalPublisher();
    const offer: NoteOffer = {
      kind: "rialto-syndicate/note-offer@1",
      noteToken: "0.0.5001",
      serial: 3,
      loanId: "12",
      positionIdx: 0,
      seller: "0.0.1001",
      buyer: "",
      cashToken: "0.0.429274",
      price: "2050000000",
      expiresAt: 1_900_000_000,
    };
    const out = await postOffer(pub, offer);
    expect(parseOffer(out.payload)).toEqual(offer);
    expect(parseOffer('{"kind":"other"}')).toBeNull();
  });
});

describe("x402 memo sales", () => {
  const memo = "# Underwriting memo\n\nCovenants are thin; the guarantee is a comfort letter. PD 7%.";
  const hash = memoHashOf(memo);
  const settled: PaymentPayload[] = [];
  const facilitator: Facilitator = {
    async verify(p: PaymentPayload, r: PaymentRequirements) {
      const ok = typeof p.payload.transaction === "string" && p.payload.transaction.length > 0 && r.payTo === "0.0.2002";
      return ok ? { isValid: true, payer: "0.0.3003" } : { isValid: false, invalidReason: "bad payload" };
    },
    async settle(p: PaymentPayload) {
      settled.push(p);
      return { success: true, transaction: "0.0.7162784@1700000000.000000001", network: "hedera:testnet", payer: "0.0.3003" };
    },
  };
  let base = "";
  let close: () => void = () => {};

  beforeAll(async () => {
    const shop: MemoShop = {
      memos: new Map([[hash, memo]]),
      payTo: "0.0.2002",
      asset: "0.0.0",
      network: "hedera:testnet",
      feePayer: "0.0.7162784",
      price: 500_000n,
      facilitator,
      baseUrl: "http://127.0.0.1",
    };
    const server = await startMemoServer(shop, 0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => server.close();
  });
  afterAll(() => close());

  it("answers 402 with payment requirements until paid", async () => {
    const res = await fetch(`${base}/memo/${hash}`);
    expect(res.status).toBe(402);
    const body = (await res.json()) as { accepts: PaymentRequirements[] };
    expect(body.accepts[0]!.amount).toBe("500000");
    expect(body.accepts[0]!.extra.feePayer).toBe("0.0.7162784");
  });

  it("sells the memo for a signed Hedera transfer and the bytes match the hash", async () => {
    const payer = hederaPayer("0.0.3003", PrivateKey.generateECDSA().toStringRaw());
    const out = await buyMemo(`${base}/memo/${hash}`, payer, 1_000_000n);
    expect(out.memo).toBe(memo);
    expect(settled).toHaveLength(1);
    expect(out.receipt).toMatchObject({ success: true });
    // v2: the transaction id belongs to the facilitator's fee payer; the buyer signed only its debit
    const tx = Transaction.fromBytes(Buffer.from(settled[0]!.payload.transaction, "base64"));
    expect(tx.transactionId!.accountId!.toString()).toBe("0.0.7162784");
    expect(settled[0]!.accepted.payTo).toBe("0.0.2002");
  });

  it("delivers when /settle errors but the transfer reached consensus", async () => {
    const flaky: MemoShop = {
      memos: new Map([[hash, memo]]), payTo: "0.0.2002", asset: "0.0.0", network: "hedera:testnet", feePayer: "0.0.7162784",
      price: 500_000n, baseUrl: "http://127.0.0.1",
      facilitator: { verify: facilitator.verify, settle: async () => { throw new Error("facilitator /settle answered 502"); } },
      confirm: async (txId) => txId.startsWith("0.0.7162784@"),
    };
    const srv = await startMemoServer(flaky, 0);
    try {
      const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/memo/${hash}`;
      const out = await buyMemo(url, hederaPayer("0.0.3003", PrivateKey.generateECDSA().toStringRaw()), 1_000_000n);
      expect(out.memo).toBe(memo);
      expect(out.receipt).toMatchObject({ success: true, network: "hedera:testnet" });
    } finally {
      srv.close();
    }
  });

  it("refuses to pay above the buyer's limit", async () => {
    const payer = hederaPayer("0.0.3003", PrivateKey.generateECDSA().toStringRaw());
    await expect(buyMemo(`${base}/memo/${hash}`, payer, 1n)).rejects.toThrow(/exceeds limit/);
  });

  it("404s an unknown memo", async () => {
    const res = await fetch(`${base}/memo/0x${"00".repeat(32)}`);
    expect(res.status).toBe(404);
  });
});
