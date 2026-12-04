import { describe, expect, it } from "vitest";
import type { Address } from "viem";
import {
  CState,
  SStatus,
  agentRows,
  clearingPreview,
  commitRows,
  compareArms,
  interest,
  leagueTable,
  liveOffers,
  meetsMinimum,
  parseGymSummary,
  parseOffer,
  phaseOf,
  readLeague,
  readNotes,
  readRecentRequests,
  recoveredPct,
  type Commitment,
  type Reads,
} from "../lib/syndicate";

const A = "0x00000000000000000000000000000000000000a1" as Address;
const B = "0x00000000000000000000000000000000000000b2" as Address;
const C = "0x00000000000000000000000000000000000000c3" as Address;
const D = "0x00000000000000000000000000000000000000d4" as Address;
const USDC = 1_000_000n;

const commit = (member: Address, amount: bigint, rateBps: number, state: number = CState.Revealed, pdBps = 500): Commitment => ({
  member, funder: member, payer: member, state, rateBps, pdBps,
  hash: `0x${"11".repeat(32)}`, opinionHash: `0x${"22".repeat(32)}`, amount, deposit: amount / 100n, filled: 0n, repayAmount: 0n,
});

describe("phases", () => {
  const r = { status: SStatus.Open, commitDeadline: 100n, revealDeadline: 200n, dueAt: 0n };
  it("follows the clock and the status", () => {
    expect(phaseOf(r, 99n)).toBe("commit");
    expect(phaseOf(r, 100n)).toBe("reveal");
    expect(phaseOf(r, 200n)).toBe("award");
    expect(phaseOf({ ...r, status: SStatus.Funded, dueAt: 500n }, 500n)).toBe("funded");
    expect(phaseOf({ ...r, status: SStatus.Funded, dueAt: 500n }, 501n)).toBe("due");
    expect(phaseOf({ ...r, status: SStatus.Defaulted }, 0n)).toBe("defaulted");
  });
});

describe("commit rows", () => {
  it("never show a sealed bid's rate or forecast", () => {
    const rows = commitRows([commit(A, 4_000n, 900, CState.Committed), commit(B, 4_000n, 800), commit(C, 1n, 1, CState.NonReveal)]);
    expect(rows[0]).not.toHaveProperty("rateBps");
    expect(rows[0]!.state).toBe("sealed");
    expect(rows[1]).toMatchObject({ state: "revealed", rateBps: 800, pdBps: 500 });
    expect(rows[2]).not.toHaveProperty("rateBps");
    expect(rows[2]!.state).toBe("non-reveal");
  });
});

describe("clearing preview", () => {
  // Doc 03's worked example: 10,000 principal, reserve 1,200 bps.
  const r = { principal: 10_000n * USDC, reserveRateBps: 1_200 };
  it("fills cheapest first, caps each member at 40%, and the marginal bid sets the rate", () => {
    const cs = [commit(A, 5_000n * USDC, 700), commit(B, 4_000n * USDC, 800), commit(C, 4_000n * USDC, 900), commit(D, 4_000n * USDC, 1_100)];
    const p = clearingPreview(r, cs);
    expect(p.steps.map((s) => s.capped)).toEqual([4_000n * USDC, 4_000n * USDC, 2_000n * USDC]);
    expect(p.rateBps).toBe(900);
    expect(p.fill).toBe(10_000n * USDC);
    expect(p.steps.at(-1)!.marginal).toBe(true);
  });

  it("ignores bids above the reserve and sealed or forfeited bids", () => {
    const cs = [commit(A, 4_000n * USDC, 1_300), commit(B, 4_000n * USDC, 800, CState.Committed), commit(C, 4_000n * USDC, 900), commit(D, 4_000n * USDC, 1_000, CState.NonReveal)];
    const p = clearingPreview(r, cs);
    expect(p.fill).toBe(4_000n * USDC);
    expect(p.rateBps).toBe(900);
    expect(meetsMinimum(p.fill, r.principal, 6_000)).toBe(false);
    expect(meetsMinimum(6_000n * USDC, r.principal, 6_000)).toBe(true);
  });

  it("interest matches the contract (worked example total 34.520547)", () => {
    const t = 14n * 86_400n;
    expect(interest(4_000n * USDC, 900, t) * 2n + interest(2_000n * USDC, 900, t)).toBe(34_520_547n);
  });
});

describe("league", () => {
  it("ranks by skill and reports mean Brier", () => {
    const rows = leagueTable([
      { member: A, stats: { skill: -5n, pnl: 0n, loans: 2n, penalties: 1n, brierSum: 2n * 10n ** 8n, weightSum: 0n } },
      { member: B, stats: { skill: 50n, pnl: 9n, loans: 4n, penalties: 0n, brierSum: 10n ** 7n, weightSum: 0n } },
      { member: C, stats: { skill: 0n, pnl: 0n, loans: 0n, penalties: 0n, brierSum: 0n, weightSum: 0n } },
    ]);
    expect(rows.map((r) => r.member)).toEqual([B, C, A]);
    expect(rows[0]!.rank).toBe(1);
    expect(rows[2]!.meanBrier).toBe(1);
    expect(rows[1]!.meanBrier).toBeNull();
  });

  it("reads members and stats in one multicall", async () => {
    let multicalls = 0;
    const fake: Reads = {
      async readContract() {
        return [A, B];
      },
      async multicall({ contracts }) {
        multicalls++;
        return contracts.map((c) => ({ skill: c.args![0] === A ? 1n : 2n, pnl: 0n, loans: 1n, penalties: 0n, brierSum: 0n, weightSum: 0n }));
      },
    };
    const rows = await readLeague(fake, C);
    expect(multicalls).toBe(1);
    expect(rows.map((r) => r.member)).toEqual([B, A]);
  });
});

