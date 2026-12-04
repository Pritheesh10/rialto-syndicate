import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { keccak256, toBytes, zeroHash, type Hex } from "viem";
import { commitHash, opinionHash, canonicalJson, verifyOpinion, type SyndicateOpinion } from "../src/syndicate/opinion.js";
import { CommitStore, newSalt } from "../src/syndicate/commitStore.js";
import { rateForPd, repayAt, rateOfRepay, interest } from "../src/syndicate/pricing.js";
import { sealBid, phaseOf, type RequestState } from "../src/syndicate/flow.js";
import { LocalPublisher } from "../src/hcs.js";

const M = "0x1111111111111111111111111111111111111111" as Hex;
const U = "0x2222222222222222222222222222222222222222" as Hex;

describe("commitHash", () => {
  it("matches SyndicateMarket.hashOf (vector computed with cast)", () => {
    const h = commitHash({
      market: M,
      id: 7n,
      member: U,
      amount: 4_000_000_000n,
      rateBps: 900,
      pdBps: 600,
      opinionHash: `0x${"33".repeat(32)}`,
      salt: `0x${"44".repeat(32)}`,
    });
    expect(h).toBe("0x89a625fe6429a67a27a4265df04f05debb5208a20767ae9b248ae32bcb746a7b");
  });

  it("changes with any field", () => {
    const base = { market: M, id: 1n, member: U, amount: 1n, rateBps: 1, pdBps: 1, opinionHash: zeroHash, salt: zeroHash };
    const h0 = commitHash(base);
    expect(commitHash({ ...base, rateBps: 2 })).not.toBe(h0);
    expect(commitHash({ ...base, pdBps: 2 })).not.toBe(h0);
    expect(commitHash({ ...base, salt: `0x${"01".repeat(32)}` })).not.toBe(h0);
  });
});

describe("opinion", () => {
  const op: SyndicateOpinion = {
    kind: "rialto-syndicate/opinion@1",
    market: M,
    requestId: "3",
    member: U,
    docHash: zeroHash,
    amount: "4000000000",
    rateBps: 900,
    pdBps: 600,
    rationale: "senior unsecured",
    flags: [],
    memoHash: zeroHash,
    persona: "careful",
  };

  it("canonical form is independent of key order", () => {
    const shuffled = Object.fromEntries(Object.entries(op).reverse());
    expect(canonicalJson(shuffled)).toBe(canonicalJson(op));
  });

  it("the published bytes verify against the hash the commit bound", () => {
    const h = opinionHash(op);
    expect(verifyOpinion(canonicalJson(op), h)).toBe(true);
    expect(verifyOpinion(canonicalJson({ ...op, pdBps: 100 }), h)).toBe(false);
  });

  it("LocalPublisher.publishPayload returns keccak of the payload", async () => {
    const p = new LocalPublisher();
    const out = await p.publishPayload(canonicalJson(op));
    expect(out.ref).toBe(opinionHash(op));
  });
});

describe("CommitStore", () => {
  it("persists sealed bids across restarts, atomically", () => {
    const dir = mkdtempSync(join(tmpdir(), "commits-"));
    const path = join(dir, "commits.json");
    const s = new CommitStore(path);
    const sealed = sealBid(
      { chainId: 31337, market: M },
      U,
      { id: 5n, docHash: zeroHash },
      { pdBps: 600, rateBps: 900, amount: 4_000n, rationale: "r", flags: [] },
      "careful",
    );
    s.put(sealed);
    const again = new CommitStore(path);
    const got = again.get(31337, M, 5n, U);
    expect(got?.salt).toBe(sealed.salt);
    expect(got?.commitHash).toBe(sealed.commitHash);
    expect(again.pending(31337, M, U)).toHaveLength(1);
    again.update(got!, { revealedTx: `0x${"ab".repeat(32)}` });
    expect(new CommitStore(path).pending(31337, M, U)).toHaveLength(0);
    expect(JSON.parse(readFileSync(path, "utf8"))).toBeTypeOf("object");
  });

  it("salts are 32 random bytes", () => {
    expect(newSalt()).toMatch(/^0x[0-9a-f]{64}$/);
    expect(newSalt()).not.toBe(newSalt());
  });
});

describe("pricing", () => {
  const T = 14 * 24 * 3600;
  it("rises with PD and never goes below the margin", () => {
    expect(rateForPd(0, T)).toBe(300);
    expect(rateForPd(200, T)).toBeLessThan(rateForPd(500, T));
    expect(rateForPd(5_000, T)).toBeGreaterThan(rateForPd(3_000, T));
  });

  it("interest matches the contract's rounding (worked example: 10,000 at 9% for 14 days)", () => {
    const term = BigInt(T);
    const total = interest(4_000_000_000n, 900, term) * 2n + interest(2_000_000_000n, 900, term);
    expect(10_000_000_000n + total).toBe(10_034_520_547n);
  });

  it("repayAt and rateOfRepay round-trip", () => {
    const r = repayAt(10_000_000_000n, 1_234, BigInt(T));
    expect(Math.abs(rateOfRepay(10_000_000_000n, r, BigInt(T)) - 1_234)).toBeLessThanOrEqual(1);
  });
});

describe("phaseOf", () => {
  const r = {
    status: 0,
    commitDeadline: 100n,
    revealDeadline: 200n,
    dueAt: 0n,
  } as unknown as RequestState;
  it("walks commit -> reveal -> award -> funded -> due", () => {
    expect(phaseOf(r, 50n)).toBe("commit");
    expect(phaseOf(r, 150n)).toBe("reveal");
    expect(phaseOf(r, 250n)).toBe("award");
    expect(phaseOf({ ...r, status: 1, dueAt: 1_000n }, 900n)).toBe("funded");
    expect(phaseOf({ ...r, status: 1, dueAt: 1_000n }, 1_001n)).toBe("due");
    expect(phaseOf({ ...r, status: 2 }, 1n)).toBe("closed");
  });
});

it("keccak helper sanity", () => {
  expect(keccak256(toBytes(""))).toBe("0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
});