describe("vault", () => {
  it("shares and leverage per agent; retired agents get no share", () => {
    const rows = agentRows(
      [A, B, C],
      [
        [A, 40n, 0n, 300n, 0n, 0n, true],
        [B, 40n, 0n, 100n, 0n, 0n, true],
        [C, 0n, 40n, 50n, 0n, 0n, false],
      ],
      [10n, -3n, 0n],
    );
    expect(rows[0]!.share).toBe(0.75);
    expect(rows[1]!.share).toBe(0.25);
    expect(rows[2]!.share).toBe(0);
    expect(rows[0]!.leverage).toBe(7.5);
    expect(rows[2]!.leverage).toBeNull();
  });

  it("recovery as a share of the booked loss", () => {
    const p = { loanId: 0n, positionIdx: 0n, agent: A, collateral: B, units: 1n, holderLoss: 600n, stakeSlashed: 400n, snapshotId: 1n, recovered: 400n, holderRecovered: 400n, stakeRestored: 0n, holderPool: 400n };
    expect(recoveredPct(p)).toBe(40);
  });
});

describe("notes", () => {
  const offer = { kind: "rialto-syndicate/note-offer@1", noteToken: "0.0.5001", serial: 3, loanId: "12", positionIdx: 0, seller: "0.0.1001", buyer: "", cashToken: "0.0.429274", price: "2050000000", expiresAt: 2_000 };

  it("accepts well-formed offers and drops anything else", () => {
    expect(parseOffer(JSON.stringify(offer))).toEqual(offer);
    expect(parseOffer(JSON.stringify({ ...offer, price: "1e9" }))).toBeNull();
    expect(parseOffer(JSON.stringify({ ...offer, seller: "<script>" }))).toBeNull();
    expect(parseOffer("not json")).toBeNull();
  });

  it("decodes mirror-node messages and drops expired offers", () => {
    const b64 = (s: string) => btoa(s);
    const live = liveOffers(
      [
        { message: b64(JSON.stringify(offer)), consensus_timestamp: "1700000001.000000001" },
        { message: b64(JSON.stringify({ ...offer, serial: 4, expiresAt: 10 })), consensus_timestamp: "1700000002.000000001" },
        { message: b64("garbage"), consensus_timestamp: "1700000003.000000001" },
      ],
      1_000,
    );
    expect(live).toHaveLength(1);
    expect(live[0]!.serial).toBe(3);
  });

  it("reads note and holder per position; the treasury reads as null", async () => {
    const fake: Reads = {
      async readContract() {
        throw new Error("unused");
      },
      async multicall({ contracts }) {
        return contracts.map((c) => (c.functionName === "noteOf" ? [D, (c.args![1] as bigint) + 1n] : c.args![1] === 0n ? A : "0x0000000000000000000000000000000000000000"));
      },
    };
    const rows = await readNotes(fake, C, 7n, 2);
    expect(rows).toEqual([
      { idx: 0, token: D, serial: 1n, holder: A },
      { idx: 1, token: D, serial: 2n, holder: null },
    ]);
  });
});

describe("requests", () => {
  it("reads the newest first", async () => {
    const fake: Reads = {
      async readContract() {
        return 3n;
      },
      async multicall({ contracts }) {
        return contracts.map((c) => ({ principal: c.args![0] }));
      },
    };
    const rows = await readRecentRequests(fake, A, 2);
    expect(rows.map((r) => r.id)).toEqual([2n, 1n]);
  });
});

describe("gym results", () => {
  const run = (arm: "rialto-v1" | "syndicate", seed: string, pnl: string, mis: number, share: number) => ({
    arm, label: "main", seed, loansOffered: 30, loansFunded: 30, defaultsFunded: 5, lenderPnl: pnl, mispricingBps: mis, absMispricingBps: Math.abs(mis),
    forfeitedDeposits: "0", forfeitCount: 0, personas: [{ persona: "copycat", principalWon: "0", sharePct: share, positions: 0, pnl: "0" }], finalAllocationPct: {},
  });
  it("validates and compares arms over seeds", () => {
    const s = parseGymSummary({ startedAt: "", seconds: 1, commitments: {}, runs: [run("rialto-v1", "1", "-40000000000", -60_000, 100), run("rialto-v1", "2", "-20000000000", -50_000, 90), run("syndicate", "1", "1000000", 5_000, 20)] });
    const cmp = compareArms(s);
    expect(cmp[0]).toMatchObject({ arm: "rialto-v1", seeds: 2, meanLenderPnl: -30_000, meanMispricingBps: -55_000 });
    expect(cmp[0]!.share.copycat).toBe(95);
    expect(cmp[1]!.meanLenderPnl).toBe(1);
    expect(() => parseGymSummary({ runs: [{ arm: "x" }], commitments: {} })).toThrow();
  });
});
